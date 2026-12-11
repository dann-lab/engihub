import React, { useMemo } from 'react';
import { MapPin } from 'lucide-react';
import { SiwesPlacement } from '../../types';

interface NigeriaPlacementMapProps {
  placements: SiwesPlacement[];
  selectedState: string;
  onSelectState: (state: string) => void;
  onSelectPlacement: (placement: SiwesPlacement) => void;
  userCoords: { lat: number; lng: number } | null;
}

// Project Nigerian geographic bounds (lng 2.6..14.7, lat 4.1..14.0) onto SVG 600x480
function project(lat: number, lng: number): { x: number; y: number } {
  const minLng = 2.6;
  const maxLng = 14.7;
  const minLat = 4.1;
  const maxLat = 14.0;
  const x = 40 + ((lng - minLng) / (maxLng - minLng)) * 520;
  const y = 440 - ((lat - minLat) / (maxLat - minLat)) * 400;
  return { x, y };
}

const REFERENCE_HUBS = [
  { label: 'Lagos', lat: 6.5244, lng: 3.3792 },
  { label: 'Abuja', lat: 9.0765, lng: 7.3986 },
  { label: 'Port Harcourt', lat: 4.8156, lng: 7.0498 },
  { label: 'Kano', lat: 12.0022, lng: 8.592 },
  { label: 'Enugu', lat: 6.4584, lng: 7.5464 },
  { label: 'Kaduna', lat: 10.5105, lng: 7.4165 },
  { label: 'Ibadan', lat: 7.3775, lng: 3.947 },
  { label: 'Warri', lat: 5.5167, lng: 5.75 },
];

export const NigeriaPlacementMap: React.FC<NigeriaPlacementMapProps> = ({
  placements,
  selectedState,
  onSelectState,
  onSelectPlacement,
  userCoords,
}) => {
  const clusters = useMemo(() => {
    const byState = new Map<string, { state: string; items: SiwesPlacement[]; lat: number; lng: number }>();
    for (const p of placements) {
      const existing = byState.get(p.state);
      if (existing) {
        existing.items.push(p);
      } else {
        byState.set(p.state, { state: p.state, items: [p], lat: p.lat, lng: p.lng });
      }
    }
    return Array.from(byState.values());
  }, [placements]);

  const userPoint = userCoords ? project(userCoords.lat, userCoords.lng) : null;

  return (
    <div className="rounded-2xl border border-ink-900/15 dark:border-paper-100/15 bg-white dark:bg-ink-900 p-4 sm:p-5 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-display font-bold text-ink-900 dark:text-paper-50">
            Nigeria SIWES Engineering Hubs Map
          </h3>
          <p className="text-xs text-ink-500 dark:text-paper-400">
            Tap any orange state hub to filter placements in that region.
          </p>
        </div>
        {selectedState !== 'ALL' && (
          <button
            type="button"
            onClick={() => onSelectState('ALL')}
            className="text-xs font-semibold text-signal-600 dark:text-signal-400 hover:underline"
          >
            Show all states ({placements.length})
          </button>
        )}
      </div>

      <div className="relative rounded-xl border border-ink-900/10 dark:border-paper-100/10 bg-paper-50 dark:bg-ink-950 overflow-hidden">
        <svg viewBox="0 0 600 480" className="w-full h-auto max-h-[420px]" role="img" aria-label="Interactive map of SIWES placements across Nigeria">
          {/* Technical Blueprint Grid */}
          <defs>
            <pattern id="ngGrid" width="30" height="30" patternUnits="userSpaceOnUse">
              <path
                d="M 30 0 L 0 0 0 30"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.07"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width="600" height="480" fill="url(#ngGrid)" className="text-ink-900 dark:text-paper-100" />

          {/* Simplified Geographic Outline of Nigeria */}
          <path
            d="M 62 346 L 56 290 L 72 220 L 92 145 L 155 78 L 245 72 L 328 96 L 440 76 L 526 98 L 542 152 L 502 225 L 444 275 L 385 335 L 320 404 L 254 426 L 195 408 L 145 365 L 88 354 Z"
            fill="currentColor"
            fillOpacity="0.06"
            stroke="currentColor"
            strokeOpacity="0.28"
            strokeWidth="2"
            className="text-ink-900 dark:text-paper-100"
          />

          {/* Niger & Benue River Confluence Motif */}
          <path
            d="M 110 175 Q 205 225 268 278 Q 262 345 245 415"
            fill="none"
            stroke="#3B82F6"
            strokeOpacity="0.25"
            strokeWidth="2"
            strokeDasharray="4 4"
          />
          <path
            d="M 485 215 Q 375 260 268 278"
            fill="none"
            stroke="#3B82F6"
            strokeOpacity="0.25"
            strokeWidth="2"
            strokeDasharray="4 4"
          />

          {/* Reference City Labels */}
          {REFERENCE_HUBS.map((city) => {
            const pt = project(city.lat, city.lng);
            return (
              <g key={city.label}>
                <circle cx={pt.x} cy={pt.y} r="2.5" fill="currentColor" fillOpacity="0.3" className="text-ink-500 dark:text-paper-400" />
                <text
                  x={pt.x + 6}
                  y={pt.y + 3}
                  fontSize="9"
                  fontFamily="monospace"
                  fill="currentColor"
                  fillOpacity="0.45"
                  className="text-ink-600 dark:text-paper-400 select-none"
                >
                  {city.label}
                </text>
              </g>
            );
          })}

          {/* User Current Geolocation Dot */}
          {userPoint && (
            <g>
              <circle cx={userPoint.x} cy={userPoint.y} r="12" fill="#10B981" fillOpacity="0.2" />
              <circle cx={userPoint.x} cy={userPoint.y} r="5" fill="#10B981" stroke="#fff" strokeWidth="1.5" />
            </g>
          )}

          {/* Clustered Placement State Markers */}
          {clusters.map((cluster) => {
            const pt = project(cluster.lat, cluster.lng);
            const isSelected = selectedState === cluster.state;
            const radius = Math.min(20, 11 + cluster.items.length * 1.5);
            return (
              <g
                key={cluster.state}
                className="cursor-pointer group"
                onClick={() => {
                  if (cluster.items.length === 1) {
                    onSelectPlacement(cluster.items[0]);
                  } else {
                    onSelectState(isSelected ? 'ALL' : cluster.state);
                  }
                }}
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={radius + 5}
                  fill="#E85D04"
                  fillOpacity={isSelected ? 0.28 : 0.14}
                />
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={radius}
                  fill={isSelected ? '#0F172A' : '#E85D04'}
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
                <text
                  x={pt.x}
                  y={pt.y + 4}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="bold"
                  fontFamily="monospace"
                  fill="#FFFFFF"
                >
                  {cluster.items.length}
                </text>
                <text
                  x={pt.x}
                  y={pt.y - radius - 6}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="bold"
                  fill="currentColor"
                  className="text-ink-900 dark:text-paper-100 select-none"
                >
                  {cluster.state}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Quick clickable state pills below map */}
      <div className="mt-3 flex flex-wrap gap-2">
        {clusters.map((c) => (
          <button
            key={c.state}
            type="button"
            onClick={() => onSelectState(selectedState === c.state ? 'ALL' : c.state)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
              selectedState === c.state
                ? 'border-signal-500 bg-signal-500 text-white'
                : 'border-ink-900/15 dark:border-paper-100/15 text-ink-700 dark:text-paper-200 hover:border-signal-500'
            }`}
          >
            <MapPin className="w-3 h-3" />
            <span>{c.state}</span>
            <span className="font-mono opacity-80">({c.items.length})</span>
          </button>
        ))}
      </div>
    </div>
  );
};
