/**
 * The name a downloaded Maintenance Sheet is saved and shared under: the billing month, then the day and time it
 * was made, e.g. `Maintenance-Sheet_November-2026_06-Dec-2026_1432.pdf`. Without it the PDF keeps the random
 * name expo-print gives it, which is what people saw in their Downloads.
 */
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number): string => String(n).padStart(2, '0');

export function maintenanceSheetFileName(periodLabel: string, now: Date = new Date()): string {
  const month = periodLabel
    .trim()
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'Maintenance';
  const day = `${pad(now.getDate())}-${SHORT_MONTHS[now.getMonth()]}-${now.getFullYear()}`;
  return `Maintenance-Sheet_${month}_${day}_${pad(now.getHours())}${pad(now.getMinutes())}.pdf`;
}
