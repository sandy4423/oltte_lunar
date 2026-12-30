/** 만두 수령 화면 — 자체앱 예약 목록(GET)과 수령 완료·되돌리기(POST { id, picked }). 직원 로그인 필요 */
import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminAuth } from '@/lib/adminAuth.server';
import { isOrderId } from '@/lib/jache/orderStore.server';
import { DAANGN_ID_RE, listReservations, NAVER_ID_RE, setReservationPicked, STORE_ID_RE } from '@/lib/jache/reservePickup.server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const noStore = { headers: { 'Cache-Control': 'no-store' } };

export async function GET(req: NextRequest) {
  const denied = await verifyAdminAuth(req);
  if (denied) return denied;
  try {
    return NextResponse.json({ rows: await listReservations() }, noStore);
  } catch (e) {
    console.error('[admin/reservations]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: '예약을 불러오지 못했어요' }, { status: 500, ...noStore });
  }
}

export async function POST(req: NextRequest) {
  const denied = await verifyAdminAuth(req);
  if (denied) return denied;
  const body = await req.json().catch(() => null);
  if (!(isOrderId(body?.id) || (typeof body?.id === 'string' && (NAVER_ID_RE.test(body.id) || DAANGN_ID_RE.test(body.id) || STORE_ID_RE.test(body.id)))) || typeof body?.picked !== 'boolean') return NextResponse.json({ error: '잘못된 요청이에요' }, { status: 400 });
  try {
    const r = await setReservationPicked(body.id, body.picked);
    return r.ok ? NextResponse.json(r, noStore) : NextResponse.json({ error: r.error }, { status: 409 });
  } catch (e) {
    console.error('[admin/reservations]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: '저장하지 못했어요. 다시 눌러 주세요' }, { status: 500 });
  }
}
