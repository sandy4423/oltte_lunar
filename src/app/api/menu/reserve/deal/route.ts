/**
 * 먼저 한 떡국용 예약 합산 — GET /api/menu/reserve/deal?a=<먼저 한 예약 id> → { ok, base, credit }
 * 화면 표시용일 뿐, 실제 금액은 주문 만들 때 서버가 다시 판정한다(/api/menu/order). 실패·모름이면 ok:false (화면은 합산을 안 그림).
 */
import { NextRequest, NextResponse } from 'next/server';
import { isTestMode } from '@/lib/jache/config.server';
import { RESERVE_EVENTS, reserveDays } from '@/lib/jache/reserve';
import { validDealPrior } from '@/lib/jache/tteokgukDeal.server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const open = reserveDays(RESERVE_EVENTS.tteokguk).length > 0;
  const prior = open ? await validDealPrior(req.nextUrl.searchParams.get('a'), isTestMode()) : null;
  return NextResponse.json({ ok: !!prior, base: prior?.base ?? 0, credit: prior?.credit ?? 0 }, { headers: { 'Cache-Control': 'no-store' } });
}
