import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, BookOpen, Calendar, FileText, Hash, Users, ArrowRight } from 'lucide-react';
import { useCmsContent } from '../../hooks/useCmsData';
import { SEED_PROFILES, SEED_ROOMS } from '../../data/seedData';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
}

export function GlobalSearchModal({ open, onClose }: GlobalSearchModalProps) {
  const [queryText, setQueryText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { items } = useCmsContent();

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 40);
    } else {
      setQueryText('');
    }
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const results = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) {
      return {
        resources: items.filter((i) => i.type === 'resource').slice(0, 3),
        events: items.filter((i) => i.type === 'event').slice(0, 2),
        blogs: items.filter((i) => i.type === 'blog').slice(0, 2),
        rooms: SEED_ROOMS.slice(0, 3),
        profiles: SEED_PROFILES.slice(0, 3),
      };
    }

    return {
      resources: items
        .filter((i) => i.type === 'resource' && `${i.title} ${i.summary} ${i.discipline} ${i.university}`.toLowerCase().includes(q))
        .slice(0, 4),
      events: items
        .filter((i) => i.type === 'event' && `${i.title} ${i.summary} ${i.eventLocation}`.toLowerCase().includes(q))
        .slice(0, 4),
      blogs: items
        .filter((i) => i.type === 'blog' && `${i.title} ${i.summary} ${i.category}`.toLowerCase().includes(q))
        .slice(0, 4),
      rooms: SEED_ROOMS.filter((r) => `${r.name} ${r.description} ${r.university || ''}`.toLowerCase().includes(q)).slice(0, 4),
      profiles: SEED_PROFILES.filter((p) =>
        `${p.fullName} ${p.username} ${p.university} ${p.discipline}`.toLowerCase().includes(q)
      ).slice(0, 4),
    };
  }, [queryText, items]);

  if (!open) return null;

  const go = (to: string) => {
    onClose();
    navigate(to);
  };

  const hasAny =
    results.resources.length +
      results.events.length +
      results.blogs.length +
      results.rooms.length +
      results.profiles.length >
    0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search NIGINE"
      onClick={onClose}
      className="fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-xs flex items-start justify-center pt-16 sm:pt-24 px-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-5 h-5 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search past questions, calculators, events, rooms, or @students..."
            className="w-full bg-transparent text-sm sm:text-base text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-4 space-y-5">
          {!hasAny && (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No matches for "{queryText}". Try a course code like EEG 301, a school like FUTA, or a discipline.
            </div>
          )}

          {results.resources.length > 0 && (
            <section>
              <h3 className="text-[11px] font-mono uppercase tracking-wider text-slate-500 mb-2 px-2">
                Resources &amp; Past Questions
              </h3>
              <div className="space-y-1">
                {results.resources.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => go(`/resources?q=${encodeURIComponent(r.title)}`)}
                    className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <BookOpen className="w-4 h-4 text-[#E85D04] shrink-0" />
                      <span className="text-sm text-slate-900 dark:text-slate-100 truncate">{r.title}</span>
                    </span>
                    <span className="text-xs font-mono text-slate-500 shrink-0">{r.level || r.category}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {results.rooms.length > 0 && (
            <section>
              <h3 className="text-[11px] font-mono uppercase tracking-wider text-slate-500 mb-2 px-2">
                Engineering Rooms
              </h3>
              <div className="space-y-1">
                {results.rooms.map((room) => (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => go(`/community/rooms/${room.id}`)}
                    className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Hash className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span className="text-sm text-slate-900 dark:text-slate-100 truncate">{room.name}</span>
                    </span>
                    <span className="text-xs font-mono text-slate-500 shrink-0">{room.membersCount} members</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {results.events.length > 0 && (
            <section>
              <h3 className="text-[11px] font-mono uppercase tracking-wider text-slate-500 mb-2 px-2">
                Campus Events
              </h3>
              <div className="space-y-1">
                {results.events.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => go('/events')}
                    className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Calendar className="w-4 h-4 text-[#E85D04] shrink-0" />
                      <span className="text-sm text-slate-900 dark:text-slate-100 truncate">{ev.title}</span>
                    </span>
                    <span className="text-xs font-mono text-slate-500 shrink-0">{ev.university}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {results.blogs.length > 0 && (
            <section>
              <h3 className="text-[11px] font-mono uppercase tracking-wider text-slate-500 mb-2 px-2">
                Editorial &amp; Field Notes
              </h3>
              <div className="space-y-1">
                {results.blogs.map((post) => (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => go(`/blog/${post.slug}`)}
                    className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="text-sm text-slate-900 dark:text-slate-100 truncate">{post.title}</span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            </section>
          )}

          {results.profiles.length > 0 && (
            <section>
              <h3 className="text-[11px] font-mono uppercase tracking-wider text-slate-500 mb-2 px-2">
                Students
              </h3>
              <div className="space-y-1">
                {results.profiles.map((p) => (
                  <button
                    key={p.uid}
                    type="button"
                    onClick={() => go(`/u/${p.username}`)}
                    className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Users className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="text-sm text-slate-900 dark:text-slate-100 truncate">
                        {p.fullName}{' '}
                        <span className="text-slate-500 font-mono text-xs">@{p.username}</span>
                      </span>
                    </span>
                    <span className="text-xs font-mono text-slate-500 shrink-0">
                      {p.universityShort} · {p.level}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
