import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Compass, ExternalLink, Loader2, MapPin, Navigation, RefreshCw, Search } from 'lucide-react';
import type { CmsContent, EventStats } from '../../types';
import { formatLagosDateTime, getGoogleMapsDirectionsUrl } from '../../lib/eventUtils';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const GMP_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];
const DEFAULT_NIGERIA_CENTER = { lat: 9.082, lng: 8.6753 };

export interface ResolvedVenueCoords {
  lat: number;
  lng: number;
  placeId?: string;
  formattedAddress?: string;
  displayName?: string;
}

// Module-level session cache (using plain Record so global Map is never shadowed)
const resolvedVenueCache: Record<string, ResolvedVenueCoords | 'error'> = {};
const inFlightVenueLookups: Record<string, Promise<ResolvedVenueCoords | null>> = {};

export function GoogleMapsShell({ children }: { children: React.ReactNode }) {
  if (!MAPS_API_KEY) {
    return <>{children}</>;
  }
  return (
    <APIProvider
      apiKey={MAPS_API_KEY}
      libraries={['places', 'marker']}
      language="en"
      region="NG"
    >
      {children}
    </APIProvider>
  );
}

async function resolvePlaceCoordinates(
  placesLib: google.maps.PlacesLibrary,
  textQuery: string
): Promise<ResolvedVenueCoords | null> {
  const key = textQuery.trim().toLowerCase();
  if (!key) return null;

  const cached = resolvedVenueCache[key];
  if (cached === 'error') return null;
  if (cached) return cached;

  if (key in inFlightVenueLookups) {
    return inFlightVenueLookups[key];
  }

  const reqPromise = placesLib.Place.searchByText({
    textQuery,
    fields: ['displayName', 'formattedAddress', 'location', 'id'],
    maxResultCount: 1,
    region: 'ng',
    language: 'en',
  })
    .then(({ places }) => {
      const first = places?.[0];
      const loc = first?.location;
      if (!loc) {
        resolvedVenueCache[key] = 'error';
        return null;
      }
      const coords: ResolvedVenueCoords = {
        lat: typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat),
        lng: typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng),
        placeId: first.id,
        formattedAddress: first.formattedAddress || undefined,
        displayName: first.displayName || undefined,
      };
      resolvedVenueCache[key] = coords;
      return coords;
    })
    .catch((err) => {
      console.error('[Google Maps Places Search Error]', err);
      resolvedVenueCache[key] = 'error';
      return null;
    })
    .finally(() => {
      delete inFlightVenueLookups[key];
    });

  inFlightVenueLookups[key] = reqPromise;
  return reqPromise;
}

function MapsUnavailableFallback({
  event,
  heightClass = 'h-60',
  reason,
}: {
  event: Pick<CmsContent, 'title' | 'eventLocation' | 'venueAddress' | 'venueLat' | 'venueLng' | 'venuePlaceId'>;
  heightClass?: string;
  reason?: string;
}) {
  const directionsUrl = getGoogleMapsDirectionsUrl(event);
  return (
    <div
      className={`${heightClass} w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1117] flex flex-col items-center justify-center p-5 text-center gap-3`}
    >
      <div className="w-10 h-10 rounded-full bg-[#E85D04]/10 text-[#E85D04] flex items-center justify-center">
        <MapPin className="w-5 h-5" />
      </div>
      <div className="space-y-1 max-w-sm">
        <p className="text-xs font-semibold text-slate-900 dark:text-white">
          {event.venueAddress || event.eventLocation || event.title}
        </p>
        <p className="text-[11px] text-slate-500">
          {reason || 'Interactive venue map preview is unavailable right now.'}
        </p>
      </div>
      <a
        href={directionsUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 rounded-lg bg-[#E85D04] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#d15203] transition-colors"
      >
        <Navigation className="w-3.5 h-3.5" /> Open in Google Maps Directions
        <ExternalLink className="w-3 h-3" />
      </a>
    </div>
  );
}

function SingleVenueMapInner({
  event,
  heightClass = 'h-64 sm:h-72',
}: {
  event: CmsContent;
  heightClass?: string;
}) {
  const apiStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(true);

  const hasStoredCoords =
    typeof event.venueLat === 'number' &&
    typeof event.venueLng === 'number' &&
    Number.isFinite(event.venueLat) &&
    Number.isFinite(event.venueLng);

  const lookupQuery = [event.venueAddress || event.eventLocation, event.university, 'Nigeria']
    .filter((s) => typeof s === 'string' && s.trim().length > 0 && !/online|virtual|zoom|meet/i.test(s))
    .join(', ');

  const [resolved, setResolved] = useState<ResolvedVenueCoords | null>(() => {
    if (hasStoredCoords) {
      return {
        lat: event.venueLat as number,
        lng: event.venueLng as number,
        placeId: event.venuePlaceId,
        formattedAddress: event.venueAddress || event.eventLocation,
        displayName: event.title,
      };
    }
    const cached = lookupQuery ? resolvedVenueCache[lookupQuery.toLowerCase()] : undefined;
    return cached && cached !== 'error' ? cached : null;
  });

  const [resolving, setResolving] = useState(false);
  const lastQueriedRef = useRef<string | null>(null);

  useEffect(() => {
    if (hasStoredCoords) {
      setResolved({
        lat: event.venueLat as number,
        lng: event.venueLng as number,
        placeId: event.venuePlaceId,
        formattedAddress: event.venueAddress || event.eventLocation,
        displayName: event.title,
      });
      return;
    }

    if (!placesLib || !lookupQuery) return;
    const key = `${event.id}::${lookupQuery.toLowerCase()}`;
    if (lastQueriedRef.current === key) return;

    let cancelled = false;
    setResolving(true);
    resolvePlaceCoordinates(placesLib, lookupQuery)
      .then((coords) => {
        if (cancelled) return;
        lastQueriedRef.current = key;
        if (coords) setResolved(coords);
      })
      .finally(() => {
        if (!cancelled) setResolving(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    hasStoredCoords,
    event.id,
    event.venueLat,
    event.venueLng,
    event.venuePlaceId,
    event.venueAddress,
    event.eventLocation,
    event.title,
    placesLib,
    lookupQuery,
  ]);

  if (apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE) {
    return (
      <MapsUnavailableFallback
        event={event}
        heightClass={heightClass}
        reason="Google Maps API key quota or loading limit reached. Use the external Google Maps link below."
      />
    );
  }

  if (!resolved) {
    if (resolving || apiStatus === APILoadingStatus.LOADING || apiStatus === APILoadingStatus.NOT_LOADED) {
      return (
        <div
          className={`${heightClass} w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1117] flex flex-col items-center justify-center gap-2 text-xs text-slate-500`}
        >
          <Loader2 className="w-5 h-5 animate-spin text-[#E85D04]" />
          <span>Locating campus venue on Google Maps...</span>
        </div>
      );
    }
    return (
      <MapsUnavailableFallback
        event={event}
        heightClass={heightClass}
        reason={
          event.onlineLink
            ? 'This event uses an online session or hybrid campus venue.'
            : 'Exact coordinates not found for this venue text.'
        }
      />
    );
  }

  const position = { lat: resolved.lat, lng: resolved.lng };
  const directionsUrl = getGoogleMapsDirectionsUrl({
    ...event,
    venueLat: resolved.lat,
    venueLng: resolved.lng,
    venuePlaceId: resolved.placeId || event.venuePlaceId,
  });

  return (
    <div className="space-y-2">
      <div
        className={`${heightClass} w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 relative`}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={position}
          center={position}
          defaultZoom={15}
          gestureHandling="cooperative"
          mapTypeControl={false}
          streetViewControl={false}
          fullscreenControl
          internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
          className="w-full h-full"
        >
          <AdvancedMarker
            ref={markerRef}
            position={position}
            title={event.venueAddress || event.eventLocation || event.title}
            onClick={() => setInfoOpen(true)}
          >
            <Pin background="#E85D04" borderColor="#9A3412" glyphColor="#FFFFFF" scale={1.15} />
          </AdvancedMarker>
          {infoOpen && marker && (
            <InfoWindow anchor={marker} maxWidth={250} onCloseClick={() => setInfoOpen(false)}>
              <div className="text-slate-900 space-y-1 p-0.5">
                <p className="font-bold text-xs leading-snug">{event.title}</p>
                <p className="text-[11px] text-slate-600 leading-snug">
                  {resolved.formattedAddress || event.venueAddress || event.eventLocation}
                </p>
                <a
                  href={directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E85D04] hover:underline pt-0.5"
                >
                  <Navigation className="w-3 h-3" /> Get Directions
                </a>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span className="truncate max-w-md">
          {resolved.formattedAddress || event.venueAddress || event.eventLocation}
        </span>
        <a
          href={directionsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-[#E85D04] hover:underline shrink-0"
        >
          <Compass className="w-3.5 h-3.5" /> Directions in Google Maps
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </div>
  );
}

export function EventVenueMap({
  event,
  heightClass = 'h-64 sm:h-72',
}: {
  event: CmsContent;
  heightClass?: string;
}) {
  if (!MAPS_API_KEY) {
    return (
      <MapsUnavailableFallback
        event={event}
        heightClass={heightClass}
        reason="Add VITE_GOOGLE_MAPS_API_KEY to preview embedded maps here."
      />
    );
  }
  return <SingleVenueMapInner event={event} heightClass={heightClass} />;
}

function OverviewMarkerItem({
  event,
  position,
  stats,
  isSelected,
  onSelect,
  onOpenDetails,
}: {
  event: CmsContent;
  position: { lat: number; lng: number };
  stats?: EventStats;
  isSelected: boolean;
  onSelect: () => void;
  onOpenDetails: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={position}
        title={event.title}
        onClick={onSelect}
      >
        <Pin
          background={isSelected ? '#059669' : '#E85D04'}
          borderColor={isSelected ? '#065F46' : '#9A3412'}
          glyphColor="#FFFFFF"
          scale={isSelected ? 1.25 : 1.05}
        />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={onSelect}>
          <div className="text-slate-900 space-y-1.5 p-0.5">
            <p className="text-[10px] font-mono uppercase font-bold text-[#E85D04]">
              {event.category || 'Event'} · {event.university || 'Nigeria'}
            </p>
            <p className="font-bold text-xs leading-snug">{event.title}</p>
            <p className="text-[11px] text-slate-600">{formatLagosDateTime(event.eventDate)}</p>
            <p className="text-[11px] text-slate-600">
              {stats?.goingCount ?? 0} Going
              {stats?.maybeCount ? ` · ${stats.maybeCount} Maybe` : ''}
            </p>
            <button
              type="button"
              onClick={onOpenDetails}
              className="mt-1 w-full rounded bg-[#E85D04] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#d15203]"
            >
              View &amp; RSVP
            </button>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function EventsOverviewMapInner({
  events,
  statsMap,
  onSelectEvent,
}: {
  events: CmsContent[];
  statsMap: Record<string, EventStats>;
  onSelectEvent: (eventId: string) => void;
}) {
  const apiStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');
  const [coordsByEvent, setCoordsByEvent] = useState<Record<string, { lat: number; lng: number }>>({});
  const [activeMarkerEventId, setActiveMarkerEventId] = useState<string | null>(null);
  const resolvedIdsRef = useRef<Record<string, boolean>>({});

  const eventsSignature = events
    .map((e) => `${e.id}:${e.venueLat ?? ''}:${e.venueLng ?? ''}:${e.venueAddress || e.eventLocation || ''}`)
    .join('|');

  useEffect(() => {
    const initial: Record<string, { lat: number; lng: number }> = {};
    const toLookup: { id: string; query: string }[] = [];

    events.forEach((ev) => {
      if (typeof ev.venueLat === 'number' && typeof ev.venueLng === 'number') {
        initial[ev.id] = { lat: ev.venueLat, lng: ev.venueLng };
        return;
      }
      const q = [ev.venueAddress || ev.eventLocation, ev.university, 'Nigeria']
        .filter((s) => typeof s === 'string' && s.trim().length > 0 && !/online|virtual|zoom|meet/i.test(s))
        .join(', ');
      if (!q) return;
      const cached = resolvedVenueCache[q.toLowerCase()];
      if (cached && cached !== 'error') {
        initial[ev.id] = { lat: cached.lat, lng: cached.lng };
      } else if (!resolvedIdsRef.current[ev.id] && placesLib) {
        toLookup.push({ id: ev.id, query: q });
      }
    });

    if (Object.keys(initial).length > 0) {
      setCoordsByEvent((prev) => ({ ...prev, ...initial }));
    }

    if (!placesLib || toLookup.length === 0) return;
    let cancelled = false;

    Promise.all(
      toLookup.slice(0, 12).map(async ({ id, query }) => {
        resolvedIdsRef.current[id] = true;
        const found = await resolvePlaceCoordinates(placesLib, query);
        return found ? { id, lat: found.lat, lng: found.lng } : null;
      })
    ).then((results) => {
      if (cancelled) return;
      const additions: Record<string, { lat: number; lng: number }> = {};
      results.forEach((r) => {
        if (r) additions[r.id] = { lat: r.lat, lng: r.lng };
      });
      if (Object.keys(additions).length > 0) {
        setCoordsByEvent((prev) => ({ ...prev, ...additions }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [placesLib, eventsSignature, events]);

  if (apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="h-[420px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] flex flex-col items-center justify-center p-6 text-center gap-2">
        <MapPin className="w-8 h-8 text-[#E85D04]" />
        <p className="text-sm font-bold text-slate-900 dark:text-white">
          Google Maps Overview Unavailable
        </p>
        <p className="text-xs text-slate-500 max-w-md">
          Switch to Card Grid view or open any event card directly for Google Maps directions.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="h-[440px] sm:h-[500px] w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-sm">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={DEFAULT_NIGERIA_CENTER}
          defaultZoom={6}
          gestureHandling="cooperative"
          mapTypeControl={false}
          streetViewControl={false}
          fullscreenControl
          internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
          className="w-full h-full"
        >
          {events.map((ev) => {
            const pos = coordsByEvent[ev.id];
            if (!pos) return null;
            return (
              <OverviewMarkerItem
                key={ev.id}
                event={ev}
                position={pos}
                stats={statsMap[ev.id]}
                isSelected={activeMarkerEventId === ev.id}
                onSelect={() =>
                  setActiveMarkerEventId((curr) => (curr === ev.id ? null : ev.id))
                }
                onOpenDetails={() => onSelectEvent(ev.id)}
              />
            );
          })}
        </GoogleMap>
      </div>
      <p className="text-xs text-slate-500">
        Click any orange pin across Nigeria to inspect schedules, live RSVP counts, and open venue details.
      </p>
    </div>
  );
}

export function EventsOverviewMap({
  events,
  statsMap,
  onSelectEvent,
}: {
  events: CmsContent[];
  statsMap: Record<string, EventStats>;
  onSelectEvent: (eventId: string) => void;
}) {
  if (!MAPS_API_KEY) {
    return (
      <div className="h-[360px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] flex flex-col items-center justify-center p-6 text-center gap-2">
        <MapPin className="w-8 h-8 text-[#E85D04]" />
        <p className="text-sm font-bold text-slate-900 dark:text-white">
          Google Maps API Key Required for Overview Map
        </p>
        <p className="text-xs text-slate-500 max-w-md">
          Configure <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> to browse all campus events interactively on Google Maps.
        </p>
      </div>
    );
  }
  return (
    <EventsOverviewMapInner
      events={events}
      statsMap={statsMap}
      onSelectEvent={onSelectEvent}
    />
  );
}

export interface SelectedVenuePlace {
  eventLocation: string;
  venueAddress: string;
  venueLat: number;
  venueLng: number;
  venuePlaceId: string;
}

function useAutocompleteSuggestions(inputString: string) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);

  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const trimmed = inputString.trim();

  useEffect(() => {
    if (!placesLib) return;

    if (trimmed.length < 2) {
      lastFetchedKeyRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setError(null);
      setIsLoading(false);
      return;
    }

    const requestKey = `${trimmed}::ng::${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      setIsLoading(true);
      setError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        includedRegionCodes: ['ng'],
        language: 'en',
        region: 'ng',
        sessionToken: sessionTokenRef.current,
      })
        .then((res) => {
          if (cancelled) return;
          completed = true;
          setSuggestions(res.suggestions || []);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setIsLoading(false);
          setError(err instanceof Error ? err : new Error(String(err)));
          console.error('[Google Places Autocomplete Error]', err);
        });
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed) {
        if (lastFetchedKeyRef.current === requestKey) {
          lastFetchedKeyRef.current = null;
        }
        setIsLoading(false);
      }
    };
  }, [placesLib, trimmed, retryCount]);

  const retry = useCallback(() => {
    lastFetchedKeyRef.current = null;
    setError(null);
    setRetryCount((c) => c + 1);
  }, []);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    lastFetchedKeyRef.current = null;
    setSuggestions([]);
    setError(null);
    setIsLoading(false);
  }, []);

  return { suggestions, isLoading, error, retry, resetSession };
}

function VenueAutocompleteInner({
  value,
  onChangeText,
  onSelectPlace,
  placeholder = 'Search Nigerian campus venue or hall...',
}: {
  value: string;
  onChangeText: (text: string) => void;
  onSelectPlace: (place: SelectedVenuePlace) => void;
  placeholder?: string;
}) {
  const placesLib = useMapsLibrary('places');
  const onSelectRef = useRef(onSelectPlace);
  onSelectRef.current = onSelectPlace;

  const [focused, setFocused] = useState(false);
  const { suggestions, isLoading, error, retry, resetSession } = useAutocompleteSuggestions(
    focused ? value : ''
  );

  const handleSelectSuggestion = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    const place = suggestion.placePrediction.toPlace();
    try {
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location', 'id'],
      });
      const loc = place.location;
      const lat = loc ? (typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat)) : 0;
      const lng = loc ? (typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng)) : 0;
      const label = place.formattedAddress || place.displayName || suggestion.placePrediction.text.text;

      onChangeText(label);
      if (loc && Number.isFinite(lat) && Number.isFinite(lng)) {
        onSelectRef.current({
          eventLocation: place.displayName || label,
          venueAddress: label,
          venueLat: lat,
          venueLng: lng,
          venuePlaceId: place.id || '',
        });
      }
      resetSession();
      setFocused(false);
    } catch (err) {
      console.error('[Google Place fetchFields Error]', err);
    }
  };

  return (
    <div className="relative">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={value}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            window.setTimeout(() => setFocused(false), 200);
          }}
          onChange={(e) => onChangeText(e.target.value)}
          placeholder={placeholder}
          className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent pl-8 pr-8 py-2 text-xs"
        />
        {isLoading && (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E85D04] absolute right-2.5 top-1/2 -translate-y-1/2" />
        )}
      </div>

      {error && focused && (
        <div
          role="alert"
          className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300"
        >
          <span>Venue search limited right now — you can still type manually.</span>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              retry();
            }}
            className="inline-flex items-center gap-1 font-semibold underline"
          >
            <RefreshCw className="w-3 h-3" /> Retry
          </button>
        </div>
      )}

      {focused && suggestions.length > 0 && (
        <ul className="absolute z-50 mt-1 w-full max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1117] shadow-lg divide-y divide-slate-100 dark:divide-slate-800">
          {suggestions.map((suggestion) => {
            const pred = suggestion.placePrediction;
            if (!pred) return null;
            return (
              <li key={pred.placeId || pred.text.text}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    void handleSelectSuggestion(suggestion);
                  }}
                  className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-start gap-2"
                >
                  <MapPin className="w-3.5 h-3.5 text-[#E85D04] shrink-0 mt-0.5" />
                  <span className="text-slate-800 dark:text-slate-200 leading-snug">
                    {pred.text.text}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function VenueAutocompleteInput({
  value,
  onChangeText,
  onSelectPlace,
  placeholder = 'Search Nigerian campus venue or hall...',
}: {
  value: string;
  onChangeText: (text: string) => void;
  onSelectPlace: (place: SelectedVenuePlace) => void;
  placeholder?: string;
}) {
  if (!MAPS_API_KEY) {
    return (
      <input
        type="text"
        value={value}
        onChange={(e) => onChangeText(e.target.value)}
        placeholder={placeholder}
        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs"
      />
    );
  }
  return (
    <VenueAutocompleteInner
      value={value}
      onChangeText={onChangeText}
      onSelectPlace={onSelectPlace}
      placeholder={placeholder}
    />
  );
}
