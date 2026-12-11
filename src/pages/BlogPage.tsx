import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import { Breadcrumbs } from '../components/ui/Breadcrumbs';
import { SafeImage } from '../components/ui/SafeImage';
import { useCmsContent } from '../hooks/useCmsData';
import { MEDIA } from '../data/media';
import { formatFullDate } from '../lib/moderation';

export function BlogPage() {
  const { items } = useCmsContent('blog');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    items.forEach((i) => i.category && set.add(i.category));
    return Array.from(set);
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (!q) return true;
      return `${p.title} ${p.summary} ${p.authorName || ''}`.toLowerCase().includes(q);
    });
  }, [items, search, category]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <Breadcrumbs items={[{ label: 'Blog & Field Notes' }]} />
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#E85D04] mb-2">
            Student Writing &amp; Project Breakdowns
          </p>
          <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight text-slate-950 dark:text-white">
            Field Notes &amp; News
          </h1>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search articles..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151B23] pl-9 pr-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-4">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              category === cat
                ? 'bg-[#E85D04] text-white'
                : 'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
        {filtered.map((post) => (
          <article
            key={post.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] overflow-hidden flex flex-col hover:border-[#E85D04]/70 transition-colors"
          >
            <Link to={`/blog/${post.slug}`} className="aspect-[16/10] overflow-hidden block">
              <SafeImage
                src={post.coverImage || MEDIA.heroLab.src}
                alt={post.title}
                containerClassName="w-full h-full"
              />
            </Link>
            <div className="p-5 flex-1 flex flex-col gap-3">
              <div className="text-xs font-mono text-slate-500">
                <span className="text-[#E85D04] font-semibold">{post.category || 'Field Note'}</span> ·{' '}
                {formatFullDate(post.createdAt)}
              </div>
              <Link to={`/blog/${post.slug}`}>
                <h2 className="font-display font-bold text-xl text-slate-950 dark:text-white leading-snug hover:text-[#E85D04] transition-colors">
                  {post.title}
                </h2>
              </Link>
              <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-3">
                {post.summary}
              </p>
              <div className="mt-auto pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                <span>{post.authorName || 'NIGINE Editorial'}</span>
                <Link
                  to={`/blog/${post.slug}`}
                  className="inline-flex items-center gap-1 font-semibold text-[#E85D04]"
                >
                  Read <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
