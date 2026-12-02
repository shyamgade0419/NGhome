import { NextRequest, NextResponse } from 'next/server';

const API_URL = process.env.API_URL ?? 'http://localhost:3000';

/** Public — the details behind a flat's personal registration link. */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token');
  if (!token) return NextResponse.json({ message: 'token is required' }, { status: 400 });

  const res = await fetch(`${API_URL}/api/v1/invites/${encodeURIComponent(token)}`, { method: 'GET', cache: 'no-store' });
  const data = await res.json();
  return NextResponse.json(data, { status: res.status });
}
