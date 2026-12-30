/**
 * 만두 수령 화면 「매장 결제로 변경」 — 직원 로그인 필요.
 *  GET  ?id=         확인창을 열 때: 바꿀 수 있는지 + 앱 결제가 그대로 있는지 (읽기만)
 *  POST { id, action: 'change' | 'undo' }   change = 앱은 바로 전액 환불 · 네이버는 요청 기록(맥미니가 처리), undo = 네이버 요청 1분 안 되돌리기
 * 토스페이먼츠 열쇠 접근 정책이 대한민국만 받아서 미국(Vercel 기본 iad1)에서는 취소가 403 으로 거절된다(2026-12-26 실측)
 *  → 프로젝트 전체를 서울(icn1)에서 돌린다: vercel.json "regions". (주소 하나만 옮기는 preferredRegion 은 이 요금제에서 안 먹었다 — 12/30 배포 뒤에도 iad1)
 */
import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminAuth } from '@/lib/adminAuth.server';
import { isOrderId } from '@/lib/jache/orderStore.server';
import { previewPayChange, requestPayChange, undoPayChange } from '@/lib/jache/payChange.server';
import { NAVER_ID_RE } from '@/lib/jache/reservePickup.server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 30;
const noStore = { headers: { 'Cache-Control': 'no-store' } };
const validId = (id: unknown): id is string => isOrderId(id) || (typeof id === 'string' && NAVER_ID_RE.test(id));

export async function GET(req: NextRequest) {
  const denied = await verifyAdminAuth(req);
  if (denied) return denied;
  const id = req.nextUrl.searchParams.get('id');
  if (!validId(id)) return NextResponse.json({ error: '잘못된 요청이에요' }, { status: 400, ...noStore });
  try {
    const r = await previewPayChange(id);
    return r.ok ? NextResponse.json(r, noStore) : NextResponse.json({ error: r.error }, { status: 409, ...noStore });
  } catch (e) {
    console.error('[admin/paychange]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: '확인하지 못했어요. 다시 눌러 주세요' }, { status: 500, ...noStore });
  }
}

export async function POST(req: NextRequest) {
  const denied = await verifyAdminAuth(req);
  if (denied) return denied;
  const body = await req.json().catch(() => null);
  if (!validId(body?.id) || (body?.action !== 'change' && body?.action !== 'undo')) return NextResponse.json({ error: '잘못된 요청이에요' }, { status: 400, ...noStore });
  try {
    const r = body.action === 'undo' ? await undoPayChange(body.id) : await requestPayChange(body.id);
    return r.ok ? NextResponse.json(r, noStore) : NextResponse.json({ error: r.error }, { status: 409, ...noStore });
  } catch (e) {
    console.error('[admin/paychange]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: '저장하지 못했어요. 화면을 새로 고쳐 상태를 확인해 주세요' }, { status: 500, ...noStore });
  }
}
