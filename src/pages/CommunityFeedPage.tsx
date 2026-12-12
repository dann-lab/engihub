import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { collection, getDocs, limit, onSnapshot, query, where } from 'firebase/firestore';
import { X } from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { CommunityPost, QuotePostSummary } from '../types';
import { SEED_POSTS } from '../data/seedData';
import { CommunityShell } from '../components/community/CommunityShell';
import { PostComposer } from '../components/community/PostComposer';
import { PostCard } from '../components/community/PostCard';
import { PostSkeleton } from '../components/ui/Skeleton';

export function CommunityFeedPage() {
  const [params, setParams] = useSearchParams();
  const { firebaseUser, userPrivate, profile } = useAuth();
  const [tab, setTab] = useState<'foryou' | 'following'>('foryou');
  const [livePosts, setLivePosts] = useState<CommunityPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [starredIds, setStarredIds] = useState<Set<string>>(new Set());
  const [followingUids, setFollowingUids] = useState<Set<string>>(new Set());
  const [searchFilter, setSearchFilter] = useState(params.get('q') || '');
  const [activeTag, setActiveTag] = useState(params.get('tag') || '');
  const [visibleLimit, setVisibleLimit] = useState(15);
  const [quoteTarget, setQuoteTarget] = useState<QuotePostSummary | null>(null);

  useEffect(() => {
    const q = query(collection(db, 'posts'), where('visibility', '==', 'public'), limit(60));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const docs = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityPost, 'id'>) }))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setLivePosts(docs);
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );
    return unsub;
  }, []);

  useEffect(() => {
    if (!firebaseUser) {
      setStarredIds(new Set());
      setFollowingUids(new Set());
      return;
    }
    getDocs(query(collection(db, 'stars'), where('userId', '==', firebaseUser.uid)))
      .then((snap) => setStarredIds(new Set(snap.docs.map((d) => d.data().postId as string))))
      .catch(() => {});

    getDocs(query(collection(db, 'follows'), where('followerUid', '==', firebaseUser.uid)))
      .then((snap) => setFollowingUids(new Set(snap.docs.map((d) => d.data().followingUid as string))))
      .catch(() => {});
  }, [firebaseUser]);

  const combinedPosts = useMemo(() => {
    const blocked = new Set([...(userPrivate?.blockedUids || []), ...(userPrivate?.mutedUids || [])]);
    const liveIds = new Set(livePosts.map((p) => p.id));
    const all = [...livePosts, ...SEED_POSTS.filter((s) => !liveIds.has(s.id))].filter(
      (p) => !blocked.has(p.authorId)
    );

    return all.filter((p) => {
      if (tab === 'following' && firebaseUser) {
        if (p.authorId !== firebaseUser.uid && !followingUids.has(p.authorId)) return false;
      }
      if (activeTag) {
        const tags = (p.hashtags || []).map((t) => t.toLowerCase());
        if (!tags.includes(activeTag.toLowerCase()) && !p.content.toLowerCase().includes(`#${activeTag.toLowerCase()}`)) {
          return false;
        }
      }
      if (searchFilter.trim()) {
        const q = searchFilter.trim().toLowerCase();
        const hay = `${p.content} ${p.authorName} ${p.authorUsername} ${p.authorUniversity || ''} ${p.authorDiscipline || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [livePosts, userPrivate, tab, firebaseUser, followingUids, activeTag, searchFilter]);

  const handleStarToggle = (post: CommunityPost, nextStarred: boolean) => {
    setStarredIds((prev) => {
      const copy = new Set(prev);
      if (nextStarred) copy.add(post.id);
      else copy.delete(post.id);
      return copy;
    });
    if (post.isSeed) {
      post.starsCount = Math.max(0, post.starsCount + (nextStarred ? 1 : -1));
    }
  };

  return (
    <CommunityShell
      onSearchSubmit={(val) => setSearchFilter(val)}
      onTagSelect={(tag) => {
        setActiveTag(tag);
        setParams({ tag });
      }}
    >
      {/* Feed Tabs */}
      <div className="sticky top-16 lg:top-16 z-20 flex border-b border-slate-200 dark:border-slate-800/80 bg-white/95 dark:bg-[#10151D]/95 backdrop-blur-md">
        {[
          { id: 'foryou', label: 'For you' },
          { id: 'following', label: 'Following' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as 'foryou' | 'following')}
            className={`flex-1 py-3.5 text-sm font-display font-bold border-b-2 transition-colors ${
              tab === item.id
                ? 'border-[#E85D04] text-slate-950 dark:text-white'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Active Tag / Search Filter Banner */}
      {(activeTag || searchFilter.trim()) && (
        <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 dark:bg-[#151B23] border-b border-slate-200 dark:border-slate-800 text-xs">
          <span>
            Filtering by{' '}
            <strong className="font-mono text-[#E85D04]">
              {activeTag ? `#${activeTag}` : `"${searchFilter}"`}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => {
              setActiveTag('');
              setSearchFilter('');
              setParams({});
            }}
            className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="w-3.5 h-3.5" /> Clear
          </button>
        </div>
      )}

      {/* Composer or Sign-in Banner */}
      {firebaseUser && profile ? (
        <PostComposer />
      ) : (
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#151B23] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="font-display font-bold text-sm text-slate-950 dark:text-white">
              Nigerian Engineering Student Feed
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Sign in with your verified student account to post builds, reply, and give stars.
            </p>
          </div>
          <Link
            to="/login"
            className="rounded-lg bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d15203] whitespace-nowrap text-center"
          >
            Sign In to Post
          </Link>
        </div>
      )}

      {/* Feed Stream */}
      {loading ? (
        <>
          <PostSkeleton />
          <PostSkeleton />
          <PostSkeleton />
        </>
      ) : combinedPosts.length === 0 ? (
        <div className="p-12 text-center space-y-3">
          <p className="font-display font-bold text-lg text-slate-950 dark:text-white">
            {tab === 'following' ? 'Your Following feed is quiet' : 'No posts match that filter'}
          </p>
          <p className="text-sm text-slate-500 max-w-sm mx-auto">
            {tab === 'following'
              ? 'Follow classmates from your university or discipline in the Suggested Peers panel to see their updates here.'
              : 'Clear your active filter or publish the first post on this topic.'}
          </p>
        </div>
      ) : (
        <>
          {combinedPosts.slice(0, visibleLimit).map((post) => (
            <PostCard
              key={post.id}
              post={post}
              isStarred={starredIds.has(post.id)}
              onStarToggle={handleStarToggle}
              onHashtagClick={(tag) => {
                setActiveTag(tag);
                setParams({ tag });
              }}
              onQuoteClick={(q) => setQuoteTarget(q)}
              onDeleted={(id) => setLivePosts((prev) => prev.filter((p) => p.id !== id))}
            />
          ))}
          {combinedPosts.length > visibleLimit && (
            <div className="p-5 text-center">
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + 15)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-5 py-2 text-xs font-semibold hover:border-[#E85D04] hover:text-[#E85D04]"
              >
                Load more posts
              </button>
            </div>
          )}
        </>
      )}

      {/* Quote Post Modal */}
      {quoteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setQuoteTarget(null)}
          className="fixed inset-0 z-[105] bg-slate-950/70 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821]"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-display font-bold text-sm text-slate-950 dark:text-white">
                Quote Post
              </h3>
              <button type="button" onClick={() => setQuoteTarget(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <PostComposer
              quotePost={quoteTarget}
              placeholder="Add your thoughts or technical breakdown..."
              onPosted={() => setQuoteTarget(null)}
            />
          </div>
        </div>
      )}
    </CommunityShell>
  );
}
