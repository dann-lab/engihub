import mammoth from 'mammoth';
import JSZip from 'jszip';

export interface ExtractedFilePayload {
  fileType: 'pdf' | 'docx' | 'pptx' | 'image' | 'text';
  textChunks: string[];
  fileBase64?: string;
  mimeType?: string;
  previewExcerpt: string;
}

const MAX_INLINE_PDF_BYTES = 3.2 * 1024 * 1024; // ~4.3 MB base64, safely under Netlify's 6 MB limit

export function splitTextIntoChunks(rawText: string, maxChars = 7000): string[] {
  const clean = rawText.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const paragraphs = clean.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    if (current.length + para.length + 2 <= maxChars) {
      current = current ? `${current}\n\n${para}` : para;
    } else {
      if (current) chunks.push(current);
      if (para.length <= maxChars) {
        current = para;
      } else {
        for (let i = 0; i < para.length; i += maxChars) {
          chunks.push(para.slice(i, i + maxChars));
        }
        current = '';
      }
    }
  }
  if (current) chunks.push(current);
  return chunks.slice(0, 8);
}

async function readFileAsBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

async function compressImageForOcr(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 1400;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Image canvas not supported.'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      let quality = 0.78;
      let base64 = canvas.toDataURL('image/jpeg', quality);
      while (base64.length > 2.2 * 1024 * 1024 && quality > 0.5) {
        quality -= 0.1;
        base64 = canvas.toDataURL('image/jpeg', quality);
      }
      resolve({ base64, mimeType: 'image/jpeg' });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image file.'));
    };
    img.src = url;
  });
}

async function extractPptxText(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buf);
  const slideEntries = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return na - nb;
    });

  if (slideEntries.length === 0) {
    throw new Error('No slides found inside this PowerPoint file.');
  }

  const slideTexts: string[] = [];
  for (let i = 0; i < slideEntries.length; i++) {
    const xml = await zip.files[slideEntries[i]].async('string');
    const matches = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).map((m) =>
      m[1]
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .trim()
    );
    const body = matches.filter(Boolean).join(' ');
    if (body) {
      slideTexts.push(`[Slide ${i + 1}]\n${body}`);
    }
  }

  return slideTexts.join('\n\n');
}

export async function extractStudyFile(file: File): Promise<ExtractedFilePayload> {
  const lower = file.name.toLowerCase();
  const maxBytes = 10 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error('File is larger than 10 MB. Split the file or paste text in sections.');
  }

  if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
    if (file.size > MAX_INLINE_PDF_BYTES) {
      throw new Error(
        'PDF is larger than 3.2 MB. Split it into smaller chapters (under 3 MB each) or copy-paste the text so it processes cleanly on mobile data.'
      );
    }
    const base64 = await readFileAsBase64(file);
    return {
      fileType: 'pdf',
      textChunks: [],
      fileBase64: base64,
      mimeType: 'application/pdf',
      previewExcerpt: `PDF document: ${file.name}`,
    };
  }

  if (file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/i.test(lower)) {
    const { base64, mimeType } = await compressImageForOcr(file);
    return {
      fileType: 'image',
      textChunks: [],
      fileBase64: base64,
      mimeType,
      previewExcerpt: `Handwritten / board photo: ${file.name}`,
    };
  }

  if (
    lower.endsWith('.docx') ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const arrayBuffer = await file.arrayBuffer();
    const res = await mammoth.extractRawText({ arrayBuffer });
    const text = res.value.trim();
    if (!text) throw new Error('Could not find readable text inside that DOCX file.');
    return {
      fileType: 'docx',
      textChunks: splitTextIntoChunks(text),
      previewExcerpt: text.slice(0, 4000),
    };
  }

  if (
    lower.endsWith('.pptx') ||
    file.type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    const text = await extractPptxText(file);
    if (!text) throw new Error('Could not find readable text inside that PPTX deck.');
    return {
      fileType: 'pptx',
      textChunks: splitTextIntoChunks(text),
      previewExcerpt: text.slice(0, 4000),
    };
  }

  if (file.type === 'text/plain' || lower.endsWith('.txt') || lower.endsWith('.md')) {
    const text = (await file.text()).trim();
    if (!text) throw new Error('That text file is empty.');
    return {
      fileType: 'text',
      textChunks: splitTextIntoChunks(text),
      previewExcerpt: text.slice(0, 4000),
    };
  }

  throw new Error('Supported formats: PDF (under 3.2 MB), DOCX, PPTX, TXT, or JPG/PNG/WEBP note photos.');
}
