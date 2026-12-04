import { NextRequest, NextResponse } from 'next/server';

const API_URL = process.env.API_URL ?? 'http://localhost:3000';

/** Passed on from the API's receipt page: it must not be cached, indexed or leak its address. */
const KEEP = ['content-type', 'cache-control', 'x-robots-tag', 'referrer-policy', 'content-security-policy'];

const plain = (message: string, status: number) =>
  new NextResponse(message, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

/**
 * Public — the short receipt link sent on WhatsApp. The API makes the page; it is served from here so the link a resident
 * sees is the web app's own address.
 */
export async function GET(_req: NextRequest, { params }: { params: { code: string } }) {
  if (!/^[0-9A-Za-z]{10}$/.test(params.code)) return plain('This receipt link is not valid.', 404);

  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/v1/public/receipts/${params.code}`, { cache: 'no-store' });
  } catch {
    return plain('The receipt cannot be opened right now. Please try again in a minute.', 502);
  }
  // Anything but the receipt page or its "not found" page (a rate limit, a server fault) is not for showing as it is.
  if (res.status !== 200 && res.status !== 404) {
    return plain('The receipt cannot be opened right now. Please try again in a minute.', 502);
  }

  const headers = new Headers();
  for (const name of KEEP) {
    const value = res.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new NextResponse(await res.text(), { status: res.status, headers });
}
