/**
 * Returns local calendar date formatted as YYYY-MM-DD (matching server formatLocalDate).
 * Avoids UTC date shifts from Date.prototype.toISOString().
 */
export function getLocalDateString(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns local datetime formatted as YYYY-MM-DDTHH:mm for datetime-local inputs.
 */
export function getLocalDateTimeInput(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${getLocalDateString(date)}T${hh}:${min}`;
}

const LOCAL_DT_REGEX = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Validates a datetime-local input value (YYYY-MM-DDTHH:mm[:ss]) as browser-local
 * time and converts it into a UTC ISO 8601 timestamp via Date.prototype.toISOString().
 */
export function localDateTimeInputToIso(value: string): string | null {
  const trimmed = value.trim();
  const match = LOCAL_DT_REGEX.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return null;
  }

  // Normalize to YYYY-MM-DDTHH:mm:ss without timezone offset so Date() parses as browser-local time
  const normalizedLocal = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${String(second).padStart(2, '0')}`;
  const parsed = new Date(normalizedLocal);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day ||
    parsed.getHours() !== hour ||
    parsed.getMinutes() !== minute
  ) {
    return null;
  }

  return parsed.toISOString();
}

const TZ_AWARE_REGEX = /(Z|[+-]\d{2}:?\d{2})$/i;

/**
 * Formats stored administered_at timestamps cleanly in YYYY-MM-DD HH:mm local time.
 * Converts timezone-aware UTC/offset ISO timestamps to the viewer's local clock while
 * keeping legacy timezone-naive strings readable without shifting them.
 */
export function formatAdministeredAt(value?: string | null): string {
  if (!value) return '—';
  const trimmed = value.trim();
  if (!trimmed) return '—';
  if (TZ_AWARE_REGEX.test(trimmed)) {
    const dt = new Date(trimmed);
    if (!Number.isNaN(dt.getTime())) {
      const hh = String(dt.getHours()).padStart(2, '0');
      const min = String(dt.getMinutes()).padStart(2, '0');
      return `${getLocalDateString(dt)} ${hh}:${min}`;
    }
  }
  return trimmed.replace('T', ' ').slice(0, 16);
}
