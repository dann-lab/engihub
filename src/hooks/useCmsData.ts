import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { CmsContent, CmsContentType } from '../types';
import { SEED_CMS_CONTENT } from '../data/seedData';

export function useCmsContent(type?: CmsContentType) {
  const [items, setItems] = useState<CmsContent[]>(() =>
    type ? SEED_CMS_CONTENT.filter((c) => c.type === type) : SEED_CMS_CONTENT
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const constraints = type
      ? [where('status', '==', 'published'), where('type', '==', type), limit(60)]
      : [where('status', '==', 'published'), limit(100)];

    const q = query(collection(db, 'cms_content'), ...constraints);
    const unsub = onSnapshot(
      q,
      (snap) => {
        const live = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CmsContent, 'id'>) }));
        const now = Date.now();
        const visibleLive = live.filter((item) => {
          if (item.status === 'published') return true;
          if (item.status === 'scheduled' && item.publishAt) {
            return new Date(item.publishAt).getTime() <= now;
          }
          return false;
        });
        const liveSlugs = new Set(visibleLive.map((i) => i.slug));
        const seedFiltered = (type ? SEED_CMS_CONTENT.filter((c) => c.type === type) : SEED_CMS_CONTENT).filter(
          (s) => !liveSlugs.has(s.slug)
        );
        const merged = [...visibleLive, ...seedFiltered].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        setItems(merged);
        setLoading(false);
      },
      () => {
        const fallback = type ? SEED_CMS_CONTENT.filter((c) => c.type === type) : SEED_CMS_CONTENT;
        setItems(fallback);
        setLoading(false);
      }
    );

    return unsub;
  }, [type]);

  return { items, loading };
}
