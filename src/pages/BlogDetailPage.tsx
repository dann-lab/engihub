import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Share2 } from 'lucide-react';
import { Breadcrumbs } from '../components/ui/Breadcrumbs';
import { SafeImage } from '../components/ui/SafeImage';
import { useCmsContent } from '../hooks/useCmsData';
import { MEDIA } from '../data/media';
import { formatFullDate } from '../lib/moderation';
import { useToast } from '../context/ToastContext';

export function BlogDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { items } = useCmsContent('blog');
  const { toast } = useToast();

  const article = items.find((i) => i.slug === slug);

  if (!article) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display font-bold text-3xl text-slate-950 dark:text-white">
          Article not found
        </h1>
        <p className="text-sm text-slate-500">
          This post may have been moved or unpublished.
        </p>
        <Link
          to="/blog"
          className="inline-flex items-center gap-2 rounded-lg bg-[#E85D04] px-4 py-2.5 text-sm font-semibold text-white"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Blog
        </Link>
      </div>
    );
  }

  const paragraphs = (article.body || article.summary).split('\n\n').filter(Boolean);
  const readMins = Math.max(2, Math.ceil((article.body || article.summary).split(/\s+/).length / 190));

  return (
    <article className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
      <Breadcrumbs items={[{ label: 'Blog', to: '/blog' }, { label: article.title }]} />

      <header className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500">
          <span className="text-[#E85D04] font-semibold">{article.category || 'Field Report'}</span>
          <span>·</span>
          <span>{formatFullDate(article.createdAt)}</span>
          <span>·</span>
          <span>{readMins} min read</span>
        </div>

        <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight text-slate-950 dark:text-white leading-tight">
          {article.title}
        </h1>

        <p className="text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
          {article.summary}
        </p>

        <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500">
          <span>
            By <strong className="text-slate-900 dark:text-white">{article.authorName || 'NIGINE Editorial'}</strong>
            {article.university ? ` · ${article.university}` : ''}
          </span>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(window.location.href);
              toast('Article link copied.', 'success');
            }}
            className="inline-flex items-center gap-1.5 font-semibold text-[#E85D04] hover:underline"
          >
            <Share2 className="w-3.5 h-3.5" /> Share
          </button>
        </div>
      </header>

      <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 aspect-[16/9]">
        <SafeImage
          src={article.coverImage || MEDIA.heroLab.src}
          alt={article.title}
          containerClassName="w-full h-full"
        />
      </div>

      <div className="space-y-5 text-base leading-relaxed text-slate-800 dark:text-slate-200">
        {paragraphs.map((block, idx) =>
          block.startsWith('## ') ? (
            <h2
              key={idx}
              className="font-display font-bold text-2xl text-slate-950 dark:text-white pt-4"
            >
              {block.replace(/^##\s+/, '')}
            </h2>
          ) : (
            <p key={idx}>{block}</p>
          )
        )}
      </div>

      <div className="pt-8 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <Link
          to="/blog"
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:text-[#E85D04]"
        >
          <ArrowLeft className="w-4 h-4" /> More Field Notes
        </Link>
        <Link
          to="/community"
          className="text-sm font-semibold text-[#E85D04] hover:underline"
        >
          Discuss in Community →
        </Link>
      </div>
    </article>
  );
}
