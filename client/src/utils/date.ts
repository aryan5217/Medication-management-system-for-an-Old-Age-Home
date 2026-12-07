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
