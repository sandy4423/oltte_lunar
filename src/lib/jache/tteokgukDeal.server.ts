/**
 * 떡국 10% 할인 — 먼저 한 예약 합산의 DB 조회 쪽 (서버 전용). 규칙·금액은 tteokgukDeal.ts.
 *  - 「이미 씀」 = 결제 끝난(PAID·POS_SENDING·POS_OK·POS_FAILED) 떡국 예약 주문 중 lines 의 orderDiscount.source 가 같은 것.
 *    결제 전(PENDING) 주문은 세지 않는다 — 결제창을 닫고 다시 해도 남아 있게. 대신 결제 승인 직전에 다시 본다(dealStillOpen)
 *  - 조회가 실패하면 합산 없음(주문은 막지 않는다. 이번 주문만으로 3만원이 넘으면 10% 는 그대로)
 */
import { orderStore, type JacheOrder } from './orderStore.server';
import { RESERVE_EVENTS } from './reserve';
import { DEAL_SOURCE_RE, dealPriorOf, dealSourceOf, type DealPrior } from './tteokgukDeal';

const CODE = RESERVE_EVENTS.tteokguk.code;

/** 이 예약의 몫을 이미 받은 결제 끝난 주문이 있는가 (exceptId 는 빼고 센다) */
async function usedBy(source: string, test: boolean, exceptId?: string): Promise<boolean> {
  const list = await orderStore().listPaidReserve(CODE, test);
  return list.some((o) => o.id !== exceptId && dealSourceOf(o) === source);
}

/** 먼저 한 예약 id → 합산할 금액. 자격이 없으면 null */
export async function validDealPrior(source: unknown, test: boolean, now = Date.now()): Promise<DealPrior | null> {
  if (typeof source !== 'string' || !DEAL_SOURCE_RE.test(source)) return null;
  try {
    const src = await orderStore().get(source);
    if (!dealPriorOf(src, false, test, now)) return null; // 먼저 값싼 판정
    return dealPriorOf(src, await usedBy(source, test), test, now);
  } catch (e) {
    console.error('[jache] 떡국 할인 합산 조회 실패', e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * 결제 승인 직전 재확인: 이 주문에 먼저 산 몫이 들어 있다면, 같은 예약으로 다른 주문이 먼저 결제됐으면 false (돈이 나가기 전에 막는다).
 * 두 주문이 정확히 동시에 승인되면 둘 다 통과할 수 있다(잠금 없음, 2번째 주문 할인과 같은 방식) — 손실은 3,000원 미만.
 */
export async function dealStillOpen(order: JacheOrder): Promise<boolean> {
  const source = dealSourceOf(order);
  if (!source) return true;
  try {
    return !(await usedBy(source, order.test, order.id));
  } catch (e) {
    console.error('[jache] 떡국 할인 재확인 실패', e instanceof Error ? e.message : e);
    return true; // 조회가 안 돼도 결제는 막지 않는다 (secondOrderStillOpen 과 같다)
  }
}
