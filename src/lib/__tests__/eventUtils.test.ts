import { describe, expect, it } from 'vitest';
import {
  buildEventIcsContent,
  buildGoogleCalendarUrl,
  computeRemindAtIso,
  formatLagosDateTime,
  getCountdownLabel,
  getGoogleMapsDirectionsUrl,
  parseEventDate,
} from '../eventUtils';
import type { CmsContent } from '../../types';

const sampleEvent: CmsContent = {
  id: 'evt_test_unilag',
  type: 'event',
  title: 'UNILAG Robotics & Control Workshop',
  slug: 'unilag-robotics-workshop',
  summary: 'Hands-on PID motor tuning and PCB review.',
  category: 'Workshop',
  university: 'UNILAG',
  eventDate: '2027-05-12T10:00',
  eventLocation: 'Faculty of Engineering, UNILAG Akoka, Lagos',
  venueLat: 6.5158,
  venueLng: 3.3898,
  venuePlaceId: 'ChIJTestPlaceId123',
  venueAddress: 'Faculty of Engineering, University of Lagos, Akoka, Lagos',
  status: 'published',
  createdAt: '2026-12-01T08:00:00.000Z',
};

describe('eventUtils', () => {
  it('parses naive datetime-local strings as Africa/Lagos (+01:00)', () => {
    const parsed = parseEventDate('2027-05-12T10:00');
    expect(parsed).not.toBeNull();
    // 10:00 WAT (+01:00) == 09:00 UTC
    expect(parsed?.toISOString()).toBe('2027-05-12T09:00:00.000Z');
  });

  it('formats Lagos WAT timestamps cleanly', () => {
    const label = formatLagosDateTime('2027-05-12T10:00');
    expect(label).toContain('(WAT)');
    expect(label).toContain('2027');
  });

  it('builds valid Google Calendar URL with Africa/Lagos ctz and UTC date stamps', () => {
    const url = buildGoogleCalendarUrl(sampleEvent);
    expect(url).toContain('https://calendar.google.com/calendar/render?');
    expect(url).toContain('action=TEMPLATE');
    expect(url).toContain('ctz=Africa%2FLagos');
    // 09:00Z to 11:00Z (default +2h)
    expect(url).toContain('dates=20270512T090000Z%2F20270512T110000Z');
    expect(url).toContain('University+of+Lagos');
  });

  it('generates RFC 5545 .ics calendar content with GEO coordinates and VALARM reminder', () => {
    const ics = buildEventIcsContent(sampleEvent, 30);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('DTSTART:20270512T090000Z');
    expect(ics).toContain('DTEND:20270512T110000Z');
    expect(ics).toContain('GEO:6.5158;3.3898');
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('TRIGGER:-PT30M');
    expect(ics).toContain('END:VCALENDAR');
  });

  it('builds Google Maps directions URL prioritizing lat/lng and placeId', () => {
    const url = getGoogleMapsDirectionsUrl(sampleEvent);
    expect(url).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=6.5158,3.3898&destination_place_id=ChIJTestPlaceId123'
    );
  });

  it('computes future reminder timestamp accurately', () => {
    const remindAt = computeRemindAtIso('2027-05-12T10:00', 60);
    // 09:00Z minus 60m = 08:00Z
    expect(remindAt).toBe('2027-05-12T08:00:00.000Z');
  });

  it('returns accurate countdown status labels', () => {
    const startMs = new Date('2027-05-12T09:00:00.000Z').getTime();
    expect(getCountdownLabel('2027-05-12T10:00', undefined, startMs - 90 * 60_000)).toEqual({
      label: 'In 1h 30m',
      isPast: false,
      isLive: false,
    });
    expect(getCountdownLabel('2027-05-12T10:00', undefined, startMs + 30 * 60_000)).toEqual({
      label: 'Happening now',
      isPast: false,
      isLive: true,
    });
    expect(getCountdownLabel('2027-05-12T10:00', undefined, startMs + 3 * 3600_000)).toEqual({
      label: 'Completed',
      isPast: true,
      isLive: false,
    });
  });
});
