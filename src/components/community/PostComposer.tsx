import React, { useState } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { ImagePlus, Send, X } from 'lucide-react';
import { db } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Avatar } from '../ui/Avatar';
import { QuotePostSummary } from '../../types';
import { compressImageFile, uploadImageToStorage } from '../../lib/imageUtils';
import {
  checkClientRateLimit,
  containsProfanity,
  extractFirstLink,
  extractHashtags,
  extractMentions,
} from '../../lib/moderation';

interface PostComposerProps {
  roomId?: string;
  placeholder?: string;
  quotePost?: QuotePostSummary;
  onPosted?: () => void;
}

export function PostComposer({
  roomId,
  placeholder = 'Share a lab build, course question, SIWES tip, or project update... Use #tags or @mentions',
  quotePost,
  onPosted,
}: PostComposerProps) {
  const { firebaseUser, profile, requireVerifiedEmail } = useAuth();
  const { toast } = useToast();
  const [content, setContent] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [posting, setPosting] = useState(false);

  if (!firebaseUser || !profile) return null;

  const remaining = 500 - content.length;

  const handleSelectFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const incoming = Array.from(e.target.files || []);
    const allowed = incoming.slice(0, Math.max(0, 4 - files.length));
    if (incoming.length > allowed.length) {
      toast('You can attach up to 4 photos per post.', 'info');
    }
    setFiles((prev) => [...prev, ...allowed]);
    setPreviews((prev) => [...prev, ...allowed.map((f) => URL.createObjectURL(f))]);
    e.target.value = '';
  };

  const removeImage = (idx: number) => {
    URL.revokeObjectURL(previews[idx]);
    setFiles((prev) => prev.filter((_, i) => i !== idx));
    setPreviews((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireVerifiedEmail('publish posts')) return;
    const trimmed = content.trim();
    if (!trimmed) return;
    if (trimmed.length > 500) {
      toast('Posts are capped at 500 characters.', 'error');
      return;
    }
    if (containsProfanity(trimmed)) {
      toast('Please keep language respectful for all students.', 'error');
      return;
    }

    const limitCheck = checkClientRateLimit('create_post', 6, 60_000);
    if (!limitCheck.allowed) {
      toast(`Slow down a bit — try again in ${limitCheck.retryInSeconds}s.`, 'info');
      return;
    }

    setPosting(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of files) {
        const compressed = await compressImageFile(file, 1280, 0.8);
        const path = `posts/${firebaseUser.uid}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`;
        const url = await uploadImageToStorage(path, compressed);
        uploadedUrls.push(url);
      }

      const now = new Date().toISOString();
      const postId = `post_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const hashtags = extractHashtags(trimmed);
      const mentions = extractMentions(trimmed);
      const linkPreview = extractFirstLink(trimmed);

      const postPayload: Record<string, unknown> = {
        authorId: firebaseUser.uid,
        authorName: profile.fullName,
        authorUsername: profile.username,
        authorAvatar: profile.avatarUrl || '',
        authorUniversity: profile.universityShort || profile.university,
        authorDiscipline: profile.discipline,
        authorVerified: profile.verifiedStudent,
        content: trimmed,
        images: uploadedUrls,
        hashtags,
        mentions,
        starsCount: 0,
        repliesCount: 0,
        repostsCount: 0,
        visibility: 'public',
        createdAt: now,
        updatedAt: now,
      };
      if (linkPreview) postPayload.linkPreview = linkPreview;
      if (roomId) postPayload.roomId = roomId;
      if (quotePost) postPayload.quotePost = quotePost;

      await setDoc(doc(db, 'posts', postId), postPayload);

      // Notify mentioned users
      for (const uname of mentions) {
        if (uname === profile.username) continue;
        try {
          const claimSnap = await getDoc(doc(db, 'usernames', uname));
          if (claimSnap.exists()) {
            const targetUid = claimSnap.data().uid as string;
            if (targetUid && targetUid !== firebaseUser.uid) {
              await setDoc(doc(db, 'notifications', `men_${postId}_${targetUid}`), {
                recipientUid: targetUid,
                actorUid: firebaseUser.uid,
                actorName: profile.fullName,
                actorUsername: profile.username,
                type: 'mention',
                postId,
                preview: trimmed.slice(0, 120),
                read: false,
                createdAt: now,
              });
            }
          }
        } catch {
          // Skip invalid mention lookup
        }
      }

      previews.forEach((p) => URL.revokeObjectURL(p));
      setContent('');
      setFiles([]);
      setPreviews([]);
      toast('Post published.', 'success');
      onPosted?.();
    } catch {
      toast('Could not publish post. Check your connection and try again.', 'error');
    } finally {
      setPosting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="border-b border-slate-200 dark:border-slate-800/80 p-4 sm:p-5 bg-white dark:bg-[#121821]"
    >
      <div className="flex gap-3">
        <Avatar src={profile.avatarUrl} name={profile.fullName} size="md" />
        <div className="flex-1 min-w-0 space-y-3">
          <textarea
            rows={3}
            maxLength={500}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={placeholder}
            className="w-full resize-none bg-transparent text-sm sm:text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />

          {quotePost && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D1117] p-3 text-xs space-y-1">
              <div className="font-semibold text-slate-900 dark:text-white">
                {quotePost.authorName}{' '}
                <span className="font-mono text-slate-500">@{quotePost.authorUsername}</span>
              </div>
              <p className="text-slate-600 dark:text-slate-400 line-clamp-2">{quotePost.content}</p>
            </div>
          )}

          {previews.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {previews.map((src, idx) => (
                <div key={src} className="relative rounded-lg overflow-hidden aspect-[16/10] border border-slate-200 dark:border-slate-800">
                  <img src={src} alt="Upload preview" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removeImage(idx)}
                    aria-label="Remove image"
                    className="absolute top-1.5 right-1.5 p-1 rounded-full bg-slate-950/75 text-white hover:bg-rose-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#E85D04] cursor-pointer">
                <ImagePlus className="w-4 h-4" />
                <span>Photo ({files.length}/4)</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={files.length >= 4}
                  onChange={handleSelectFiles}
                  className="hidden"
                />
              </label>
            </div>

            <div className="flex items-center gap-3">
              <span
                className={`text-xs font-mono tabular-nums ${
                  remaining < 40 ? 'text-[#E85D04] font-semibold' : 'text-slate-400'
                }`}
              >
                {remaining}
              </span>
              <button
                type="submit"
                disabled={posting || !content.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d15203] disabled:opacity-45 transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                {posting ? 'Posting...' : 'Post'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
