import QRCode from 'qrcode';

export async function generateBrandedQR(
  value: string,
  options?: { size?: number; label?: string }
): Promise<string> {
  const size = options?.size ?? 380;
  const padding = 28;
  const footerHeight = options?.label ? 52 : 24;
  const canvas = document.createElement('canvas');
  canvas.width = size + padding * 2;
  canvas.height = size + padding * 2 + footerHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // Card background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle architectural border
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

  // Render QR onto offscreen canvas with high error correction (H) for center logo overlay
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, value, {
    width: size,
    margin: 1,
    errorCorrectionLevel: 'H',
    color: {
      dark: '#0D1117',
      light: '#FFFFFF',
    },
  });

  ctx.drawImage(qrCanvas, padding, padding);

  // Draw branded NIGINE logo mark in the center
  const badgeSize = Math.round(size * 0.22);
  const bx = Math.round(padding + (size - badgeSize) / 2);
  const by = Math.round(padding + (size - badgeSize) / 2);

  // White halo
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(bx - 6, by - 6, badgeSize + 12, badgeSize + 12);

  // Deep ink square
  ctx.fillStyle = '#0D1117';
  ctx.fillRect(bx, by, badgeSize, badgeSize);

  // Geometric N monogram inside badge
  const pad = Math.round(badgeSize * 0.22);
  const stroke = Math.max(4, Math.round(badgeSize * 0.13));
  const x0 = bx + pad;
  const x1 = bx + badgeSize - pad;
  const y0 = by + pad;
  const y1 = by + badgeSize - pad;

  ctx.strokeStyle = '#F7F6F2';
  ctx.lineWidth = stroke;
  ctx.lineCap = 'square';
  ctx.beginPath();
  ctx.moveTo(x0 + stroke / 2, y0);
  ctx.lineTo(x0 + stroke / 2, y1);
  ctx.moveTo(x1 - stroke / 2, y0);
  ctx.lineTo(x1 - stroke / 2, y1);
  ctx.stroke();

  ctx.strokeStyle = '#E85D04';
  ctx.beginPath();
  ctx.moveTo(x0 + stroke / 2, y0);
  ctx.lineTo(x1 - stroke / 2, y1);
  ctx.stroke();

  // Footer text
  ctx.fillStyle = '#0D1117';
  ctx.font = '700 18px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NIGINE', canvas.width / 2, size + padding + 26);

  if (options?.label) {
    ctx.fillStyle = '#475569';
    ctx.font = '500 13px "JetBrains Mono", monospace';
    ctx.fillText(options.label, canvas.width / 2, size + padding + 48);
  }

  return canvas.toDataURL('image/png');
}

export function downloadDataUrl(dataUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
