/**
 * 떡국 예약 특가 — DB 조회 쪽 (서버 전용). 규칙·금액은 tteokgukDeal.ts.
 *  - 「이미 씀」 = 결제 끝난(PAID·POS_SENDING·POS_OK·POS_FAILED) 떡국 예약 주문 중 lines 의 orderDiscount.source 가 같은 것.
 *    결제 전(PENDING) 주문은 세지 않는다 — 결제창을 닫고 다시 해도 특가가 남아 있게. 대신 결제 승인 직전에 다시 본다(dealStillOpen)
 *  - 조회가 실패하면 특가 없음(주문은 막지 않는다)
 */
import { orderStore, type JacheOrder } from './orderStore.server';
import { RESERVE_EVENTS } from './reserve';
import { DEAL_SOURCE_RE, dealSourceOf, dealSourceOk } from './tteokgukDeal';

const CODE = RESERVE_EVENTS.tteokguk.code;

/** 이 출처로 이미 특가를 쓴 결제 끝난 주문이 있는가 (exceptId 는 빼고 센다) */
async function usedBy(source: string, test: boolean, exceptId?: string): Promise<boolean> {
  const list = await orderStore().listPaidReserve(CODE, test);
  return list.some((o) => o.id !== exceptId && dealSourceOf(o) === source);
}

/** 출처 주문 id 가 지금 특가 자격을 주면 그 id, 아니면 null */
export async function validDealSource(source: unknown, test: boolean, now = Date.now()): Promise<string | null> {
  if (typeof source !== 'string' || !DEAL_SOURCE_RE.test(source)) return null;
  try {
    const src = await orderStore().get(source);
    if (!src) return null;
    if (!dealSourceOk(src, false, test, now)) return null; // 먼저 값싼 판정
    return dealSourceOk(src, await usedBy(source, test), test, now) ? source : null;
  } catch (e) {
    console.error('[jache] 떡국 예약 특가 자격 조회 실패', e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * 결제 승인 직전 재확인: 이 주문에 특가가 들어 있다면, 같은 출처로 다른 주문이 먼저 결제됐으면 false (돈이 나가기 전에 막는다).
 * 두 주문이 정확히 동시에 승인되면 둘 다 통과할 수 있다(잠금 없음, 2번째 주문 할인과 같은 방식) — 손실은 2,000원.
 */
export async function dealStillOpen(order: JacheOrder): Promise<boolean> {
  const source = dealSourceOf(order);
  if (!source) return true;
  try {
    return !(await usedBy(source, order.test, order.id));
  } catch (e) {
    console.error('[jache] 떡국 예약 특가 재확인 실패', e instanceof Error ? e.message : e);
    return true; // 조회가 안 돼도 결제는 막지 않는다 (secondOrderStillOpen 과 같다)
  }
}
