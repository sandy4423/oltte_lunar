/**
 * 떡국 예약 특가 자격 — GET /api/menu/reserve/deal?a=<출처 주문 id> → { ok }
 * 화면 표시용일 뿐, 실제 금액은 주문 만들 때 서버가 다시 판정한다(/api/menu/order). 실패·모름이면 ok:false (화면은 특가를 안 그림).
 */
import { NextRequest, NextResponse } from 'next/server';
import { isTestMode } from '@/lib/jache/config.server';
import { RESERVE_EVENTS, reserveDays } from '@/lib/jache/reserve';
import { validDealSource } from '@/lib/jache/tteokgukDeal.server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const open = reserveDays(RESERVE_EVENTS.tteokguk).length > 0;
  const ok = open && !!(await validDealSource(req.nextUrl.searchParams.get('a'), isTestMode()));
  return NextResponse.json({ ok }, { headers: { 'Cache-Control': 'no-store' } });
}
