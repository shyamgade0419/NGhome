/**
 * The letterhead and footer every society PDF shares. The header comes from Society Settings (name, address, contact
 * number); the footer is NG Home's own.
 */
export interface LetterheadSociety {
  name?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  phone?: string | null;
}

export const PDF_FOOTER = 'NG Home - https://www.novagade.in';
const NAVY = '#14213D';
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** "Street, City, State – 500084", leaving out whatever Settings does not have. */
export function addressLine(s: LetterheadSociety): string {
  const place = [s.address, s.city, s.state].map((v) => v?.trim().replace(/,+$/, '')).filter(Boolean).join(', ');
  const pin = s.pincode?.trim();
  return pin ? (place ? `${place} – ${pin}` : pin) : place;
}

/** The whole calendar month: "For the period 1 November 2026 to 30 November 2026". */
export function periodLine(year: number, month: number): string {
  const name = LONG_MONTHS[month - 1];
  if (!name) return '';
  const last = new Date(year, month, 0).getDate();
  return `For the period 1 ${name} ${year} to ${last} ${name} ${year}`;
}

export function letterheadDocument(args: {
  society: LetterheadSociety;
  title: string;
  period: string;
  landscape?: boolean;
  css?: string;
  body: string;
}): string {
  const { society, title, period, landscape, css = '', body } = args;
  const address = addressLine(society);
  const phone = society.phone?.trim();
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 12mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #1a1a1a; margin: 0; font-size: 11px; }
  .letter { text-align: center; border-bottom: 3px double ${NAVY}; padding-bottom: 8px; }
  .letter h1 { margin: 0; font-size: 18pt; color: ${NAVY}; text-transform: uppercase; }
  .letter div { margin-top: 2px; }
  .doc-title { text-align: center; margin: 12px 0; }
  .doc-title b { font-size: 14px; text-transform: uppercase; }
  .doc-title span { display: block; color: #555; margin-top: 2px; }
  table.page { width: 100%; border-collapse: collapse; }
  table.page > tbody > tr > td, table.page > tfoot > tr > td { padding: 0; border: 0; background: none; }
  .foot-space { height: 34px; }
  .pdf-foot { position: fixed; bottom: 0; left: 0; right: 0; text-align: center; font-size: 10px; color: #555;
              border-top: 1px solid ${NAVY}; padding-top: 5px; background: #fff; }
  tr { page-break-inside: avoid; }
  ${css}
</style></head><body>
<table class="page"><tbody><tr><td>
  <div class="letter"><h1>${escapeHtml(society.name?.trim() || 'Society')}</h1>
  ${address ? `<div>${escapeHtml(address)}</div>` : ''}${phone ? `<div>Association contact: ${escapeHtml(phone)}</div>` : ''}</div>
  <div class="doc-title"><b>${escapeHtml(title)}</b>${period ? `<span>${escapeHtml(period)}</span>` : ''}</div>
  ${body}
</td></tr></tbody><tfoot><tr><td><div class="foot-space"></div></td></tr></tfoot></table>
<div class="pdf-foot">${PDF_FOOTER}</div>
</body></html>`;
}
