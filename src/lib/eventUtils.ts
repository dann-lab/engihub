import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import type {
  CmsContent,
  EventReminder,
  EventRsvpRecord,
  EventRsvpStatus,
  EventStats,
  EventStatsAttendeePreview,
  StudentProfile,
} from '../types';

export const EVENT_TIMEZONE = 'Africa/Lagos';

export const REMINDER_LEAD_OPTIONS = [
  { minutes: 0, label: 'At event start' },
  { minutes: 15, label: '15 minutes before' },
  { minutes: 60, label: '1 hour before' },
  { minutes: 1440, label: '24 hours before' },
] as const;

export function parseEventDate(raw?: string): Date | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Interpret datetime-local strings without timezone offset in Africa/Lagos (+01:00 WAT)
  const hasOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  const normalized =
    !hasOffset && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(trimmed)
      ? `${trimmed}+01:00`
      : trimmed;

  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function getEventEndDate(ev: Pick<CmsContent, 'eventDate' | 'eventEndDate'>): Date | null {
  const start = parseEventDate(ev.eventDate);
  const explicitEnd = parseEventDate(ev.eventEndDate);
  if (explicitEnd && (!start || explicitEnd.getTime() > start.getTime())) {
    return explicitEnd;
  }
  if (!start) return null;
  return new Date(start.getTime() + 2 * 60 * 60 * 1000);
}

export function formatLagosDateTime(raw?: string): string {
  const d = parseEventDate(raw);
  if (!d) return 'Date TBA';
  try {
    const formatted = new Intl.DateTimeFormat('en-NG', {
      timeZone: EVENT_TIMEZONE,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(d);
    return `${formatted} (WAT)`;
  } catch {
    return d.toLocaleString();
  }
}

export function getCountdownLabel(
  raw?: string,
  endRaw?: string,
  nowMs = Date.now()
): { label: string; isPast: boolean; isLive: boolean } {
  const start = parseEventDate(raw);
  if (!start) return { label: 'Schedule TBA', isPast: false, isLive: false };
  const end = getEventEndDate({ eventDate: raw, eventEndDate: endRaw }) || new Date(start.getTime() + 2 * 3600_000);

  if (nowMs >= start.getTime() && nowMs <= end.getTime()) {
    return { label: 'Happening now', isPast: false, isLive: true };
  }
  if (nowMs > end.getTime()) {
    return { label: 'Completed', isPast: true, isLive: false };
  }

  const diffMs = start.getTime() - nowMs;
  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  if (days > 0) return { label: `In ${days}d ${hours}h`, isPast: false, isLive: false };
  if (hours > 0) return { label: `In ${hours}h ${mins}m`, isPast: false, isLive: false };
  return { label: totalMinutes <= 1 ? 'Starting shortly' : `In ${totalMinutes}m`, isPast: false, isLive: false };
}

export function toCalendarUtcStamp(date: Date): string {
  return date.toISOString().replace(/-|:|\.\d{3}/g, '');
}

export function buildGoogleCalendarUrl(ev: CmsContent): string {
  const start = parseEventDate(ev.eventDate) || new Date(Date.now() + 7 * 24 * 3600_000);
  const end = getEventEndDate(ev) || new Date(start.getTime() + 2 * 3600_000);

  const location = ev.venueAddress || ev.eventLocation || ev.onlineLink || 'Nigeria';
  const eventPageUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}/events?event=${encodeURIComponent(ev.id)}`
      : `https://nigine.app/events?event=${encodeURIComponent(ev.id)}`;

  const detailsParts = [
    ev.summary || '',
    ev.university ? `Campus: ${ev.university}` : '',
    ev.onlineLink ? `Online Link: ${ev.onlineLink}` : '',
    `Event Page: ${eventPageUrl}`,
  ].filter(Boolean);

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: ev.title,
    dates: `${toCalendarUtcStamp(start)}/${toCalendarUtcStamp(end)}`,
    details: detailsParts.join('\n\n'),
    location,
    ctz: EVENT_TIMEZONE,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function buildEventIcsContent(ev: CmsContent, reminderMinutes = 60): string {
  const start = parseEventDate(ev.eventDate) || new Date(Date.now() + 7 * 24 * 3600_000);
  const end = getEventEndDate(ev) || new Date(start.getTime() + 2 * 3600_000);
  const location = ev.venueAddress || ev.eventLocation || ev.onlineLink || 'Nigeria';
  const description = [ev.summary, ev.onlineLink ? `Online Link: ${ev.onlineLink}` : '']
    .filter(Boolean)
    .join('\n\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NIGINE EngineHub//Campus Events//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${ev.id}@nigine.app`,
    `DTSTAMP:${toCalendarUtcStamp(new Date())}`,
    `DTSTART:${toCalendarUtcStamp(start)}`,
    `DTEND:${toCalendarUtcStamp(end)}`,
    `SUMMARY:${escapeIcsText(ev.title)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    `LOCATION:${escapeIcsText(location)}`,
  ];

  if (typeof ev.venueLat === 'number' && typeof ev.venueLng === 'number') {
    lines.push(`GEO:${ev.venueLat};${ev.venueLng}`);
  }

  if (reminderMinutes >= 0) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`Reminder: ${ev.title}`)}`,
      `TRIGGER:-PT${Math.max(0, Math.round(reminderMinutes))}M`,
      'END:VALARM'
    );
  }

  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadEventIcs(ev: CmsContent, reminderMinutes = 60): void {
  const ics = buildEventIcsContent(ev, reminderMinutes);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(ev.slug || ev.id || 'nigine-event').replace(/[^a-z0-9-_]/gi, '_')}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getGoogleMapsDirectionsUrl(
  ev: Pick<CmsContent, 'venueLat' | 'venueLng' | 'venuePlaceId' | 'venueAddress' | 'eventLocation' | 'title'>
): string {
  if (typeof ev.venueLat === 'number' && typeof ev.venueLng === 'number') {
    const base = `https://www.google.com/maps/dir/?api=1&destination=${ev.venueLat},${ev.venueLng}`;
    return ev.venuePlaceId
      ? `${base}&destination_place_id=${encodeURIComponent(ev.venuePlaceId)}`
      : base;
  }
  const q = ev.venueAddress || ev.eventLocation || ev.title || 'Nigeria';
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`;
}

export function computeRemindAtIso(eventDate?: string, leadMinutes = 60): string {
  const parsed = parseEventDate(eventDate);
  if (!parsed) {
    return new Date(Date.now() + 60 * 60_000).toISOString();
  }
  const triggerMs = parsed.getTime() - Math.max(0, leadMinutes) * 60_000;
  // Never schedule infinitely far in the past for newly registered future events; clamp to now if lead time already passed
  const safeMs = Math.max(Date.now() - 5_000, triggerMs);
  return new Date(safeMs).toISOString();
}

export function makeReminderId(uid: string, eventId: string): string {
  const cleanUid = uid.replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanEventId = eventId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${cleanUid}_${cleanEventId}`.slice(0, 120);
}

export function logFirestoreDiagnostic(error: unknown, operation: string, path: string): string {
  const code = (error as { code?: string })?.code || 'unknown';
  const rawMessage = error instanceof Error ? error.message : String(error || 'Unknown error');
  console.error('[Firestore Event Error]', {
    operation,
    path,
    code,
    uid: auth.currentUser?.uid || null,
    message: rawMessage,
  });

  if (code === 'permission-denied') {
    return 'You do not have permission to update this event registration. Please sign in again.';
  }
  if (code === 'unavailable') {
    return 'Network is currently offline or unreachable. Reconnect and try again.';
  }
  return rawMessage || 'Could not update RSVP right now.';
}

export interface SubmitEventRsvpParams {
  event: CmsContent;
  uid: string;
  profile: StudentProfile | null;
  status: EventRsvpStatus;
  reminderMinutes?: number | null;
}

export interface SubmitEventRsvpResult {
  finalStatus: EventRsvpStatus;
  wasWaitlisted: boolean;
  stats: EventStats;
  reminder: EventReminder | null;
  promotedAttendeeName?: string;
}

export async function submitEventRsvp({
  event,
  uid,
  profile,
  status,
  reminderMinutes = 60,
}: SubmitEventRsvpParams): Promise<SubmitEventRsvpResult> {
  const statsRef = doc(db, 'eventStats', event.id);
  const rsvpRef = doc(db, 'events', event.id, 'rsvps', uid);
  const now = new Date().toISOString();

  const fullName = (profile?.fullName || auth.currentUser?.displayName || 'Engineering Student').slice(0, 80);
  const username = (profile?.username || uid.slice(0, 12)).toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 30);
  const avatarUrl = profile?.avatarUrl || '';
  const university = profile?.universityShort || profile?.university || '';

  let previousStatus: EventRsvpStatus | null = null;
  let finalStatus: EventRsvpStatus = status;
  let wasWaitlisted = false;
  let resultingStats: EventStats = {
    eventId: event.id,
    goingCount: 0,
    maybeCount: 0,
    waitlistCount: 0,
    capacity: event.eventCapacity,
    attendeesPreview: [],
    updatedAt: now,
  };

  try {
    await runTransaction(db, async (tx) => {
      const [statsSnap, existingRsvpSnap] = await Promise.all([tx.get(statsRef), tx.get(rsvpRef)]);

      const existingStats = statsSnap.exists()
        ? (statsSnap.data() as Partial<EventStats>)
        : {};
      const existingRsvp = existingRsvpSnap.exists()
        ? (existingRsvpSnap.data() as EventRsvpRecord)
        : null;

      previousStatus = existingRsvp?.status || null;

      let goingCount = typeof existingStats.goingCount === 'number' ? existingStats.goingCount : 0;
      let maybeCount = typeof existingStats.maybeCount === 'number' ? existingStats.maybeCount : 0;
      let waitlistCount = typeof existingStats.waitlistCount === 'number' ? existingStats.waitlistCount : 0;
      const capacity =
        typeof event.eventCapacity === 'number' && event.eventCapacity > 0
          ? event.eventCapacity
          : typeof existingStats.capacity === 'number' && existingStats.capacity > 0
            ? existingStats.capacity
            : undefined;

      // Determine effective status with transactional capacity enforcement
      finalStatus = status;
      if (
        status === 'going' &&
        previousStatus !== 'going' &&
        typeof capacity === 'number' &&
        goingCount >= capacity
      ) {
        finalStatus = 'waitlist';
        wasWaitlisted = true;
      }

      // Decrement previous bucket
      if (previousStatus === 'going') goingCount = Math.max(0, goingCount - 1);
      if (previousStatus === 'maybe') maybeCount = Math.max(0, maybeCount - 1);
      if (previousStatus === 'waitlist') waitlistCount = Math.max(0, waitlistCount - 1);

      // Increment next bucket
      if (finalStatus === 'going') goingCount += 1;
      if (finalStatus === 'maybe') maybeCount += 1;
      if (finalStatus === 'waitlist') waitlistCount += 1;

      const currentPreview: EventStatsAttendeePreview[] = Array.isArray(existingStats.attendeesPreview)
        ? existingStats.attendeesPreview.filter((p) => p && p.uid && p.uid !== uid)
        : [];

      if (finalStatus === 'going' || finalStatus === 'maybe') {
        currentPreview.unshift({ uid, fullName, username, avatarUrl });
      }

      const nextPreview = currentPreview.slice(0, 6);

      const rsvpPayload: EventRsvpRecord = {
        uid,
        eventId: event.id,
        fullName,
        username,
        avatarUrl,
        university,
        status: finalStatus,
        reminderMinutes: finalStatus === 'not_going' ? null : reminderMinutes,
        createdAt: existingRsvp?.createdAt || now,
        updatedAt: now,
      };

      const statsPayload: Record<string, unknown> = {
        eventId: event.id,
        goingCount,
        maybeCount,
        waitlistCount,
        attendeesPreview: nextPreview,
        updatedAt: now,
      };
      if (typeof capacity === 'number' && capacity > 0) {
        statsPayload.capacity = capacity;
      }

      tx.set(rsvpRef, rsvpPayload);
      tx.set(statsRef, statsPayload);

      resultingStats = {
        eventId: event.id,
        goingCount,
        maybeCount,
        waitlistCount,
        capacity,
        attendeesPreview: nextPreview,
        updatedAt: now,
      };
    });
  } catch (err) {
    const friendly = logFirestoreDiagnostic(err, 'transaction', `events/${event.id}/rsvps/${uid}`);
    throw new Error(friendly);
  }

  // Sync userPrivate rsvpEventIds cleanly without blocking transaction
  const isActiveAttendee = finalStatus === 'going' || finalStatus === 'maybe' || finalStatus === 'waitlist';
  await updateDoc(doc(db, 'users', uid), {
    rsvpEventIds: isActiveAttendee ? arrayUnion(event.id) : arrayRemove(event.id),
    updatedAt: now,
  }).catch((err) => {
    logFirestoreDiagnostic(err, 'updateDoc', `users/${uid}`);
  });

  // Auto-promote earliest waitlisted attendee if someone freed up a 'going' seat
  let promotedAttendeeName: string | undefined;
  if (previousStatus === 'going' && finalStatus !== 'going' && resultingStats.waitlistCount > 0) {
    try {
      const waitSnap = await getDocs(
        query(collection(db, 'events', event.id, 'rsvps'), where('status', '==', 'waitlist'))
      );
      const candidates = waitSnap.docs
        .map((d) => d.data() as EventRsvpRecord)
        .filter((r) => r.uid !== uid)
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

      const nextInLine = candidates[0];
      if (nextInLine) {
        const promoRsvpRef = doc(db, 'events', event.id, 'rsvps', nextInLine.uid);
        await runTransaction(db, async (tx) => {
          const [promoSnap, stSnap] = await Promise.all([tx.get(promoRsvpRef), tx.get(statsRef)]);
          if (!promoSnap.exists()) return;
          const pData = promoSnap.data() as EventRsvpRecord;
          if (pData.status !== 'waitlist') return;

          const sData = (stSnap.exists() ? stSnap.data() : {}) as Partial<EventStats>;
          const cap = typeof sData.capacity === 'number' && sData.capacity > 0 ? sData.capacity : undefined;
          const curGoing = typeof sData.goingCount === 'number' ? sData.goingCount : 0;
          if (cap && curGoing >= cap) return;

          const promoTime = new Date().toISOString();
          tx.update(promoRsvpRef, {
            status: 'going',
            updatedAt: promoTime,
          });

          const existingPreview = Array.isArray(sData.attendeesPreview)
            ? sData.attendeesPreview.filter((p) => p.uid !== nextInLine.uid)
            : [];
          existingPreview.unshift({
            uid: nextInLine.uid,
            fullName: nextInLine.fullName,
            username: nextInLine.username,
            avatarUrl: nextInLine.avatarUrl || '',
          });

          const updatedStats: Record<string, unknown> = {
            eventId: event.id,
            goingCount: curGoing + 1,
            maybeCount: typeof sData.maybeCount === 'number' ? sData.maybeCount : 0,
            waitlistCount: Math.max(0, (typeof sData.waitlistCount === 'number' ? sData.waitlistCount : 1) - 1),
            attendeesPreview: existingPreview.slice(0, 6),
            updatedAt: promoTime,
          };
          if (cap) updatedStats.capacity = cap;
          tx.set(statsRef, updatedStats);

          promotedAttendeeName = nextInLine.fullName;
        });

        if (promotedAttendeeName) {
          await setDoc(doc(db, 'notifications', `promo_${event.id}_${nextInLine.uid}_${Date.now()}`), {
            recipientUid: nextInLine.uid,
            actorUid: uid,
            actorName: 'NIGINE Events',
            actorUsername: 'nigine_events',
            type: 'event_update',
            eventId: event.id,
            preview: `A seat opened up! You were promoted from Waitlist to Going for "${event.title.slice(0, 75)}".`,
            read: false,
            createdAt: new Date().toISOString(),
          }).catch(() => {});
        }
      }
    } catch (err) {
      logFirestoreDiagnostic(err, 'waitlist-promotion', `events/${event.id}/rsvps`);
    }
  }

  // Create/update or remove in-app event reminder
  let savedReminder: EventReminder | null = null;
  if (isActiveAttendee && typeof reminderMinutes === 'number' && reminderMinutes >= 0) {
    savedReminder = await updateEventReminder({
      uid,
      event,
      leadMinutes: reminderMinutes,
      enabled: true,
    });
  } else {
    await updateEventReminder({
      uid,
      event,
      leadMinutes: 0,
      enabled: false,
    });
  }

  // Record confirmation notification on Going / Waitlist / Maybe
  if (isActiveAttendee) {
    const label =
      finalStatus === 'going'
        ? 'Seat confirmed'
        : finalStatus === 'waitlist'
          ? 'Added to waitlist'
          : 'Marked Maybe';
    await setDoc(doc(db, 'notifications', `rsvp_${event.id}_${uid}_${Date.now()}`), {
      recipientUid: uid,
      actorUid: uid,
      actorName: fullName,
      actorUsername: username,
      type: 'event_reminder',
      eventId: event.id,
      preview: `${label} for "${event.title.slice(0, 70)}" · ${formatLagosDateTime(event.eventDate)}`,
      read: false,
      createdAt: now,
    }).catch(() => {});
  }

  return {
    finalStatus,
    wasWaitlisted,
    stats: resultingStats,
    reminder: savedReminder,
    promotedAttendeeName,
  };
}

export async function updateEventReminder({
  uid,
  event,
  leadMinutes,
  enabled,
}: {
  uid: string;
  event: CmsContent;
  leadMinutes: number;
  enabled: boolean;
}): Promise<EventReminder | null> {
  const reminderId = makeReminderId(uid, event.id);
  const ref = doc(db, 'eventReminders', reminderId);

  if (!enabled) {
    await deleteDoc(ref).catch((err) => {
      logFirestoreDiagnostic(err, 'deleteDoc', `eventReminders/${reminderId}`);
    });
    return null;
  }

  const now = new Date().toISOString();
  const payload: EventReminder = {
    id: reminderId,
    uid,
    eventId: event.id,
    eventTitle: event.title.slice(0, 160),
    eventDate: event.eventDate || now,
    eventLocation: (event.venueAddress || event.eventLocation || event.onlineLink || 'Nigeria').slice(0, 200),
    university: (event.university || '').slice(0, 120),
    leadMinutes,
    remindAt: computeRemindAtIso(event.eventDate, leadMinutes),
    triggered: false,
    dismissed: false,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(ref, payload);
    return payload;
  } catch (err) {
    const friendly = logFirestoreDiagnostic(err, 'setDoc', `eventReminders/${reminderId}`);
    throw new Error(friendly);
  }
}

export async function snoozeEventReminder(reminderId: string, minutes = 15): Promise<void> {
  const now = new Date();
  const nextRemindAt = new Date(now.getTime() + minutes * 60_000).toISOString();
  await updateDoc(doc(db, 'eventReminders', reminderId), {
    remindAt: nextRemindAt,
    triggered: false,
    dismissed: false,
    updatedAt: now.toISOString(),
  });
}

export async function dismissEventReminder(reminderId: string): Promise<void> {
  await updateDoc(doc(db, 'eventReminders', reminderId), {
    triggered: true,
    dismissed: true,
    updatedAt: new Date().toISOString(),
  });
}

export function exportAttendeesCsv(eventTitle: string, rsvps: EventRsvpRecord[]): void {
  const header = ['Full Name', 'Username', 'University', 'Status', 'Reminder Lead (min)', 'Updated At'];
  const csvEscape = (v: string | number | null | undefined) => {
    const s = String(v ?? '');
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = rsvps.map((r) =>
    [
      csvEscape(r.fullName),
      csvEscape(`@${r.username}`),
      csvEscape(r.university || ''),
      csvEscape(r.status),
      csvEscape(r.reminderMinutes ?? ''),
      csvEscape(r.updatedAt),
    ].join(',')
  );

  const csvContent = [header.join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${eventTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-attendees.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
