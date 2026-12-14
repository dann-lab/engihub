import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, Calendar, Clock, MapPin, Navigation, X } from 'lucide-react';
import { collection, doc, onSnapshot, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';
import type { EventReminder } from '../../types';
import {
  buildGoogleCalendarUrl,
  dismissEventReminder,
  formatLagosDateTime,
  getCountdownLabel,
  getGoogleMapsDirectionsUrl,
  snoozeEventReminder,
} from '../../lib/eventUtils';

export function EventReminderWatcher() {
  const { firebaseUser, profile } = useAuth();
  const [reminders, setReminders] = useState<EventReminder[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const triggeredIdsRef = useRef<Record<string, boolean>>({});

  useEffect(() => {
    if (!firebaseUser) {
      setReminders([]);
      return;
    }

    const q = query(
      collection(db, 'eventReminders'),
      where('uid', '==', firebaseUser.uid)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as EventReminder)
          .sort((a, b) => new Date(a.remindAt).getTime() - new Date(b.remindAt).getTime());
        setReminders(list);
      },
      (err) => {
        console.error('[EventReminderWatcher] listener error:', err);
      }
    );

    return unsub;
  }, [firebaseUser]);

  // Poll every 20 seconds to check if a reminder time has arrived
  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 20_000);
    return () => window.clearInterval(interval);
  }, []);

  // Trigger persistent notification + browser notification once per reminder when remindAt <= now
  useEffect(() => {
    if (!firebaseUser || reminders.length === 0) return;

    reminders.forEach((r) => {
      if (r.dismissed || r.triggered || triggeredIdsRef.current[r.id]) return;
      const remindTime = new Date(r.remindAt).getTime();
      if (Number.isNaN(remindTime) || remindTime > nowMs) return;

      triggeredIdsRef.current[r.id] = true;
      const nowIso = new Date().toISOString();

      updateDoc(doc(db, 'eventReminders', r.id), {
        triggered: true,
        updatedAt: nowIso,
      }).catch(() => {});

      const actorName = profile?.fullName || 'NIGINE Events';
      const actorUsername = profile?.username || 'nigine_events';
      setDoc(doc(db, 'notifications', `rem_${r.id}_${Date.now()}`), {
        recipientUid: firebaseUser.uid,
        actorUid: firebaseUser.uid,
        actorName,
        actorUsername,
        type: 'event_reminder',
        eventId: r.eventId,
        preview: `Reminder: "${r.eventTitle}" starts ${getCountdownLabel(r.eventDate).label} · ${r.eventLocation}`,
        read: false,
        createdAt: nowIso,
      }).catch(() => {});

      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification(`Event Reminder: ${r.eventTitle}`, {
            body: `${formatLagosDateTime(r.eventDate)} · ${r.eventLocation}`,
          });
        } catch {
          // Ignore browser Notification failures inside restricted frames
        }
      }
    });
  }, [firebaseUser, profile, reminders, nowMs]);

  const dueReminders = reminders.filter((r) => {
    if (r.dismissed) return false;
    const t = new Date(r.remindAt).getTime();
    return !Number.isNaN(t) && t <= nowMs;
  });

  if (dueReminders.length === 0) return null;

  const active = dueReminders[0];
  const countdown = getCountdownLabel(active.eventDate, undefined, nowMs);
  const calendarUrl = buildGoogleCalendarUrl({
    id: active.eventId,
    type: 'event',
    title: active.eventTitle,
    slug: active.eventId,
    summary: `Registered campus event (${active.university || 'NIGINE'}).`,
    eventDate: active.eventDate,
    eventLocation: active.eventLocation,
    university: active.university,
    status: 'published',
    createdAt: active.createdAt,
  });
  const directionsUrl = getGoogleMapsDirectionsUrl({
    title: active.eventTitle,
    eventLocation: active.eventLocation,
  });

  return (
    <div
      role="status"
      className="border-b border-[#E85D04]/30 bg-[#E85D04]/10 dark:bg-[#E85D04]/15 px-4 py-2.5 text-xs"
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <span className="p-1.5 rounded-lg bg-[#E85D04] text-white shrink-0">
            <BellRing className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <p className="font-bold text-slate-950 dark:text-white truncate">
              Event Reminder: {active.eventTitle}{' '}
              <span className="font-mono text-[11px] text-[#E85D04] ml-1">
                ({countdown.label})
              </span>
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3 text-[#E85D04]" />
                {formatLagosDateTime(active.eventDate)}
              </span>
              {active.eventLocation && (
                <span className="inline-flex items-center gap-1 truncate max-w-xs">
                  <MapPin className="w-3 h-3 text-[#E85D04]" />
                  {active.eventLocation}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to={`/events?event=${encodeURIComponent(active.eventId)}`}
            className="rounded-lg bg-[#E85D04] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#d15203]"
          >
            View Event &amp; Map
          </Link>
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-200 hover:border-[#E85D04]"
          >
            <Navigation className="w-3 h-3 text-[#E85D04]" /> Directions
          </a>
          <a
            href={calendarUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-200 hover:border-[#E85D04]"
          >
            <Calendar className="w-3 h-3 text-sky-500" /> Google Calendar
          </a>
          <button
            type="button"
            onClick={() => void snoozeEventReminder(active.id, 15)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800"
          >
            Snooze 15m
          </button>
          <button
            type="button"
            onClick={() => void dismissEventReminder(active.id)}
            aria-label="Dismiss reminder"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
