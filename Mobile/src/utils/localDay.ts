/**
 * The calendar day on the phone, as YYYY-MM-DD. Use this for a picked date or for "today":
 * toISOString() converts to UTC first, which in India is the day before for local midnight and until 05:30.
 */
export function localDay(d: Date = new Date()): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}
