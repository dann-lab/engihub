import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  BadgeCheck,
  Bookmark,
  ExternalLink,
  Flag,
  MessageSquare,
  MoreHorizontal,
  Repeat2,
  Share2,
  Star,
  Trash2,
  UserX,
  VolumeX,
} from 'lucide-react';
import { deleteDoc, doc, increment, setDoc, updateDoc } from 'firebase/firestore';
import { CommunityPost, QuotePostSummary } from '../../types';
import { Avatar } from '../ui/Avatar';
import { SafeImage } from '../ui/SafeImage';
import { formatRelativeTime } from '../../lib/moderation';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { db } from '../../lib/firebase';
import { useLiveAuthorProfile } from '../../lib/authorProfileCache';

interface PostCardProps {
  post: CommunityPost;
  isStarred: boolean;
  onStarToggle: (post: CommunityPost, nextStarred: boolean) => void;
  onHashtagClick?: (tag: string) => void;
  onQuoteClick?: (quote: QuotePostSummary) => void;
  onDeleted?: (postId: string) => void;
}

export function PostCard({
  post,
  isStarred,
  onStarToggle,
  onHashtagClick,
  onQuoteClick,
  onDeleted,
}: PostCardProps) {
  const { firebaseUser, profile, userPrivate, isAdmin, requireVerifiedEmail, toggleBookmark, toggleBlockUser, toggleMuteUser } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [starBurst, setStarBurst] = useState(false);

  const isBookmarked = userPrivate?.bookmarkedPostIds?.includes(post.id) ?? false;
  const isOwner = firebaseUser?.uid === post.authorId;
  const liveAuthor = useLiveAuthorProfile(post.authorId, Boolean(post.isSeed) || isOwner);

  const displayName = (isOwner && profile ? profile.fullName : liveAuthor?.fullName) || post.authorName;
  const displayUsername = (isOwner && profile ? profile.username : liveAuthor?.username) || post.authorUsername;
  const displayAvatar =
    isOwner && profile
      ? profile.avatarUrl ?? post.authorAvatar
      : liveAuthor
        ? liveAuthor.avatarUrl || post.authorAvatar
        : post.authorAvatar;
  const displayUniversity =
    (isOwner && profile ? (profile.universityShort || profile.university) : liveAuthor?.universityShort) ||
    post.authorUniversity;
  const displayVerified = Boolean(
    isOwner && profile
      ? profile.verifiedStudent || post.authorVerified
      : liveAuthor
        ? liveAuthor.verifiedStudent || post.authorVerified
        : post.authorVerified
  );

  const handleStar = async () => {
    if (!firebaseUser || !profile) {
      toast('Sign in to star student posts.', 'info');
      navigate('/login');
      return;
    }
    if (!requireVerifiedEmail('star posts')) return;
    const next = !isStarred;
    if (next) {
      setStarBurst(true);
      window.setTimeout(() => setStarBurst(false), 450);
    }
    onStarToggle(post, next);

    if (post.isSeed) return;

    const starId = `${post.id}_${firebaseUser.uid}`;
    const now = new Date().toISOString();
    try {
      if (next) {
        await setDoc(doc(db, 'stars', starId), {
          postId: post.id,
          userId: firebaseUser.uid,
          postAuthorId: post.authorId,
          createdAt: now,
        });
        await updateDoc(doc(db, 'posts', post.id), {
          starsCount: increment(1),
          updatedAt: now,
        });
        await updateDoc(doc(db, 'profiles', post.authorId), {
          starsReceived: increment(1),
          updatedAt: now,
        });
        if (post.authorId !== firebaseUser.uid) {
          await setDoc(doc(db, 'notifications', `star_${starId}`), {
            recipientUid: post.authorId,
            actorUid: firebaseUser.uid,
            actorName: profile.fullName,
            actorUsername: profile.username,
            type: 'star',
            postId: post.id,
            preview: post.content.slice(0, 110),
            read: false,
            createdAt: now,
          });
        }
      } else {
        await deleteDoc(doc(db, 'stars', starId));
        await updateDoc(doc(db, 'posts', post.id), {
          starsCount: increment(-1),
          updatedAt: now,
        });
        await updateDoc(doc(db, 'profiles', post.authorId), {
          starsReceived: increment(-1),
          updatedAt: now,
        });
      }
    } catch {
      onStarToggle(post, !next);
      toast('Could not update star right now.', 'error');
    }
  };

  const handleRepost = async () => {
    if (!firebaseUser || !profile) {
      toast('Sign in to repost.', 'info');
      navigate('/login');
      return;
    }
    if (!requireVerifiedEmail('repost updates')) return;
    try {
      const now = new Date().toISOString();
      const repostId = `rp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'posts', repostId), {
        authorId: firebaseUser.uid,
        authorName: profile.fullName,
        authorUsername: profile.username,
        authorAvatar: profile.avatarUrl || '',
        authorUniversity: profile.universityShort || profile.university,
        authorDiscipline: profile.discipline,
        authorVerified: profile.verifiedStudent,
        content: `Reposted from @${post.authorUsername}`,
        repostOfId: post.id,
        quotePost: {
          id: post.id,
          authorName: post.authorName,
          authorUsername: post.authorUsername,
          authorUniversity: post.authorUniversity || '',
          content: post.content,
        },
        starsCount: 0,
        repliesCount: 0,
        repostsCount: 0,
        visibility: 'public',
        createdAt: now,
        updatedAt: now,
      });
      if (!post.isSeed) {
        await updateDoc(doc(db, 'posts', post.id), {
          repostsCount: increment(1),
          updatedAt: now,
        });
      }
      toast('Reposted to your timeline.', 'success');
    } catch {
      toast('Repost failed. Please try again.', 'error');
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || reportReason.trim().length < 4) return;
    try {
      const reportId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'reports', reportId), {
        reporterUid: firebaseUser.uid,
        targetType: 'post',
        targetId: post.id,
        reason: reportReason.trim(),
        status: 'open',
        createdAt: new Date().toISOString(),
      });
      setReportOpen(false);
      setReportReason('');
      toast('Report submitted for admin moderation.', 'success');
    } catch {
      toast('Could not submit report.', 'error');
    }
  };

  const handleDelete = async () => {
    if (post.isSeed) return;
    try {
      await deleteDoc(doc(db, 'posts', post.id));
      onDeleted?.(post.id);
      toast('Post deleted.', 'info');
    } catch {
      toast('Unable to delete post.', 'error');
    }
  };

  const renderContent = (text: string) => {
    const parts = text.split(/(\s+)/);
    return parts.map((part, i) => {
      if (/^#[a-zA-Z0-9_]{2,30}$/.test(part)) {
        const tag = part.slice(1).toLowerCase();
        return (
          <button
            key={i}
            type="button"
            onClick={() => onHashtagClick?.(tag)}
            className="text-[#E85D04] hover:underline font-medium"
          >
            {part}
          </button>
        );
      }
      if (/^@[a-zA-Z0-9_]{3,30}$/.test(part)) {
        const handle = part.slice(1).toLowerCase();
        return (
          <Link key={i} to={`/u/${handle}`} className="text-emerald-600 dark:text-emerald-400 hover:underline font-medium">
            {part}
          </Link>
        );
      }
      return <React.Fragment key={i}>{part}</React.Fragment>;
    });
  };

  return (
    <article className="border-b border-slate-200 dark:border-slate-800/80 p-4 sm:p-5 hover:bg-slate-50/70 dark:hover:bg-[#131922]/70 transition-colors">
      <div className="flex gap-3">
        <Link to={`/u/${displayUsername}`} className="shrink-0">
          <Avatar src={displayAvatar} name={displayName} size="md" />
        </Link>

        <div className="flex-1 min-w-0 space-y-2.5">
          {/* Header */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm leading-tight">
              <Link
                to={`/u/${displayUsername}`}
                className="font-display font-bold text-slate-950 dark:text-white hover:underline inline-flex items-center gap-1"
              >
                {displayName}
                {displayVerified && (
                  <BadgeCheck className="w-4 h-4 text-emerald-500 shrink-0" aria-label="Verified student" />
                )}
              </Link>
              <span className="font-mono text-xs text-slate-500">@{displayUsername}</span>
              {displayUniversity && (
                <>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono text-xs text-slate-500">{displayUniversity}</span>
                </>
              )}
              <span className="text-slate-400">·</span>
              <time className="text-xs text-slate-500">{formatRelativeTime(post.createdAt)}</time>
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((p) => !p)}
                aria-label="Post options"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-1 z-30 w-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151B23] shadow-xl py-1 text-xs">
                  {onQuoteClick && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onQuoteClick({
                          id: post.id,
                          authorName: displayName,
                          authorUsername: displayUsername,
                          authorUniversity: displayUniversity,
                          content: post.content,
                        });
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Repeat2 className="w-3.5 h-3.5" /> Quote Post
                    </button>
                  )}
                  {(isOwner || isAdmin) && !post.isSeed && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        void handleDelete();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete Post
                    </button>
                  )}
                  {firebaseUser && !isOwner && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setReportOpen(true);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 text-amber-600 dark:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Flag className="w-3.5 h-3.5" /> Report Post
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setMenuOpen(false);
                          await toggleMuteUser(post.authorId);
                          toast(`Muted @${post.authorUsername}.`, 'info');
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <VolumeX className="w-3.5 h-3.5" /> Mute @{post.authorUsername}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setMenuOpen(false);
                          await toggleBlockUser(post.authorId);
                          toast(`Blocked @${post.authorUsername}.`, 'info');
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <UserX className="w-3.5 h-3.5" /> Block @{post.authorUsername}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Body */}
          <p className="text-sm sm:text-[15px] text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
            {renderContent(post.content)}
          </p>

          {/* Link Preview */}
          {post.linkPreview && (
            <a
              href={post.linkPreview.url}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1117] px-3.5 py-2.5 text-xs hover:border-[#E85D04] transition-colors"
            >
              <div className="min-w-0">
                <p className="font-mono text-[11px] text-slate-500">{post.linkPreview.domain}</p>
                <p className="font-medium text-slate-900 dark:text-slate-200 truncate">
                  {post.linkPreview.title}
                </p>
              </div>
              <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
            </a>
          )}

          {/* Quoted Post */}
          {post.quotePost && (
            <Link
              to={`/community/post/${post.quotePost.id}`}
              className="block rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1117] p-3.5 text-xs space-y-1 hover:border-slate-400 dark:hover:border-slate-600 transition-colors"
            >
              <div className="font-semibold text-slate-900 dark:text-white">
                {post.quotePost.authorName}{' '}
                <span className="font-mono text-slate-500">@{post.quotePost.authorUsername}</span>
              </div>
              <p className="text-slate-600 dark:text-slate-400 line-clamp-3">{post.quotePost.content}</p>
            </Link>
          )}

          {/* Post Photos (1 to 4) */}
          {post.images && post.images.length > 0 && (
            <div
              className={`grid gap-2 ${
                post.images.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
              }`}
            >
              {post.images.slice(0, 4).map((img, i) => (
                <div
                  key={i}
                  className={`rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 ${
                    post.images!.length === 1 ? 'aspect-[16/10] max-h-96' : 'aspect-[4/3]'
                  }`}
                >
                  <SafeImage
                    src={img}
                    alt={`Photo shared by ${post.authorName}`}
                    containerClassName="w-full h-full"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Action Bar */}
          <div className="flex items-center justify-between pt-1.5 text-xs text-slate-500 max-w-md">
            {/* STAR button */}
            <button
              type="button"
              onClick={() => void handleStar()}
              aria-label={isStarred ? 'Remove star' : 'Give star'}
              className={`inline-flex items-center gap-1.5 py-1 pr-2 rounded-md transition-colors ${
                isStarred ? 'text-[#E85D04] font-semibold' : 'hover:text-[#E85D04]'
              }`}
            >
              <motion.span
                animate={starBurst ? { scale: [1, 1.45, 0.9, 1], rotate: [0, 18, -10, 0] } : { scale: 1 }}
                transition={{ duration: 0.4 }}
                className="inline-flex"
              >
                <Star className={`w-4 h-4 ${isStarred ? 'fill-[#E85D04]' : ''}`} />
              </motion.span>
              <span className="font-mono tabular-nums">{post.starsCount}</span>
            </button>

            <Link
              to={`/community/post/${post.id}`}
              className="inline-flex items-center gap-1.5 py-1 px-2 rounded-md hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              <MessageSquare className="w-4 h-4" />
              <span className="font-mono tabular-nums">{post.repliesCount}</span>
            </Link>

            <button
              type="button"
              onClick={() => void handleRepost()}
              aria-label="Repost"
              className="inline-flex items-center gap-1.5 py-1 px-2 rounded-md hover:text-emerald-500 transition-colors"
            >
              <Repeat2 className="w-4 h-4" />
              <span className="font-mono tabular-nums">{post.repostsCount}</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                if (!firebaseUser) {
                  toast('Sign in to bookmark posts.', 'info');
                  return;
                }
                const saved = await toggleBookmark(post.id);
                toast(saved ? 'Saved to bookmarks.' : 'Removed from bookmarks.', 'info');
              }}
              aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark post'}
              className={`p-1.5 rounded-md transition-colors ${
                isBookmarked ? 'text-[#E85D04]' : 'hover:text-[#E85D04]'
              }`}
            >
              <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-[#E85D04]' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => {
                const url = `${window.location.origin}/community/post/${post.id}`;
                navigator.clipboard?.writeText(url);
                toast('Post link copied.', 'success');
              }}
              aria-label="Copy post link"
              className="p-1.5 rounded-md hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Report Modal */}
      {reportOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setReportOpen(false)}
          className="fixed inset-0 z-[105] bg-slate-950/70 flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleReportSubmit}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-6 space-y-4"
          >
            <h3 className="font-display font-bold text-lg text-slate-950 dark:text-white">
              Report post to moderators
            </h3>
            <textarea
              rows={3}
              required
              minLength={4}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Explain why this post violates NIGINE community standards..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent p-3 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}
    </article>
  );
}
