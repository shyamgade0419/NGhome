const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** 2026-11-10 → 10 Nov. */
export function shortDay(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split('-').map(Number);
  return m >= 1 && m <= 12 ? `${d} ${MONTHS[m - 1]}` : iso;
}

/** An instant → 5 Dec 2026, in the viewer's time zone. */
export function longDay(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** The page title while printing, which browsers offer as the PDF's name: `Monthly-Report_November-2026_06-Dec-2026_1432`. */
export function reportFileTitle(title: string, now: Date = new Date()): string {
  const month = title.trim().replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'Month';
  return `Monthly-Report_${month}_${pad(now.getDate())}-${MONTHS[now.getMonth()]}-${now.getFullYear()}_${pad(now.getHours())}${pad(now.getMinutes())}`;
}

export const PDF_FOOTER = 'NG Home - https://www.novagade.in';
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The whole calendar month: "For the period 1 November 2026 to 30 November 2026". */
export function periodLine(year: number, month: number): string {
  const name = LONG_MONTHS[month - 1];
  if (!name) return '';
  return `For the period 1 ${name} ${year} to ${new Date(year, month, 0).getDate()} ${name} ${year}`;
}

/** "Street, City, State – 500084", leaving out whatever Settings does not have. */
export function addressLine(s: { address?: string | null; city?: string | null; state?: string | null; pincode?: string | null }): string {
  const place = [s.address, s.city, s.state].map((v) => v?.trim().replace(/,+$/, '')).filter(Boolean).join(', ');
  const pin = s.pincode?.trim();
  return pin ? (place ? `${place} – ${pin}` : pin) : place;
}

/** The Maintenance Sheet's name when printed, like the one the app gives it. */
export function sheetFileTitle(title: string, now: Date = new Date()): string {
  return reportFileTitle(title, now).replace(/^Monthly-Report_/, 'Maintenance-Sheet_');
}
