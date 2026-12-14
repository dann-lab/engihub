import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bell,
  BellOff,
  Calendar,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  LayoutGrid,
  Link2,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  Plus,
  QrCode,
  Search,
  Share2,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { collection, doc, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Breadcrumbs } from '../components/ui/Breadcrumbs';
import { SafeImage } from '../components/ui/SafeImage';
import { useCmsContent } from '../hooks/useCmsData';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { MEDIA } from '../data/media';
import {
  buildGoogleCalendarUrl,
  downloadEventIcs,
  exportAttendeesCsv,
  formatLagosDateTime,
  getCountdownLabel,
  getGoogleMapsDirectionsUrl,
  REMINDER_LEAD_OPTIONS,
  submitEventRsvp,
  updateEventReminder,
} from '../lib/eventUtils';
import {
  EventsOverviewMap,
  EventVenueMap,
  GoogleMapsShell,
  SelectedVenuePlace,
  VenueAutocompleteInput,
} from '../components/events/EventVenueMap';
import { generateBrandedQR } from '../lib/qrUtils';
import type { CmsContent, EventReminder, EventRsvpRecord, EventRsvpStatus, EventStats } from '../types';

export function EventsPage() {
  const { items } = useCmsContent('event');
  const { firebaseUser, profile: myProfile, userPrivate, isAdmin } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState('');
  const [timeFilter, setTimeFilter] = useState<'upcoming' | 'past' | 'all'>('upcoming');
  const [viewMode, setViewMode] = useState<'grid' | 'map'>('grid');
  const [selectedId, setSelectedId] = useState<string | null>(() => searchParams.get('event'));

  // Real-time Firestore state: stats across all events, user's reminders, user's RSVP states
  const [statsMap, setStatsMap] = useState<Record<string, EventStats>>({});
  const [remindersMap, setRemindersMap] = useState<Record<string, EventReminder>>({});
  const [myRsvpStatusMap, setMyRsvpStatusMap] = useState<Record<string, EventRsvpStatus>>({});
  const [selectedRsvps, setSelectedRsvps] = useState<EventRsvpRecord[]>([]);
  const [rsvpBusyId, setRsvpBusyId] = useState<string | null>(null);
  const [reminderLeadChoice, setReminderLeadChoice] = useState<number>(60);
  const [reminderEnabledChoice, setReminderEnabledChoice] = useState<boolean>(true);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);

  // Submit Event Request Modal state
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [submissionNotice, setSubmissionNotice] = useState('');
  const [reqTitle, setReqTitle] = useState('');
  const [reqSummary, setReqSummary] = useState('');
  const [reqCategory, setReqCategory] = useState('Workshop');
  const [reqDate, setReqDate] = useState('');
  const [reqEndDate, setReqEndDate] = useState('');
  const [reqLocation, setReqLocation] = useState('');
  const [reqSelectedVenue, setReqSelectedVenue] = useState<SelectedVenuePlace | null>(null);
  const [reqOnlineLink, setReqOnlineLink] = useState('');
  const [reqCapacity, setReqCapacity] = useState('');
  const [reqUniversity, setReqUniversity] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // Sync URL ?event= query param when opening/closing modal
  useEffect(() => {
    const paramEvent = searchParams.get('event');
    if (paramEvent && paramEvent !== selectedId) {
      setSelectedId(paramEvent);
    }
  }, [searchParams]);

  const openEventModal = (eventId: string) => {
    setSelectedId(eventId);
    setShowQr(false);
    setQrDataUrl(null);
    setSearchParams({ event: eventId }, { replace: true });
  };

  const closeEventModal = () => {
    setSelectedId(null);
    setShowQr(false);
    setQrDataUrl(null);
    if (searchParams.has('event')) {
      const next = new URLSearchParams(searchParams);
      next.delete('event');
      setSearchParams(next, { replace: true });
    }
  };

  // Real-time listener for all eventStats counters
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'eventStats'),
      (snap) => {
        const next: Record<string, EventStats> = {};
        snap.docs.forEach((d) => {
          next[d.id] = d.data() as EventStats;
        });
        setStatsMap(next);
      },
      (err) => {
        console.error('[EventsPage] eventStats listener error:', err);
      }
    );
    return unsub;
  }, []);

  // Real-time listener for the signed-in user's reminders
  useEffect(() => {
    if (!firebaseUser) {
      setRemindersMap({});
      return;
    }
    const q = query(collection(db, 'eventReminders'), where('uid', '==', firebaseUser.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const next: Record<string, EventReminder> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as EventReminder;
          if (data.eventId) next[data.eventId] = data;
        });
        setRemindersMap(next);
      },
      (err) => {
        console.error('[EventsPage] eventReminders listener error:', err);
      }
    );
    return unsub;
  }, [firebaseUser]);

  // Real-time listeners for user's per-event RSVP status across loaded events
  const itemIdsKey = items.map((i) => i.id).join('|');
  useEffect(() => {
    if (!firebaseUser || items.length === 0) {
      setMyRsvpStatusMap({});
      return;
    }
    const unsubs = items.slice(0, 30).map((ev) =>
      onSnapshot(
        doc(db, 'events', ev.id, 'rsvps', firebaseUser.uid),
        (snap) => {
          setMyRsvpStatusMap((prev) => {
            const copy = { ...prev };
            if (snap.exists()) {
              copy[ev.id] = (snap.data() as EventRsvpRecord).status;
            } else {
              delete copy[ev.id];
            }
            return copy;
          });
        },
        () => {}
      )
    );
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, itemIdsKey]);

  // Real-time attendee list listener for the open modal
  useEffect(() => {
    if (!selectedId || !firebaseUser) {
      setSelectedRsvps([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'events', selectedId, 'rsvps'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as EventRsvpRecord)
          .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        setSelectedRsvps(list);
      },
      (err) => {
        console.error('[EventsPage] attendee list listener error:', err);
      }
    );
    return unsub;
  }, [selectedId, firebaseUser]);

  const selected = items.find((i) => i.id === selectedId) || null;

  // Keep modal reminder controls in sync with saved reminder for selected event
  useEffect(() => {
    if (!selected) return;
    const rem = remindersMap[selected.id];
    if (rem) {
      setReminderEnabledChoice(true);
      setReminderLeadChoice(rem.leadMinutes);
    } else {
      setReminderEnabledChoice(true);
      setReminderLeadChoice(60);
    }
  }, [selected?.id, remindersMap]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const nowMs = Date.now();
    return items.filter((e) => {
      const countdown = getCountdownLabel(e.eventDate, e.eventEndDate, nowMs);
      if (timeFilter === 'upcoming' && countdown.isPast) return false;
      if (timeFilter === 'past' && !countdown.isPast) return false;
      if (!q) return true;
      return `${e.title} ${e.summary} ${e.eventLocation || ''} ${e.venueAddress || ''} ${e.university || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [items, search, timeFilter]);

  const myRegisteredEvents = useMemo(() => {
    if (!firebaseUser) return [];
    return items.filter((ev) => {
      const st = myRsvpStatusMap[ev.id];
      const legacyGoing = userPrivate?.rsvpEventIds?.includes(ev.id);
      return (
        st === 'going' ||
        st === 'maybe' ||
        st === 'waitlist' ||
        (!st && legacyGoing)
      );
    });
  }, [firebaseUser, items, myRsvpStatusMap, userPrivate?.rsvpEventIds]);

  const handleRsvpAction = async (
    ev: CmsContent,
    targetStatus: EventRsvpStatus,
    overrideReminderMin?: number | null
  ) => {
    if (!firebaseUser) {
      addToast('Sign in to RSVP and schedule event reminders.', 'info');
      navigate('/login');
      return;
    }

    setRsvpBusyId(ev.id);
    try {
      const effectiveReminderMin =
        targetStatus === 'not_going'
          ? null
          : overrideReminderMin !== undefined
            ? overrideReminderMin
            : reminderEnabledChoice
              ? reminderLeadChoice
              : null;

      const result = await submitEventRsvp({
        event: ev,
        uid: firebaseUser.uid,
        profile: myProfile,
        status: targetStatus,
        reminderMinutes: effectiveReminderMin,
      });

      if (result.finalStatus === 'waitlist') {
        addToast('Event is currently at capacity — added you to the Waitlist & set a reminder!', 'info');
      } else if (result.finalStatus === 'going') {
        addToast(
          effectiveReminderMin !== null
            ? 'Seat confirmed! Your Google Calendar links & in-app reminder are ready.'
            : 'Seat confirmed! See you at the event.',
          'success'
        );
      } else if (result.finalStatus === 'maybe') {
        addToast('Marked as Maybe with an in-app reminder saved.', 'success');
      } else {
        addToast(
          result.promotedAttendeeName
            ? `RSVP cancelled. ${result.promotedAttendeeName} was promoted from the waitlist!`
            : 'RSVP cancelled and reminder cleared.',
          'info'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not update RSVP right now.';
      addToast(msg, 'error');
    } finally {
      setRsvpBusyId(null);
    }
  };

  const handleQuickReminderChange = async (ev: CmsContent, leadMinutes: number | 'off') => {
    if (!firebaseUser) return;
    try {
      if (leadMinutes === 'off') {
        await updateEventReminder({ uid: firebaseUser.uid, event: ev, leadMinutes: 0, enabled: false });
        addToast('In-app reminder turned off for this event.', 'info');
      } else {
        await updateEventReminder({ uid: firebaseUser.uid, event: ev, leadMinutes, enabled: true });
        addToast(`Reminder updated (${REMINDER_LEAD_OPTIONS.find((o) => o.minutes === leadMinutes)?.label || `${leadMinutes}m before`}).`, 'success');
      }
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Could not update reminder.', 'error');
    }
  };

  const handleSubmitEventRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      addToast('Sign in to submit an event request.', 'warning');
      navigate('/login');
      return;
    }
    if (!reqTitle.trim() || !reqSummary.trim() || !reqDate) {
      addToast('Please fill in title, summary, and start date.', 'error');
      return;
    }

    setSubmittingReq(true);
    setSubmitError('');
    try {
      const id = `ev_req_${Date.now()}`;
      const capacityNum = Number(reqCapacity);
      await setDoc(doc(db, 'eventRequests', id), {
        id,
        submitterUid: firebaseUser.uid,
        submitterName: myProfile?.fullName || firebaseUser.displayName || 'Engineering Student',
        submitterEmail: firebaseUser.email || '',
        title: reqTitle.trim(),
        summary: reqSummary.trim(),
        category: reqCategory,
        eventDate: reqDate,
        eventEndDate: reqEndDate || '',
        eventLocation: reqSelectedVenue?.eventLocation || reqLocation.trim() || 'Online / Hybrid',
        venueAddress: reqSelectedVenue?.venueAddress || reqLocation.trim() || '',
        ...(reqSelectedVenue
          ? {
              venueLat: reqSelectedVenue.venueLat,
              venueLng: reqSelectedVenue.venueLng,
              venuePlaceId: reqSelectedVenue.venuePlaceId,
            }
          : {}),
        onlineLink: reqOnlineLink.trim(),
        ...(Number.isFinite(capacityNum) && capacityNum > 0 ? { eventCapacity: capacityNum } : {}),
        university: reqUniversity.trim() || myProfile?.universityShort || myProfile?.university || 'General',
        status: 'pending',
        createdAt: new Date().toISOString(),
      });
      addToast('Event proposal submitted to Admin review queue!', 'success');
      setSubmissionNotice(
        `Event proposal "${reqTitle.trim()}" has been submitted successfully! It is now in the Admin review queue. You will receive an in-app notification as soon as it is reviewed and published.`
      );
      setShowRequestModal(false);
      setReqTitle('');
      setReqSummary('');
      setReqDate('');
      setReqEndDate('');
      setReqLocation('');
      setReqSelectedVenue(null);
      setReqOnlineLink('');
      setReqCapacity('');
      setReqUniversity('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: unknown) {
      console.error('Failed to submit event request:', err);
      const msg = err instanceof Error ? err.message : 'Could not submit event request. Please try again.';
      setSubmitError(msg);
      addToast(`Could not submit event request: ${msg}`, 'error');
    } finally {
      setSubmittingReq(false);
    }
  };

  const toggleQrForSelected = async () => {
    if (!selected) return;
    if (showQr) {
      setShowQr(false);
      return;
    }
    setShowQr(true);
    try {
      const shareUrl = `${window.location.origin}/events?event=${encodeURIComponent(selected.id)}`;
      const dataUrl = await generateBrandedQR(shareUrl, { size: 260, label: selected.university || 'CAMPUS EVENT' });
      setQrDataUrl(dataUrl);
    } catch {
      addToast('Could not render QR code.', 'error');
    }
  };

  const requestBrowserNotifications = async () => {
    if (typeof Notification === 'undefined') {
      addToast('Browser notifications are not supported on this device, but in-app alerts stay active.', 'info');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        addToast('Desktop/browser alerts enabled alongside in-app reminders!', 'success');
      } else {
        addToast('In-app reminders remain active even without browser push permissions.', 'info');
      }
    } catch {
      addToast('Could not enable browser alerts.', 'info');
    }
  };

  return (
    <GoogleMapsShell>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
        {submissionNotice && (
          <div
            role="alert"
            className="rounded-2xl bg-emerald-500/10 border-2 border-emerald-500/30 p-5 text-sm text-emerald-900 dark:text-emerald-100 flex items-start justify-between gap-4 shadow-sm"
          >
            <div className="flex items-start gap-3">
              <span className="p-1.5 rounded-full bg-emerald-500 text-white shrink-0 mt-0.5">
                <Check className="w-4 h-4 stroke-[3]" />
              </span>
              <div className="space-y-1">
                <p className="font-bold text-sm text-emerald-800 dark:text-emerald-300">
                  Event Proposal Submitted Successfully
                </p>
                <p className="text-xs text-emerald-700 dark:text-emerald-300/90 leading-relaxed">
                  {submissionNotice}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSubmissionNotice('')}
              className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div>
            <Breadcrumbs items={[{ label: 'Campus Events' }]} />
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#E85D04] mb-2">
              Workshops · Buildathons · SIWES Clinics · Google Maps &amp; Calendar
            </p>
            <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight text-slate-950 dark:text-white">
              Engineering Events in Nigeria
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (!firebaseUser) {
                  addToast('Sign in to submit an event request.', 'info');
                  navigate('/login');
                  return;
                }
                setShowRequestModal(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d15203] transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Submit Event Request
            </button>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search city, venue, campus..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151B23] pl-9 pr-3 py-2 text-xs"
              />
            </div>
          </div>
        </div>

        {/* Filter & View Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            {(
              [
                { id: 'upcoming', label: 'Upcoming' },
                { id: 'past', label: 'Past Events' },
                { id: 'all', label: 'All Events' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTimeFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                  timeFilter === f.id
                    ? 'border-[#E85D04] bg-[#E85D04]/10 text-[#E85D04]'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-400'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[#E85D04] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === 'map'
                  ? 'bg-[#E85D04] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" /> Campus Map
            </button>
          </div>
        </div>

        {/* My Registered Events & In-App Reminders Bar */}
        {firebaseUser && myRegisteredEvents.length > 0 && (
          <section className="rounded-2xl border border-[#E85D04]/30 bg-white dark:bg-[#151B23] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#E85D04]" />
                <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
                  My Registered Events &amp; App Reminders ({myRegisteredEvents.length})
                </h2>
              </div>
              {typeof Notification !== 'undefined' && Notification.permission === 'default' && (
                <button
                  type="button"
                  onClick={() => void requestBrowserNotifications()}
                  className="text-[11px] font-semibold text-[#E85D04] hover:underline inline-flex items-center gap-1"
                >
                  <Bell className="w-3.5 h-3.5" /> Also allow browser desktop alerts
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {myRegisteredEvents.map((ev) => {
                const status = myRsvpStatusMap[ev.id] || 'going';
                const rem = remindersMap[ev.id];
                const countdown = getCountdownLabel(ev.eventDate, ev.eventEndDate);
                return (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1117] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                      <span
                        className={`px-2 py-0.5 rounded font-bold uppercase ${
                          status === 'going'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : status === 'waitlist'
                              ? 'bg-amber-500/15 text-amber-600'
                              : 'bg-sky-500/15 text-sky-600'
                        }`}
                      >
                        {status}
                      </span>
                      <span className="text-[#E85D04] font-semibold">{countdown.label}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => openEventModal(ev.id)}
                      className="text-left font-display font-bold text-xs text-slate-950 dark:text-white hover:text-[#E85D04] line-clamp-1"
                    >
                      {ev.title}
                    </button>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <label className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                        {rem ? (
                          <Bell className="w-3 h-3 text-[#E85D04]" />
                        ) : (
                          <BellOff className="w-3 h-3 text-slate-400" />
                        )}
                        <select
                          aria-label={`Reminder timing for ${ev.title}`}
                          value={rem ? String(rem.leadMinutes) : 'off'}
                          onChange={(e) => {
                            const val = e.target.value;
                            void handleQuickReminderChange(ev, val === 'off' ? 'off' : Number(val));
                          }}
                          className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151B23] px-1.5 py-0.5 text-[11px] text-slate-800 dark:text-slate-200"
                        >
                          {REMINDER_LEAD_OPTIONS.map((opt) => (
                            <option key={opt.minutes} value={String(opt.minutes)}>
                              {opt.label}
                            </option>
                          ))}
                          <option value="off">Reminder off</option>
                        </select>
                      </label>

                      <div className="flex items-center gap-1.5">
                        <a
                          href={buildGoogleCalendarUrl(ev)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Add to Google Calendar"
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[10px] font-semibold hover:border-[#E85D04]"
                        >
                          GCal
                        </a>
                        <button
                          type="button"
                          onClick={() => openEventModal(ev.id)}
                          className="px-2 py-1 rounded bg-[#E85D04] text-white text-[10px] font-semibold"
                        >
                          Map
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Map View or Grid View */}
        {viewMode === 'map' ? (
          <EventsOverviewMap
            events={filtered}
            statsMap={statsMap}
            onSelectEvent={openEventModal}
          />
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-12 text-center space-y-2">
            <Calendar className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="font-display font-bold text-slate-950 dark:text-white">
              No matching campus events
            </p>
            <p className="text-xs text-slate-500">
              Try switching filters or submit your campus engineering event for approval.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((ev) => {
              const stats = statsMap[ev.id];
              const goingCount = stats?.goingCount ?? 0;
              const maybeCount = stats?.maybeCount ?? 0;
              const waitlistCount = stats?.waitlistCount ?? 0;
              const capacity = ev.eventCapacity || stats?.capacity;
              const isFull = Boolean(capacity && capacity > 0 && goingCount >= capacity);
              const myStatus =
                myRsvpStatusMap[ev.id] ||
                (userPrivate?.rsvpEventIds?.includes(ev.id) ? 'going' : null);
              const myRem = remindersMap[ev.id];
              const countdown = getCountdownLabel(ev.eventDate, ev.eventEndDate);
              const isBusy = rsvpBusyId === ev.id;

              return (
                <article
                  key={ev.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] overflow-hidden flex flex-col"
                >
                  <div className="aspect-[16/10] overflow-hidden relative">
                    <SafeImage
                      src={ev.coverImage || MEDIA.campusMeetup.src}
                      alt={ev.title}
                      containerClassName="w-full h-full"
                    />
                    <span
                      className={`absolute top-3 left-3 px-2.5 py-1 rounded-md text-[10px] font-mono font-bold uppercase shadow-xs ${
                        countdown.isLive
                          ? 'bg-emerald-600 text-white'
                          : countdown.isPast
                            ? 'bg-slate-800/90 text-slate-200'
                            : 'bg-[#0D1117]/85 text-white'
                      }`}
                    >
                      {countdown.label}
                    </span>
                    {myRem && (
                      <span className="absolute top-3 right-3 px-2 py-1 rounded-md bg-[#E85D04] text-white text-[10px] font-mono font-semibold inline-flex items-center gap-1 shadow-xs">
                        <Bell className="w-3 h-3" />
                        Reminder set
                      </span>
                    )}
                  </div>

                  <div className="p-5 flex-1 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2 text-xs font-mono text-slate-500">
                      <span className="truncate">
                        <span className="text-[#E85D04] font-semibold">{ev.category || 'Event'}</span> ·{' '}
                        {ev.university || 'Open Campus'}
                      </span>
                      {capacity && capacity > 0 && (
                        <span className="text-[11px] shrink-0">
                          {goingCount}/{capacity} seats
                        </span>
                      )}
                    </div>

                    <h2
                      onClick={() => openEventModal(ev.id)}
                      className="font-display font-bold text-lg text-slate-950 dark:text-white leading-snug hover:text-[#E85D04] cursor-pointer"
                    >
                      {ev.title}
                    </h2>

                    <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-3">
                      {ev.summary}
                    </p>

                    <div className="space-y-1.5 text-xs text-slate-500 dark:text-slate-400 pt-1">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5 text-[#E85D04] shrink-0" />
                        <span>{formatLagosDateTime(ev.eventDate)}</span>
                      </div>
                      {(ev.venueAddress || ev.eventLocation) && (
                        <div className="flex items-start gap-2">
                          <MapPin className="w-3.5 h-3.5 text-[#E85D04] shrink-0 mt-0.5" />
                          <span className="line-clamp-2">{ev.venueAddress || ev.eventLocation}</span>
                        </div>
                      )}
                    </div>

                    {/* Live Real-Time RSVP Attendance Strip */}
                    <div className="flex items-center justify-between gap-2 pt-2 text-[11px] text-slate-500">
                      <div className="flex items-center gap-2 min-w-0">
                        {stats?.attendeesPreview && stats.attendeesPreview.length > 0 && (
                          <div className="flex -space-x-2 shrink-0">
                            {stats.attendeesPreview.slice(0, 4).map((att) => (
                              <div
                                key={att.uid}
                                title={`${att.fullName} (@${att.username})`}
                                className="w-6 h-6 rounded-full border-2 border-white dark:border-[#151B23] bg-[#E85D04] text-white text-[9px] font-bold flex items-center justify-center overflow-hidden"
                              >
                                {att.avatarUrl ? (
                                  <img src={att.avatarUrl} alt={att.fullName} className="w-full h-full object-cover" />
                                ) : (
                                  att.fullName.slice(0, 2).toUpperCase()
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                        <span className="font-mono truncate">
                          {goingCount} Going
                          {maybeCount > 0 ? ` · ${maybeCount} Maybe` : ''}
                          {waitlistCount > 0 ? ` · ${waitlistCount} Waitlist` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="mt-auto pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openEventModal(ev.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-[#E85D04] cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5 text-[#E85D04]" />
                        Details &amp; Map
                      </button>

                      <div className="flex items-center gap-1.5">
                        <a
                          href={buildGoogleCalendarUrl(ev)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Add to Google Calendar"
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-500 hover:text-sky-500"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleRsvpAction(
                              ev,
                              myStatus === 'going' || myStatus === 'waitlist' ? 'not_going' : 'going'
                            )
                          }
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                            myStatus === 'going'
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : myStatus === 'waitlist'
                                ? 'bg-amber-600 text-white hover:bg-amber-700'
                                : myStatus === 'maybe'
                                  ? 'bg-sky-600 text-white hover:bg-sky-700'
                                  : 'bg-[#E85D04] text-white hover:bg-[#d15203]'
                          }`}
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : myStatus === 'going' ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : null}
                          {myStatus === 'going'
                            ? 'Going'
                            : myStatus === 'waitlist'
                              ? 'Waitlisted'
                              : myStatus === 'maybe'
                                ? 'Maybe'
                                : isFull
                                  ? 'Join Waitlist'
                                  : 'RSVP Going'}
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Event Detail Modal (Real-time RSVP, Reminder Scheduler, Interactive Google Map & Calendar Export) */}
        {selected && (() => {
          const stats = statsMap[selected.id];
          const goingCount = stats?.goingCount ?? 0;
          const maybeCount = stats?.maybeCount ?? 0;
          const waitlistCount = stats?.waitlistCount ?? 0;
          const capacity = selected.eventCapacity || stats?.capacity;
          const isFull = Boolean(capacity && capacity > 0 && goingCount >= capacity);
          const myStatus: EventRsvpStatus | null =
            myRsvpStatusMap[selected.id] ||
            (userPrivate?.rsvpEventIds?.includes(selected.id) ? 'going' : null);
          const myRem = remindersMap[selected.id];
          const shareUrl = `${window.location.origin}/events?event=${encodeURIComponent(selected.id)}`;
          const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(
            `${selected.title} — ${formatLagosDateTime(selected.eventDate)} at ${selected.venueAddress || selected.eventLocation || 'Nigeria'}. RSVP on NIGINE: ${shareUrl}`
          )}`;

          return (
            <div
              role="dialog"
              aria-modal="true"
              onClick={closeEventModal}
              className="fixed inset-0 z-[100] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-3xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] overflow-hidden max-h-[90vh] overflow-y-auto p-5 sm:p-7 space-y-6"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="font-mono text-xs text-[#E85D04] font-semibold">
                      {selected.category || 'Event'} · {selected.university || 'Open Campus'} ·{' '}
                      {getCountdownLabel(selected.eventDate, selected.eventEndDate).label}
                    </p>
                    <h2 className="font-display font-extrabold text-xl sm:text-2xl text-slate-950 dark:text-white">
                      {selected.title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={closeEventModal}
                    aria-label="Close modal"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                  {selected.body || selected.summary}
                </p>

                {/* Schedule & Venue Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 p-4 rounded-xl">
                  <div className="space-y-1">
                    <p className="font-mono uppercase text-[10px] text-slate-400">Schedule (WAT)</p>
                    <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#E85D04]" />
                      {formatLagosDateTime(selected.eventDate)}
                    </p>
                    {selected.eventEndDate && (
                      <p className="text-[11px] text-slate-500">
                        Ends: {formatLagosDateTime(selected.eventEndDate)}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="font-mono uppercase text-[10px] text-slate-400">Venue &amp; Access</p>
                    <p className="font-semibold text-slate-900 dark:text-white flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#E85D04] shrink-0 mt-0.5" />
                      <span>{selected.venueAddress || selected.eventLocation || 'Online / Hybrid'}</span>
                    </p>
                    {selected.onlineLink && (
                      <a
                        href={selected.onlineLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E85D04] hover:underline"
                      >
                        <Link2 className="w-3 h-3" /> Join Online Session Link
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>
                </div>

                {/* Real-time RSVP & In-App Reminder Panel */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D1117]/70 p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#E85D04]" />
                      <h3 className="font-display font-bold text-sm text-slate-950 dark:text-white">
                        Live Real-Time RSVP
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                      <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold">
                        {goingCount} Going
                      </span>
                      <span className="px-2 py-0.5 rounded bg-sky-500/10 text-sky-600 dark:text-sky-400 font-semibold">
                        {maybeCount} Maybe
                      </span>
                      {waitlistCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 font-semibold">
                          {waitlistCount} Waitlist
                        </span>
                      )}
                      {capacity && capacity > 0 && (
                        <span className="text-slate-500">· Capacity {capacity}</span>
                      )}
                    </div>
                  </div>

                  {/* Reminder timing selector */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] px-3.5 py-2.5">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={reminderEnabledChoice}
                        onChange={(e) => {
                          const enabled = e.target.checked;
                          setReminderEnabledChoice(enabled);
                          if (firebaseUser && myStatus && myStatus !== 'not_going') {
                            void handleQuickReminderChange(
                              selected,
                              enabled ? reminderLeadChoice : 'off'
                            );
                          }
                        }}
                        className="rounded border-slate-300 text-[#E85D04] focus:ring-[#E85D04]"
                      />
                      <Bell className="w-3.5 h-3.5 text-[#E85D04]" />
                      Set in-app reminder when registered:
                    </label>
                    <select
                      aria-label="In-app reminder lead time"
                      disabled={!reminderEnabledChoice}
                      value={reminderLeadChoice}
                      onChange={(e) => {
                        const mins = Number(e.target.value);
                        setReminderLeadChoice(mins);
                        if (firebaseUser && myStatus && myStatus !== 'not_going' && reminderEnabledChoice) {
                          void handleQuickReminderChange(selected, mins);
                        }
                      }}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-2.5 py-1.5 text-xs disabled:opacity-50"
                    >
                      {REMINDER_LEAD_OPTIONS.map((opt) => (
                        <option key={opt.minutes} value={opt.minutes}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {myRem && (
                    <p className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                      Active reminder scheduled for {formatLagosDateTime(myRem.remindAt)}
                    </p>
                  )}

                  {/* RSVP Choice Buttons */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={rsvpBusyId === selected.id}
                      onClick={() => void handleRsvpAction(selected, 'going')}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                        myStatus === 'going' || myStatus === 'waitlist'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#E85D04] hover:bg-[#d15203] text-white'
                      }`}
                    >
                      <Check className="w-4 h-4" />
                      {myStatus === 'waitlist'
                        ? 'On Waitlist'
                        : isFull && myStatus !== 'going'
                          ? 'Join Waitlist'
                          : myStatus === 'going'
                            ? 'Going (Confirmed)'
                            : 'Going'}
                    </button>

                    <button
                      type="button"
                      disabled={rsvpBusyId === selected.id}
                      onClick={() => void handleRsvpAction(selected, 'maybe')}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold border transition-colors cursor-pointer ${
                        myStatus === 'maybe'
                          ? 'border-sky-600 bg-sky-600 text-white'
                          : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-500'
                      }`}
                    >
                      Maybe
                    </button>

                    {myStatus && myStatus !== 'not_going' && (
                      <button
                        type="button"
                        disabled={rsvpBusyId === selected.id}
                        onClick={() => void handleRsvpAction(selected, 'not_going')}
                        className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold border border-rose-500/40 text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                      >
                        Cancel RSVP
                      </button>
                    )}
                  </div>
                </div>

                {/* Interactive Google Maps Platform Venue Map */}
                <div className="space-y-2">
                  <h3 className="font-display font-bold text-sm text-slate-950 dark:text-white flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#E85D04]" /> Venue Map &amp; Directions
                  </h3>
                  <EventVenueMap event={selected} heightClass="h-64 sm:h-72" />
                </div>

                {/* Calendar + Share Actions */}
                <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <a
                    href={buildGoogleCalendarUrl(selected)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-2"
                  >
                    <Calendar className="w-4 h-4" /> Add to Google Calendar
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      downloadEventIcs(selected, reminderEnabledChoice ? reminderLeadChoice : 60);
                      addToast('.ics calendar file downloaded with event reminder.', 'success');
                    }}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-2 hover:border-[#E85D04]"
                  >
                    <Download className="w-4 h-4" /> Download .ics
                  </button>
                  <a
                    href={getGoogleMapsDirectionsUrl(selected)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-2 hover:border-[#E85D04]"
                  >
                    <Navigation className="w-4 h-4 text-[#E85D04]" /> Directions
                  </a>
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:border-emerald-500"
                  >
                    <Share2 className="w-3.5 h-3.5 text-emerald-500" /> WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(shareUrl);
                      addToast('Event link copied!', 'success');
                    }}
                    className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5" /> Copy Link
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleQrForSelected()}
                    className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <QrCode className="w-3.5 h-3.5 text-[#E85D04]" /> QR
                  </button>
                </div>

                {showQr && qrDataUrl && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1117] p-4 flex flex-col items-center gap-2">
                    <img src={qrDataUrl} alt="Event QR Code" className="w-48 h-auto rounded-lg" />
                    <p className="text-[11px] font-mono text-slate-500">
                      Scan to open event details, Google Map &amp; RSVP on NIGINE
                    </p>
                  </div>
                )}

                {/* Real-time Attendees List & Admin CSV Export */}
                {firebaseUser && selectedRsvps.filter((r) => r.status !== 'not_going').length > 0 && (
                  <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display font-bold text-sm text-slate-950 dark:text-white">
                        Registered Students ({selectedRsvps.filter((r) => r.status !== 'not_going').length})
                      </h3>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => exportAttendeesCsv(selected.title, selectedRsvps)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E85D04] hover:underline"
                        >
                          <Download className="w-3.5 h-3.5" /> Export Attendees CSV
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
                      {selectedRsvps
                        .filter((r) => r.status !== 'not_going')
                        .map((att) => (
                          <div
                            key={att.uid}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 dark:text-white truncate">
                                {att.fullName}
                              </p>
                              <p className="text-[11px] font-mono text-slate-500 truncate">
                                @{att.username}
                                {att.university ? ` · ${att.university}` : ''}
                              </p>
                            </div>
                            <span
                              className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded shrink-0 ${
                                att.status === 'going'
                                  ? 'bg-emerald-500/10 text-emerald-600'
                                  : att.status === 'waitlist'
                                    ? 'bg-amber-500/10 text-amber-600'
                                    : 'bg-sky-500/10 text-sky-600'
                              }`}
                            >
                              {att.status}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* Submit Event Request Modal with Google Places Autocomplete */}
        {showRequestModal && (
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setShowRequestModal(false)}
            className="fixed inset-0 z-[105] bg-slate-950/75 flex items-center justify-center p-4"
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSubmitEventRequest}
              className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-lg text-slate-950 dark:text-white inline-flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#E85D04]" />
                  Submit Campus Event Request
                </h2>
                <button
                  type="button"
                  onClick={() => setShowRequestModal(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-400">
                Submit your engineering workshop, hackathon, or seminar. Venue locations picked from Google Places automatically render interactive maps and directions once published.
              </p>

              <label className="block text-xs font-semibold">
                Event Title *
                <input
                  type="text"
                  required
                  value={reqTitle}
                  onChange={(e) => setReqTitle(e.target.value)}
                  placeholder="e.g. UNILAG Robotics & AI Buildathon 2026"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs"
                />
              </label>

              <label className="block text-xs font-semibold">
                Description / Summary *
                <textarea
                  required
                  rows={3}
                  value={reqSummary}
                  onChange={(e) => setReqSummary(e.target.value)}
                  placeholder="Details about what students will learn or build..."
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-semibold">
                  Category
                  <select
                    value={reqCategory}
                    onChange={(e) => setReqCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-3 py-2 text-xs"
                  >
                    <option value="Workshop">Workshop</option>
                    <option value="Buildathon">Buildathon</option>
                    <option value="SIWES Clinic">SIWES Clinic</option>
                    <option value="Seminar">Seminar</option>
                  </select>
                </label>

                <label className="block text-xs font-semibold">
                  University / Chapter
                  <input
                    type="text"
                    value={reqUniversity}
                    onChange={(e) => setReqUniversity(e.target.value)}
                    placeholder="e.g. UNILAG"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-semibold">
                  Start Date &amp; Time (WAT) *
                  <input
                    type="datetime-local"
                    required
                    value={reqDate}
                    onChange={(e) => setReqDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs font-mono"
                  />
                </label>

                <label className="block text-xs font-semibold">
                  End Date &amp; Time (Optional)
                  <input
                    type="datetime-local"
                    value={reqEndDate}
                    onChange={(e) => setReqEndDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs font-mono"
                  />
                </label>
              </div>

              <div className="block text-xs font-semibold">
                <span>Venue Address (Google Places Search)</span>
                <VenueAutocompleteInput
                  value={reqLocation}
                  onChangeText={(val) => {
                    setReqLocation(val);
                    setReqSelectedVenue(null);
                  }}
                  onSelectPlace={(place) => {
                    setReqSelectedVenue(place);
                    setReqLocation(place.venueAddress);
                  }}
                  placeholder="Search Nigerian hall, campus building, or address..."
                />
                {reqSelectedVenue && (
                  <p className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                    Verified Google Place pin ready ({reqSelectedVenue.venueLat.toFixed(4)},{' '}
                    {reqSelectedVenue.venueLng.toFixed(4)})
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-semibold">
                  Online Link (if Hybrid/Virtual)
                  <input
                    type="url"
                    value={reqOnlineLink}
                    onChange={(e) => setReqOnlineLink(e.target.value)}
                    placeholder="https://meet.google.com/..."
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs"
                  />
                </label>

                <label className="block text-xs font-semibold">
                  Seat Capacity (Optional)
                  <input
                    type="number"
                    min={1}
                    max={50000}
                    value={reqCapacity}
                    onChange={(e) => setReqCapacity(e.target.value)}
                    placeholder="e.g. 120 (enables Waitlist)"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs font-mono"
                  />
                </label>
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs"
                >
                  {submitError}
                </div>
              )}

              <button
                type="submit"
                disabled={submittingReq}
                className="w-full rounded-lg bg-[#E85D04] py-2.5 text-xs font-semibold text-white hover:bg-[#d15203] disabled:opacity-50 cursor-pointer"
              >
                {submittingReq ? 'Submitting request...' : 'Submit for Admin Approval'}
              </button>
            </form>
          </div>
        )}
      </div>
    </GoogleMapsShell>
  );
}
