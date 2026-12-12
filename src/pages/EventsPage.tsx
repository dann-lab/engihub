import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Calendar, Check, MapPin, QrCode, Search } from 'lucide-react';
import { Breadcrumbs } from '../components/ui/Breadcrumbs';
import { SafeImage } from '../components/ui/SafeImage';
import { useCmsContent } from '../hooks/useCmsData';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { MEDIA } from '../data/media';
import { formatFullDate } from '../lib/moderation';

export function EventsPage() {
  const { items } = useCmsContent('event');
  const { firebaseUser, userPrivate, toggleRsvp } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((e) =>
      `${e.title} ${e.summary} ${e.eventLocation || ''} ${e.university || ''}`.toLowerCase().includes(q)
    );
  }, [items, search]);

  const handleRsvp = async (eventId: string) => {
    if (!firebaseUser) {
      toast('Sign in to RSVP and save campus events to your profile.', 'info');
      navigate('/login');
      return;
    }
    try {
      const added = await toggleRsvp(eventId);
      toast(added ? 'RSVP confirmed. See you on campus!' : 'Removed from your RSVP list.', 'success');
    } catch {
      toast('Could not update RSVP right now.', 'error');
    }
  };

  const selected = items.find((i) => i.id === selectedId);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div>
          <Breadcrumbs items={[{ label: 'Campus Events' }]} />
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#E85D04] mb-2">
            Workshops · Buildathons · SIWES Clinics
          </p>
          <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight text-slate-950 dark:text-white">
            Engineering Events in Nigeria
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search city or university..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151B23] pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <Link
            to="/community/invites?tab=scanner"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151B23] px-4 py-2 text-xs font-semibold hover:border-[#E85D04] hover:text-[#E85D04] transition-colors whitespace-nowrap"
          >
            <QrCode className="w-4 h-4" />
            QR Event Check-In
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filtered.map((ev) => {
          const isGoing = userPrivate?.rsvpEventIds?.includes(ev.id) ?? false;
          return (
            <article
              key={ev.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] overflow-hidden flex flex-col"
            >
              <div className="aspect-[16/10] overflow-hidden">
                <SafeImage
                  src={ev.coverImage || MEDIA.campusMeetup.src}
                  alt={ev.title}
                  containerClassName="w-full h-full"
                />
              </div>
              <div className="p-5 flex-1 flex flex-col gap-3">
                <div className="flex items-center gap-2 text-xs font-mono text-slate-500">
                  <span className="text-[#E85D04] font-semibold">{ev.category || 'Event'}</span>
                  <span>·</span>
                  <span>{ev.university || 'Open Campus'}</span>
                </div>
                <h2 className="font-display font-bold text-lg text-slate-950 dark:text-white leading-snug">
                  {ev.title}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-3">
                  {ev.summary}
                </p>

                <div className="space-y-1.5 text-xs text-slate-500 dark:text-slate-400 pt-2">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 text-[#E85D04] shrink-0" />
                    <span>{formatFullDate(ev.eventDate)}</span>
                  </div>
                  {ev.eventLocation && (
                    <div className="flex items-start gap-2">
                      <MapPin className="w-3.5 h-3.5 text-[#E85D04] shrink-0 mt-0.5" />
                      <span>{ev.eventLocation}</span>
                    </div>
                  )}
                </div>

                <div className="mt-auto pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedId(ev.id)}
                    className="text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-[#E85D04]"
                  >
                    Event Details
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRsvp(ev.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                      isGoing
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#E85D04] text-white hover:bg-[#d15203]'
                    }`}
                  >
                    {isGoing && <Check className="w-3.5 h-3.5" />}
                    {isGoing ? 'Going' : 'RSVP Now'}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedId(null)}
          className="fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] overflow-hidden max-h-[85vh] overflow-y-auto"
          >
            <div className="aspect-[16/9]">
              <SafeImage
                src={selected.coverImage || MEDIA.campusMeetup.src}
                alt={selected.title}
                containerClassName="w-full h-full"
              />
            </div>
            <div className="p-6 space-y-4">
              <div className="text-xs font-mono text-[#E85D04]">
                {formatFullDate(selected.eventDate)} · {selected.eventLocation}
              </div>
              <h3 className="font-display font-bold text-2xl text-slate-950 dark:text-white">
                {selected.title}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                {selected.body || selected.summary}
              </p>
              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => void handleRsvp(selected.id)}
                  className="rounded-lg bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white"
                >
                  {userPrivate?.rsvpEventIds?.includes(selected.id) ? 'Cancel RSVP' : 'Confirm RSVP'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
