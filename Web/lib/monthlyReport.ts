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
