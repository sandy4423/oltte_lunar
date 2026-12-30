/**
 * 수령 화면 「매장 결제로 변경」 — 화면·서버가 같이 쓰는 순수 규칙 (서버 전용 코드를 넣지 않는다).
 * 사장님 2026-12-30 「만두 수령 완료 화면에 결제 변경 기능 넣어서 지난번에 케익 결제 변경했던 거랑 똑같이 직원들이 헷갈리지 않도록」
 *  + 「관련한 모든 채널들에 연동을 해서 … 진짜 실제 취소까지」.
 * 손님이 먼저 낸 결제(앱 = 토스페이먼츠, 네이버 예약 = 네이버페이)를 취소하고 매장 포스(이음카드 등)로 다시 받는다 — 예약 할인은 미리 결제한 손님 몫이라 금액은 그대로.
 * 기록은 새 칸 없이 webhook_events 한 줄: source jache_paychange, 열쇠 jache:paychange:<수령 화면 id>.
 *  - 앱: 누르면 서버가 바로 토스 전액 취소(되돌릴 수 없어 확인 단계로 대신) → done / failed
 *  - 네이버: requested → 맥미니(store-automation naver-order/reserve-paychange.mjs)가 75초 뒤 업체 취소·전액 환불 → processing → done / failed. 1분 안 되돌리기(undone)
 *  - 당근 공동구매는 현장 결제라 바꿀 결제가 없다(「받을 돈」으로 보임)
 */
export const PAYCHANGE_SOURCE = 'jache_paychange';
export const payChangeKey = (id: string) => `jache:paychange:${id}`;
/**
 * 네이버 예약의 「매장 결제로 변경」 버튼 스위치. 맥미니 일꾼(store-automation naver-order/reserve-paychange.mjs)이 켜져 있을 때만 true 로 둔다 —
 * 일꾼 없이 버튼만 있으면 요청이 「처리 중」으로 남는다. 2026-12-30: 일꾼은 만들었지만 만두 업체의 실제 취소 창으로 확인하지 못해 꺼 둠.
 */
export const NAVER_PAYCHANGE_ON = false;
/** 네이버 요청을 되돌릴 수 있는 시간(맥미니는 75초 지난 것만 집는다) */
export const PAYCHANGE_UNDO_MS = 60_000;
/** 처리 중이 이만큼 넘게 이어지면 화면에 「확인 필요」로 보인다 */
export const PAYCHANGE_STUCK_MS = 15 * 60_000;

export type PayChangeState = 'requested' | 'processing' | 'done' | 'failed' | 'undone';
export type PayChangeChannel = 'app' | 'naver';
export interface PayChangePayload {
  channel: PayChangeChannel;
  state: PayChangeState;
  id: string;
  amount: number;
  requestedAt: string;
  doneAt?: string;
  error?: string;
  bookingId?: string;
}

/** 수령 화면 한 줄에 붙는 결제 변경 표시 */
export interface PayChangeView {
  state: 'requested' | 'processing' | 'done' | 'failed';
  text: string;
  tone: 'wait' | 'ok' | 'bad';
  /** 이 시각(ms)까지 되돌릴 수 있다 (네이버 requested 만) */
  undoUntil?: number;
}

const PAID_NAME: Record<PayChangeChannel, string> = { app: '앱 결제', naver: '네이버 결제' };

/**
 * 기록 한 줄 → 화면 표시. 없거나 되돌린 기록이면 null.
 * orderCancelled: 앱 주문이 이미 취소(환불) 상태 — 기록이 processing·failed 에 멈춰 있어도(나중에 손으로 환불한 경우 포함) 돈은 돌아간 것이라 done 으로 보인다.
 */
export function payChangeView(p: Partial<PayChangePayload> | null | undefined, now: number, orderCancelled = false): PayChangeView | null {
  if (!p || typeof p !== 'object' || (p.channel !== 'app' && p.channel !== 'naver')) return null;
  const paid = PAID_NAME[p.channel];
  const at = Date.parse(String(p.requestedAt ?? ''));
  if (p.state === 'undone') return null;
  if (p.state === 'done' || (orderCancelled && p.channel === 'app')) return { state: 'done', text: `매장 결제로 변경됨 · ${paid} 환불 완료`, tone: 'ok' };
  if (p.state === 'failed') return { state: 'failed', text: `매장 결제로 변경됨 · ${paid} 환불 실패 — 사장님께 알림 감`, tone: 'bad' };
  if (p.state === 'requested' || p.state === 'processing') {
    if (Number.isFinite(at) && now - at > PAYCHANGE_STUCK_MS) return { state: 'failed', text: `매장 결제로 변경됨 · ${paid} 환불 확인 필요 — 사장님께 알려 주세요`, tone: 'bad' };
    const undoUntil = p.state === 'requested' && p.channel === 'naver' && Number.isFinite(at) && now < at + PAYCHANGE_UNDO_MS ? at + PAYCHANGE_UNDO_MS : undefined;
    return { state: p.state, text: `매장 결제로 변경됨 · ${paid} 환불 처리 중`, tone: 'wait', undoUntil };
  }
  return null;
}

/** 「매장 결제로 변경」 버튼을 보일 예약인가. 안 되면 이유(화면에는 안 보이고 서버가 막을 때 쓴다) */
export function payChangeBlock(r: { source?: string; date: string; total: number; pickedAt: string | null; due?: number; hasChange: boolean }, today: string): string | null {
  if (r.source !== 'app' && r.source !== 'naver') return '매장에서 결제하는 주문이에요';
  if (r.source === 'naver' && !NAVER_PAYCHANGE_ON) return '네이버 예약은 사장님께 말씀해 주세요';
  if (r.hasChange) return '이미 매장 결제로 바꾼 예약이에요';
  if (r.pickedAt) return '수령이 끝난 예약이에요';
  if (!(r.total > 0)) return '결제 금액이 없는 예약이에요';
  if (r.date !== today) return '받는 날에 바꿀 수 있어요';
  return null;
}
