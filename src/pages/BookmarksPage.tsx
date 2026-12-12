import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { CommunityPost } from '../types';
import { SEED_POSTS } from '../data/seedData';
import { CommunityShell } from '../components/community/CommunityShell';
import { PostCard } from '../components/community/PostCard';

export function BookmarksPage() {
  const { firebaseUser, userPrivate } = useAuth();
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [starredIds, setStarredIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const ids = userPrivate?.bookmarkedPostIds || [];
    if (!ids.length) {
      setPosts([]);
      return;
    }
    const load = async () => {
      const results = await Promise.all(
        ids.map(async (id) => {
          const seed = SEED_POSTS.find((p) => p.id === id);
          if (seed) return seed;
          try {
            const snap = await getDoc(doc(db, 'posts', id));
            return snap.exists() ? ({ id: snap.id, ...(snap.data() as Omit<CommunityPost, 'id'>) }) : null;
          } catch {
            return null;
          }
        })
      );
      setPosts(results.filter((p): p is CommunityPost => Boolean(p)));
    };
    void load();
  }, [userPrivate?.bookmarkedPostIds]);

  return (
    <CommunityShell>
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800">
        <h1 className="font-display font-extrabold text-xl text-slate-950 dark:text-white">
          Saved Bookmarks
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Lab threads, wiring tips, and exam notes you saved for later.
        </p>
      </div>

      {!firebaseUser ? (
        <div className="p-10 text-center text-sm text-slate-500">
          <Link to="/login" className="text-[#E85D04] font-semibold hover:underline">
            Sign in
          </Link>{' '}
          to access your bookmarks.
        </div>
      ) : posts.length === 0 ? (
        <div className="p-12 text-center space-y-2">
          <Bookmark className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="font-display font-bold text-slate-950 dark:text-white">No bookmarks yet</p>
          <p className="text-xs text-slate-500">
            Tap the bookmark icon on any post in the feed to keep it handy here.
          </p>
        </div>
      ) : (
        posts.map((post) => (
          <PostCard
            key={post.id}
            post={post}
            isStarred={starredIds.has(post.id)}
            onStarToggle={(p, next) =>
              setStarredIds((prev) => {
                const s = new Set(prev);
                if (next) s.add(p.id);
                else s.delete(p.id);
                return s;
              })
            }
          />
        ))
      )}
    </CommunityShell>
  );
}
