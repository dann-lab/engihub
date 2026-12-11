const BLOCKED_TERMS = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'scamlink',
  'fraudster',
];

const actionTimestamps = new Map<string, number[]>();

export function containsProfanity(text: string): boolean {
  const lower = text.toLowerCase();
  return BLOCKED_TERMS.some((word) => {
    const re = new RegExp(`\\b${word}\\b`, 'i');
    return re.test(lower);
  });
}

export function checkClientRateLimit(actionKey: string, maxActions: number, windowMs: number): {
  allowed: boolean;
  retryInSeconds: number;
} {
  const now = Date.now();
  const history = (actionTimestamps.get(actionKey) || []).filter((ts) => now - ts < windowMs);
  if (history.length >= maxActions) {
    const oldest = history[0];
    return {
      allowed: false,
      retryInSeconds: Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000)),
    };
  }
  history.push(now);
  actionTimestamps.set(actionKey, history);
  return { allowed: true, retryInSeconds: 0 };
}

export function extractHashtags(text: string): string[] {
  const matches = text.match(/#([a-zA-Z0-9_]{2,30})/g) || [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase()))).slice(0, 10);
}

export function extractMentions(text: string): string[] {
  const matches = text.match(/@([a-zA-Z0-9_]{3,30})/g) || [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase()))).slice(0, 10);
}

export function extractFirstLink(text: string): { url: string; domain: string; title: string } | undefined {
  const match = text.match(/https?:\/\/[^\s]+/i);
  if (!match) return undefined;
  try {
    const parsed = new URL(match[0]);
    const pathSlug = parsed.pathname.replace(/^\/|\/$/g, '').split('/').slice(-1)[0];
    const readableTitle = pathSlug
      ? decodeURIComponent(pathSlug).replace(/[-_]+/g, ' ').slice(0, 70)
      : parsed.hostname;
    return {
      url: parsed.toString(),
      domain: parsed.hostname.replace(/^www\./, ''),
      title: readableTitle || parsed.hostname,
    };
  } catch {
    return undefined;
  }
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 100);
}

export function formatRelativeTime(isoDate: string): string {
  const time = new Date(isoDate).getTime();
  if (Number.isNaN(time)) return '';
  const diffSec = Math.floor((Date.now() - time) / 1000);
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d`;
  return new Date(isoDate).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatFullDate(isoDate?: string): string {
  if (!isoDate) return 'TBA';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('en-NG', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}
