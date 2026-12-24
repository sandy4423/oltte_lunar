/** 예약 화면용 — GET /api/menu/reserve?e=jeongol|tteokguk → { items(포스 품절과 상관없이), left: {days, items} } */
import { NextRequest, NextResponse } from 'next/server';
import { fetchReserveItems } from '@/lib/tossplace';
import { reserveLeft } from '@/lib/jache/reserve.server';
import { RESERVE_EVENTS, type ReserveKey } from '@/lib/jache/reserve';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const ev = RESERVE_EVENTS[(req.nextUrl.searchParams.get('e') ?? '') as ReserveKey];
  if (!ev) return NextResponse.json({ error: '없는 예약이에요' }, { status: 404 });
  try {
    const [items, left] = await Promise.all([fetchReserveItems(ev), reserveLeft(ev)]);
    return NextResponse.json({ items, left }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    console.error('[api/menu/reserve]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: '메뉴를 불러오지 못했어요' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
