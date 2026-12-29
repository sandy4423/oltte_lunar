/**
 * 떡국용 만두 3만원 이상 10% (사장님 2026-12-29 「3만원 이상 구매시 각 10% 할인」, 세트 구성 추가, 12/31 까지).
 *
 *  - 대상: 떡국용 만두(고기·김치·반반) + 양지육수. 이 상품들 합계(정가)가 30,000원 이상이면 이 상품들만 10%
 *    예약(/menu/tteokguk)과 평소 포장 주문(/menu) 둘 다. 세트 버튼도 낱개를 담아 줄 뿐이라 할인이 두 번 붙지 않는다
 *  - 먼저 예약한 손님의 추가 구매 (사장님 12-29 「기존분들이 추가구매 원하시는 경우에도 적용해드릴수있어?」):
 *    문자로 드린 링크 /menu/tteokguk?a=<먼저 한 예약 id> 로 들어오면 먼저 산 금액을 합쳐 3만원을 본다.
 *    먼저 산 몫의 10%(credit)는 이번 결제에서 같이 뺀다. 먼저 산 예약 하나에 한 번만 — lines(jsonb) 의 orderDiscount.source 로 남긴다
 *    · 먼저 산 예약이 이미 3만원 이상이거나(차액은 선불권·환불로 따로 드림) 이미 할인받은 예약이면 credit 0, 합계 조건에만 쓴다
 *  - 전에 있던 「주문 뒤 3팩 이상 예약 2,000원」(12-26)은 이 규칙으로 바뀌었다 (두 번 깎이지 않게)
 *  - 2번째 주문 할인과 겹치면 이 할인만 (줄 하나에 주문 전체 할인은 하나만 붙는다 — pricing.ts)
 * 순수 함수 + 브라우저 저장만. 클라이언트에서도 import 하므로 서버 전용 코드를 넣지 않는다 (DB 쪽은 tteokgukDeal.server.ts).
 * 끄는 법: TTEOKGUK_DEAL_ENABLED=false 로 배포하거나 END 를 앞당긴다 (화면 문구·할인이 같이 사라진다).
 */
import type { PricedLine } from './pricing';

export const TTEOKGUK_DEAL_ENABLED = true;
export const TTEOKGUK_DEAL_RULE_ID = 'tteokguk-30000-10';
/** 포스 주문서·화면에 찍히는 할인 이름 */
export const TTEOKGUK_DEAL_TITLE = '떡국 10% 할인';
export const TTEOKGUK_DEAL_PERCENT = 10;
export const TTEOKGUK_DEAL_MIN_TOTAL = 30000;
/** 끝(미포함) = 12/31 23:59:59 까지 */
export const TTEOKGUK_DEAL_END = '2027-01-01T00:00:00+09:00';

/** 합계에 세는 상품. id 가 바뀌어도 잡히게 포스 이름도 본다 */
export const TTEOKGUK_DEAL_ITEMS: { id: string; title: string }[] = [
  { id: '9860830', title: '떡국용 만두 (고기)' },
  { id: '9860840', title: '떡국용 만두 (김치)' },
  { id: '9860852', title: '떡국용 만두 (반반)' },
  { id: '10015916', title: '양지육수 (1200ml)' },
];

/** 예약 화면의 세트 버튼 — 누르면 낱개가 담긴다. 둘 다 정가 30,000 → 27,000 */
export const TTEOKGUK_SETS: { key: string; name: string; sub: string; items: { id: string; qty: number }[] }[] = [
  { key: 'pack3', name: '만두 3팩 세트', sub: '고기 1 · 김치 1 · 반반 1', items: [{ id: '9860830', qty: 1 }, { id: '9860840', qty: 1 }, { id: '9860852', qty: 1 }] },
  { key: 'table', name: '떡국 한 상 세트', sub: '고기 1 · 김치 1 · 양지육수 2', items: [{ id: '9860830', qty: 1 }, { id: '9860840', qty: 1 }, { id: '10015916', qty: 2 }] },
];

export const dealWindowOpen = (now = Date.now()) => TTEOKGUK_DEAL_ENABLED && now < Date.parse(TTEOKGUK_DEAL_END);

const isDealItem = (l: { itemId: string; title: string }) => TTEOKGUK_DEAL_ITEMS.some((p) => p.id === l.itemId || p.title === l.title);

/** 먼저 한 예약: base = 대상 상품 금액, credit = 이번 결제에서 같이 빼 줄 먼저 산 몫의 할인 */
export interface DealPrior {
  id: string;
  base: number;
  credit: number;
}

/** 대상 상품 금액 합계 (증정 줄 제외) */
export function dealBase(lines: { itemId: string; title: string; gift?: boolean; amount: number }[]): number {
  return lines.reduce((s, l) => s + (!l.gift && isDealItem(l) ? Math.max(0, l.amount) : 0), 0);
}

/** 이 주문에서 깎을 금액. 합계가 모자라면 0. 결제가 0원이 되지 않게 최소 1원은 남긴다 */
export function tteokgukDealAmount(base: number, prior: DealPrior | null = null, now = Date.now()): number {
  if (!dealWindowOpen(now) || base <= 0 || base + (prior?.base ?? 0) < TTEOKGUK_DEAL_MIN_TOTAL) return 0;
  return Math.max(0, Math.min(Math.floor((base * TTEOKGUK_DEAL_PERCENT) / 100) + (prior?.credit ?? 0), base - 1));
}

/** 할인까지 모자란 금액 (0 이면 할인됨) */
export const dealShort = (base: number, prior: DealPrior | null = null) => Math.max(0, TTEOKGUK_DEAL_MIN_TOTAL - base - (prior?.base ?? 0));

/** 결제가 끝난 상태들 (reserve.server.ts·secondOrder.ts 와 같다) */
export const DEAL_PAID_STATES = ['PAID', 'POS_SENDING', 'POS_OK', 'POS_FAILED'];

export interface DealSourceLite {
  id: string;
  status: string;
  test: boolean;
  pickup: string;
  discountAmount: number;
  lines: Pick<PricedLine, 'itemId' | 'title' | 'gift' | 'lineTotal' | 'orderDiscount'>[];
}

/**
 * 먼저 한 예약이 합산 자격을 주는가. used = 이 예약의 몫(credit)을 이미 받은 (결제 끝난) 다른 주문이 있는가.
 * test = 지금 주문이 시험 주문인가 (시험은 시험 주문끼리만).
 */
export function dealPriorOf(src: DealSourceLite | null, used: boolean, test: boolean, now = Date.now()): DealPrior | null {
  if (!dealWindowOpen(now) || !src || src.test !== test) return null;
  if (!DEAL_PAID_STATES.includes(src.status) || !/^RT/.test(src.pickup ?? '')) return null; // 결제 끝난 떡국용 예약만
  const base = dealBase(src.lines.map((l) => ({ ...l, amount: l.lineTotal + (l.orderDiscount?.amount ?? 0) })));
  if (base <= 0) return null;
  const credit = used || src.discountAmount > 0 || base >= TTEOKGUK_DEAL_MIN_TOTAL ? 0 : Math.floor((base * TTEOKGUK_DEAL_PERCENT) / 100);
  return { id: src.id, base, credit };
}

/** 이 주문이 먼저 한 예약의 몫(credit)을 받았으면 그 예약 id */
export function dealSourceOf(o: { lines: Pick<PricedLine, 'orderDiscount'>[] }): string | null {
  for (const l of o.lines ?? []) if (l.orderDiscount?.ruleId === TTEOKGUK_DEAL_RULE_ID && l.orderDiscount.source) return l.orderDiscount.source;
  return null;
}

/**
 * 할인을 대상 줄에 붙인다 — 줄마다 10%, 먼저 산 몫(credit)과 끝수는 비싼 줄부터.
 * 포스에 줄 할인(FIXED_AMOUNT)으로 들어가 합계가 결제 금액과 맞는다. 붙인 금액을 돌려준다.
 */
export function applyTteokgukDeal(lines: PricedLine[], prior: DealPrior | null = null, now = Date.now()): number {
  const target = lines.filter((l) => !l.gift && !l.orderDiscount && isDealItem(l) && l.lineTotal > 0);
  const total = tteokgukDealAmount(dealBase(target.map((l) => ({ ...l, amount: l.lineTotal }))), prior, now);
  if (total <= 0) return 0;
  const amt = target.map((l) => Math.min(l.lineTotal, Math.floor((l.lineTotal * TTEOKGUK_DEAL_PERCENT) / 100)));
  let rest = total - amt.reduce((s, n) => s + n, 0);
  const order = target.map((_, i) => i).sort((a, b) => target[b].lineTotal - target[a].lineTotal);
  for (const i of order) {
    if (rest === 0) break;
    const d = rest > 0 ? Math.min(rest, target[i].lineTotal - amt[i]) : -Math.min(-rest, amt[i]);
    amt[i] += d;
    rest -= d;
  }
  target.forEach((l, i) => {
    if (amt[i] <= 0) return;
    l.orderDiscount = { ruleId: TTEOKGUK_DEAL_RULE_ID, title: TTEOKGUK_DEAL_TITLE, amount: amt[i], ...(prior && prior.credit > 0 ? { source: prior.id } : {}) };
    l.lineDiscount += amt[i];
    l.lineTotal -= amt[i];
  });
  return total - rest;
}

/* ───────── 브라우저: 문자 링크로 들어온 먼저 한 예약 id 를 이 탭에 기억 ───────── */

/** 주문 id 모양 (orderStore.server.ts ID_RE 와 같다) */
export const DEAL_SOURCE_RE = /^JC\d{6}[A-Z2-9]{10}$/;
const KEY = 'jache-tteokguk-after';

export function getDealSource(): string | null {
  try {
    const v = window.sessionStorage.getItem(KEY);
    return v && DEAL_SOURCE_RE.test(v) ? v : null;
  } catch {
    return null;
  }
}

/** 주소에 ?a=<주문 id> 가 있으면 기억한다 (주소는 그대로 둔다) */
export function saveDealSourceFromUrl(): void {
  try {
    const a = new URL(window.location.href).searchParams.get('a');
    if (a && DEAL_SOURCE_RE.test(a)) window.sessionStorage.setItem(KEY, a);
  } catch {
    /* 저장소 막힘 */
  }
}

/** 완료 화면 팝업: 주문마다 한 번만 (닫거나 누르면 기억) */
const seenKey = (orderId: string) => `jache-tteokguk-pop-${orderId}`;
export function popupSeen(orderId: string): boolean {
  try {
    return window.localStorage.getItem(seenKey(orderId)) === '1';
  } catch {
    return false;
  }
}
export function markPopupSeen(orderId: string): void {
  try {
    window.localStorage.setItem(seenKey(orderId), '1');
  } catch {
    /* 저장소 막힘 */
  }
}
