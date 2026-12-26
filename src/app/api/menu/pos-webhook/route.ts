/**
 * 토스포스 웹훅 받기 — POST /api/menu/pos-webhook
 * 직원이 포스 현황에서 자체앱 주문의 「호출」(order.call.created.v1)을 누르면 조리완료 알림톡,
 * 「완료」(order.order.completed.v1)를 누르면 픽업완료 알림톡. 문자는 보내지 않는다(사장님 11-26).
 *  - 서명: HMAC-SHA256(TOSSPLACE_WEBHOOK_SECRET, `${x-toss-timestamp}.${rawBody}`) hex, 헤더 x-toss-signature = "v1=<hex>" (docs.tossplace.com/reference/open-api/webhook.html)
 *  - 한 주문·한 템플릿에 한 번만: jache_alimtalk_log 가 막는다(웹훅은 at-least-once)
 *  - 포스에서 「취소」(order.order.cancelled.v1) → 자동 전액 환불 + 취소 알림톡 (사장님 11-26 결정 D1)
 *  - 우리 주문이 아니거나(키오스크·포스 주문) 시험 주문이면 아무것도 안 하고 200
 *  - 모든 채널의 주문 생성·취소, 상품 변경(catalog.*) → 맥미니 포스 재고 연동에 즉시 신호(Supabase 실시간 방송, 비공개 채널 pos-orders, 종류·채널만).
 *    사장님 2026-12-02 「30초마다 호출 … 비효율적. 웹훅으로 받았을 때 처리」 → 맥미니는 이 신호가 올 때만 포스를 본다
 */
import { NextRequest, NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { orderStore, type JacheOrder, posKeyOf, posResendMark } from '@/lib/jache/orderStore.server';
import { notifyOrder, type AlimtalkKey } from '@/lib/alimtalk';
import { refundOrder, slackSafe } from '@/lib/jache/refund.server';
import { findPosOrderByKey } from '@/lib/tossplace';
import { parseReserve } from '@/lib/jache/reserve';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 30;

/** 포스에서 주문 취소 (docs.tossplace.com/reference/open-api/order/order-events.html). 개발자센터 웹훅 구독에 이 이벤트가 있어야 온다 */
const CANCEL_EVENT = 'order.order.cancelled.v1';

const ok = () => NextResponse.json({ ok: true });

/** 맥미니 재고 연동이 듣는 신호(store-automation tosspos/delivery-stock/realtime.mjs). 실패해도 웹훅 처리는 그대로 */
const STOCK_SIGNAL = new Set(['order.order.created.v1', 'order.order.cancelled.v1']);
async function signalMacMini(type: string, source: string, ids: { orderKey?: string; orderId?: string } = {}) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    const r = await fetch(url.replace(/\/+$/, '') + '/realtime/v1/api/broadcast', {
      method: 'POST',
      headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ topic: 'pos-orders', event: 'order', payload: { type, source, ...ids }, private: true }] }),
      signal: AbortSignal.timeout(3000),
    });
    if (!r.ok) console.error('[pos-webhook] 맥미니 신호 실패', r.status);
  } catch (e) {
    console.error('[pos-webhook] 맥미니 신호 실패', e instanceof Error ? e.message : e);
  }
}

function verify(raw: string, ts: string | null, sig: string | null): boolean {
  const secret = process.env.TOSSPLACE_WEBHOOK_SECRET;
  if (!secret || !ts || !sig) return false;
  if (!/^\d+$/.test(ts) || Math.abs(Date.now() - Number(ts)) > 10 * 60 * 1000) return false;
  const want = Buffer.from('v1=' + createHmac('sha256', secret).update(`${ts}.${raw}`, 'utf8').digest('hex'));
  const got = Buffer.from(sig.trim());
  return want.length === got.length && timingSafeEqual(want, got);
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verify(raw, req.headers.get('x-toss-timestamp'), req.headers.get('x-toss-signature'))) {
    console.error('[pos-webhook] 서명 불일치');
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  let ev: any;
  try {
    ev = JSON.parse(raw);
  } catch {
    return ok();
  }
  const merchant = process.env.TOSSPLACE_MERCHANT_ID;
  if (merchant && String(ev?.merchantId) !== String(merchant)) return ok();
  // 진단: 어떤 이벤트가 오는지(번호·금액 없이 종류·주문 키 앞부분만)
  console.log('[pos-webhook]', ev?.type, String(ev?.data?.orderKey ?? ev?.data?.order?.orderKey ?? '').slice(0, 8), String(ev?.data?.source ?? ev?.data?.order?.source ?? ''));
  const type = String(ev?.type);
  // 상품 알림(catalog.*): 직원이 포스에서 품절·판매를 바꾸면 맥미니 품절 감시가 바로 돈다(개발자센터 웹훅에 카탈로그 추가 12/2)
  if (STOCK_SIGNAL.has(type) || type.startsWith('catalog.')) await signalMacMini(type, String(ev?.data?.source ?? ev?.data?.order?.source ?? ''));
  // 네이버 포장주문(주문키 NV…)의 「호출」: 맥미니 네이버 다리가 받아 네이버 「포장완료」(손님 픽업 알림)를 보낸다.
  // 우리 포스는 결제된 주문을 넣자마자 「완료」로 바꿔서 완료 알림으로는 「준비 끝」을 알 수 없다(2026-12-26 실측 27/27).
  // 주문 번호만 보낸다(손님 정보 없음). 주문키가 안 실려 오면 포스 주문번호로 다리가 찾는다. 자체앱 주문(JC…)은 안 보낸다.
  if (type === 'order.call.created.v1') {
    const callKey = String(ev?.data?.orderKey ?? ev?.data?.order?.orderKey ?? '');
    const callId = String(ev?.data?.orderId ?? ev?.data?.order?.id ?? '');
    if (/^NV\d+$/.test(callKey) || (!callKey && callId)) {
      await signalMacMini(type, String(ev?.data?.source ?? ev?.data?.order?.source ?? ''), { orderKey: callKey, orderId: callId });
    }
  }
  const KEY: Record<string, AlimtalkKey> = { 'order.call.created.v1': 'ready', 'order.order.completed.v1': 'picked_up' };
  const key = KEY[type];
  if (!key && type !== CANCEL_EVENT) return ok();

  const orderId = String(ev?.data?.orderId ?? '');
  const orderKey = String(ev?.data?.orderKey ?? '');
  if (!orderId && !orderKey) return ok();

  let o;
  try {
    o = await orderStore().findByPos(orderId, orderKey); // 시험 주문은 찾지 않는다
  } catch (e) {
    console.error('[pos-webhook] DB 오류', e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false }, { status: 500 }); // 토스가 다시 보내게
  }
  if (!o) return ok(); // 우리 주문 아님·시험 주문
  if (o.status === 'CANCELLED' || o.status === 'PENDING') return ok();

  if (type === CANCEL_EVENT) {
    // 포스 주문서만 취소하고 나중에 다시 보낼 주문(재전송키 표시): 옛 주문서의 취소 알림이 뒤늦게 또 와도 환불하지 않는다.
    // 2026-12-26: 떡국용 예약 2건의 포스 주문서를 취소했더니 여기서 자동 환불을 시도했다(토스가 거절해 돈은 안 나감)
    if (posResendMark(o) && orderKey !== posKeyOf(o)) {
      console.log('[pos-webhook] 다시 보낼 예약의 옛 주문서 취소 — 환불 안 함', o.id);
      return ok();
    }
    await handlePosCancel(o);
    return ok(); // 환불 실패도 200 — 슬랙·보류 표시로 사람이 처리(토스가 같은 이벤트를 계속 다시 보내지 않게)
  }

  // 전골 예약: 직원이 주문서만 붙이고 포스 화면을 정리하려고 「완료」를 미리 누를 수 있다 →
  // 받는 시간 1시간 전까지는 「조리완료·픽업완료」 알림톡을 보내지 않는다 (받기도 전에 「받아 가셨어요」가 가지 않게)
  const rsv = parseReserve(o.pickup);
  if (rsv && Date.now() < rsv.at - 60 * 60_000) {
    console.log('[pos-webhook] 예약 주문 — 받는 시간 전이라 알림톡 안 보냄', key, o.id);
    return ok();
  }

  const r = await notifyOrder(key as AlimtalkKey, o); // 절대 던지지 않음. 실패해도 200 (기록 표에 failed 로 남음)
  console.log('[pos-webhook]', key, o.id, r.ok ? 'sent' : r.skipped ?? r.error);
  return ok();
}

/**
 * D1: 포스에서 자체앱 주문 취소 → 자동 전액 환불 + 취소 알림톡 (refundOrder 가 둘 다 함).
 * 서명된 이벤트지만 한 번 더 포스를 조회해 「정말 취소 상태」인지 본다. 조회가 안 되면 이벤트를 믿고 진행
 * (조회 권한 문제로 매번 500 을 주면 토스가 웹훅 전체를 끊을 수 있어서).
 */
async function handlePosCancel(o: JacheOrder) {
  const look = await findPosOrderByKey(posKeyOf(o));
  if ('found' in look && look.found && look.orderState !== 'CANCELLED') {
    console.error('[pos-webhook] 취소 이벤트인데 포스 주문은', look.orderState, o.id);
    await slackSafe(`⚠️ 포스 「주문 취소」 알림이 왔는데 포스 주문은 ${look.orderState} 상태라 환불하지 않았어요\n주문 ${o.orderNumber} (${o.id}) — 포스에서 확인해 주세요`);
    return;
  }
  if ('error' in look) console.error('[pos-webhook] 취소 확인 조회 실패 — 이벤트대로 진행', o.id, look.error);
  const r = await refundOrder(o.id, '가게 사정', 'pos_cancel');
  console.log('[pos-webhook] cancel', o.id, r.ok ? (r.already ? 'already' : 'refunded') : r.skipped ?? r.error);
}
