import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, BadgeCheck, Send } from 'lucide-react';
import { collection, doc, getDoc, increment, onSnapshot, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { CommunityPost, PostReply } from '../types';
import { SEED_POSTS } from '../data/seedData';
import { CommunityShell } from '../components/community/CommunityShell';
import { PostCard } from '../components/community/PostCard';
import { Avatar } from '../components/ui/Avatar';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { containsProfanity, formatRelativeTime } from '../lib/moderation';
import { useLiveAuthorProfile } from '../lib/authorProfileCache';

function ReplyItem({ reply, isOwn }: { reply: PostReply; isOwn: boolean }) {
  const { profile } = useAuth();
  const liveAuthor = useLiveAuthorProfile(reply.authorId, isOwn);
  const name = (isOwn && profile ? profile.fullName : liveAuthor?.fullName) || reply.authorName;
  const username = (isOwn && profile ? profile.username : liveAuthor?.username) || reply.authorUsername;
  const avatar =
    isOwn && profile
      ? profile.avatarUrl ?? reply.authorAvatar
      : liveAuthor
        ? liveAuthor.avatarUrl || reply.authorAvatar
        : reply.authorAvatar;
  const verified = Boolean(
    isOwn && profile
      ? profile.verifiedStudent || reply.authorVerified
      : liveAuthor
        ? liveAuthor.verifiedStudent || reply.authorVerified
        : reply.authorVerified
  );

  return (
    <div className="p-4 flex gap-3">
      <Link to={`/u/${username}`}>
        <Avatar src={avatar} name={name} size="sm" />
      </Link>
      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex items-center gap-1.5 text-xs">
          <Link to={`/u/${username}`} className="font-bold text-slate-950 dark:text-white inline-flex items-center gap-1">
            {name}
            {verified && <BadgeCheck className="w-3.5 h-3.5 text-emerald-500" />}
          </Link>
          <span className="font-mono text-slate-500">@{username}</span>
          <span className="text-slate-400">·</span>
          <span className="text-slate-500">{formatRelativeTime(reply.createdAt)}</span>
        </div>
        <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
          {reply.content}
        </p>
      </div>
    </div>
  );
}

export function PostDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { firebaseUser, profile, requireVerifiedEmail } = useAuth();
  const { toast } = useToast();
  const [post, setPost] = useState<CommunityPost | null>(null);
  const [replies, setReplies] = useState<PostReply[]>([]);
  const [replyText, setReplyText] = useState('');
  const [starred, setStarred] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!id) return;
    const seed = SEED_POSTS.find((p) => p.id === id);
    if (seed) {
      setPost(seed);
      return;
    }
    const unsub = onSnapshot(doc(db, 'posts', id), (snap) => {
      if (snap.exists()) {
        setPost({ id: snap.id, ...(snap.data() as Omit<CommunityPost, 'id'>) });
      }
    });
    return unsub;
  }, [id]);

  useEffect(() => {
    if (!id || id.startsWith('seed_')) return;
    const q = query(collection(db, 'posts', id, 'replies'), where('postId', '==', id));
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<PostReply, 'id'>) }))
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      setReplies(list);
    });
    return unsub;
  }, [id]);

  useEffect(() => {
    if (!id || !firebaseUser || id.startsWith('seed_')) return;
    getDoc(doc(db, 'stars', `${id}_${firebaseUser.uid}`))
      .then((s) => setStarred(s.exists()))
      .catch(() => {});
  }, [id, firebaseUser]);

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !post || !replyText.trim()) return;
    if (!requireVerifiedEmail('reply to posts')) return;
    if (containsProfanity(replyText)) {
      toast('Keep replies respectful for all students.', 'error');
      return;
    }

    const now = new Date().toISOString();
    const replyId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newReply: PostReply = {
      id: replyId,
      postId: post.id,
      authorId: firebaseUser.uid,
      authorName: profile.fullName,
      authorUsername: profile.username,
      authorAvatar: profile.avatarUrl || '',
      authorVerified: profile.verifiedStudent,
      content: replyText.trim(),
      createdAt: now,
    };

    if (post.isSeed) {
      setReplies((prev) => [...prev, newReply]);
      setReplyText('');
      toast('Reply posted.', 'success');
      return;
    }

    setSending(true);
    try {
      await setDoc(doc(db, 'posts', post.id, 'replies', replyId), {
        postId: post.id,
        authorId: firebaseUser.uid,
        authorName: profile.fullName,
        authorUsername: profile.username,
        authorAvatar: profile.avatarUrl || '',
        authorVerified: profile.verifiedStudent,
        content: replyText.trim(),
        createdAt: now,
      });
      await updateDoc(doc(db, 'posts', post.id), {
        repliesCount: increment(1),
        updatedAt: now,
      });
      if (post.authorId !== firebaseUser.uid) {
        await setDoc(doc(db, 'notifications', `rpl_${replyId}`), {
          recipientUid: post.authorId,
          actorUid: firebaseUser.uid,
          actorName: profile.fullName,
          actorUsername: profile.username,
          type: 'reply',
          postId: post.id,
          preview: replyText.trim().slice(0, 120),
          read: false,
          createdAt: now,
        });
      }
      setReplyText('');
      toast('Reply added to thread.', 'success');
    } catch {
      toast('Could not send reply.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <CommunityShell>
      <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        <Link to="/community" className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <h1 className="font-display font-bold text-base text-slate-950 dark:text-white">Thread</h1>
      </div>

      {post ? (
        <>
          <PostCard
            post={post}
            isStarred={starred}
            onStarToggle={(_p, next) => setStarred(next)}
          />

          {firebaseUser && profile && (
            <form
              onSubmit={handleReply}
              className="flex gap-3 p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#121821]"
            >
              <Avatar src={profile.avatarUrl} name={profile.fullName} size="sm" />
              <div className="flex-1 flex gap-2">
                <input
                  type="text"
                  maxLength={500}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`Reply to @${post.authorUsername}...`}
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-3.5 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={sending || !replyText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white disabled:opacity-45"
                >
                  <Send className="w-3.5 h-3.5" /> Reply
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
            {replies.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">
                No replies yet. Be the first student to respond to this thread.
              </p>
            ) : (
              replies.map((r) => (
                <ReplyItem
                  key={r.id}
                  reply={r}
                  isOwn={Boolean(firebaseUser?.uid && firebaseUser.uid === r.authorId)}
                />
              ))
            )}
          </div>
        </>
      ) : (
        <div className="p-10 text-center text-sm text-slate-500">Loading thread...</div>
      )}
    </CommunityShell>
  );
}
