import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, ExternalLink, Filter, Search } from 'lucide-react';
import { Breadcrumbs } from '../components/ui/Breadcrumbs';
import { EngineeringCalculators } from '../components/resources/EngineeringCalculators';
import { useCmsContent } from '../hooks/useCmsData';
import { CardSkeleton } from '../components/ui/Skeleton';
import { useToast } from '../context/ToastContext';

export function ResourcesPage() {
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') || '');
  const [category, setCategory] = useState<string>('All');
  const [level, setLevel] = useState<string>('All');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const { items, loading } = useCmsContent('resource');
  const { toast } = useToast();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (category !== 'All' && (item.category || '') !== category) return false;
      if (level !== 'All' && (item.level || '') !== level) return false;
      if (!q) return true;
      return `${item.title} ${item.summary} ${item.discipline || ''} ${item.university || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [items, search, category, level]);

  const selectedDoc = items.find((i) => i.id === selectedDocId);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-14">
      <div>
        <Breadcrumbs items={[{ label: 'Resources & Calculators' }]} />
        <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#E85D04] mb-2">
          Study Archive &amp; Lab Calculators
        </p>
        <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight text-slate-950 dark:text-white">
          Engineering Resources
        </h1>
        <p className="mt-3 text-base text-slate-600 dark:text-slate-400 max-w-2xl">
          Run lab and coursework calculations right in your browser, or browse past questions and field guides curated across Nigerian engineering faculties.
        </p>
      </div>

      {/* Interactive Engineering Calculators */}
      <section aria-labelledby="calc-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="calc-heading" className="font-display font-bold text-xl sm:text-2xl text-slate-950 dark:text-white">
            Interactive Engineering Calculators
          </h2>
          <span className="text-xs font-mono text-slate-500">Works offline</span>
        </div>
        <EngineeringCalculators />
      </section>

      {/* Past Questions & Study Guides */}
      <section aria-labelledby="archive-heading" className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <h2 id="archive-heading" className="font-display font-bold text-xl sm:text-2xl text-slate-950 dark:text-white">
            Past Questions &amp; Study Guides
          </h2>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by course, school..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151B23] pl-9 pr-3 py-2 text-sm"
              />
            </div>

            <div className="inline-flex items-center gap-1.5">
              <Filter className="w-4 h-4 text-slate-400" />
              <select
                aria-label="Filter by category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151B23] px-3 py-2 text-xs font-medium"
              >
                <option value="All">All Types</option>
                <option value="Past Questions">Past Questions</option>
                <option value="Study Guide">Study Guides</option>
              </select>

              <select
                aria-label="Filter by level"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151B23] px-3 py-2 text-xs font-medium"
              >
                <option value="All">All Levels</option>
                {['100L', '200L', '300L', '400L', '500L'].map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-12 text-center">
            <BookOpen className="w-8 h-8 text-slate-400 mx-auto mb-3" />
            <p className="font-display font-semibold text-slate-900 dark:text-white">
              No resources match those filters
            </p>
            <p className="text-sm text-slate-500 mt-1">
              Clear your search filter or ask in a department room for a specific course pack.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filtered.map((res) => (
              <article
                key={res.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-6 flex flex-col justify-between gap-4 hover:border-[#E85D04]/60 transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500">
                    <span className="text-[#E85D04] font-semibold">{res.category || 'Resource'}</span>
                    <span>·</span>
                    <span>{res.level || 'All Levels'}</span>
                    {res.university && (
                      <>
                        <span>·</span>
                        <span>{res.university}</span>
                      </>
                    )}
                  </div>
                  <h3 className="font-display font-bold text-lg text-slate-950 dark:text-white">
                    {res.title}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {res.summary}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-xs text-slate-500">{res.discipline || 'General Engineering'}</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedDocId(res.id)}
                      className="text-xs font-semibold text-[#E85D04] hover:underline"
                    >
                      Open Sheet
                    </button>
                    {res.resourceUrl && (
                      <a
                        href={res.resourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-[#E85D04]"
                      >
                        Download <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Resource Preview Modal */}
      {selectedDoc && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedDocId(null)}
          className="fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-6 sm:p-8 max-h-[82vh] overflow-y-auto space-y-4"
          >
            <div className="text-xs font-mono text-[#E85D04]">
              {selectedDoc.category} · {selectedDoc.level} · {selectedDoc.university}
            </div>
            <h3 className="font-display font-bold text-2xl text-slate-950 dark:text-white">
              {selectedDoc.title}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {selectedDoc.summary}
            </p>
            {selectedDoc.body && (
              <div className="rounded-lg bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                {selectedDoc.body}
              </div>
            )}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(window.location.href);
                  toast('Resource link copied to clipboard.', 'success');
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
              >
                Copy Link
              </button>
              <button
                type="button"
                onClick={() => setSelectedDocId(null)}
                className="rounded-lg bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
