/**
 * The calendar day and month in the browser, for "today" and "this month" in a date or month input.
 * toISOString() converts to UTC first, which in India is the day before (or, on the 1st, last month) until 05:30.
 */

/** YYYY-MM */
export function localMonth(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** YYYY-MM-DD */
export function localDay(d: Date = new Date()): string {
  return `${localMonth(d)}-${String(d.getDate()).padStart(2, '0')}`;
}
