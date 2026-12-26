/**
 * 떡국 예약 특가 (사장님 2026-12-26 「주문 끝났을 때 팝업 띄우고 지금 이 링크로 바로 예약하면 2000원 할인 넣고 들어가보면 3팩 이상 주문시 적용가능한 특가로 기획」).
 *
 *  - 주문 완료 화면(/menu/done/[id])의 팝업 → /menu/tteokguk?a=<그 주문 id> 로 들어온 손님만
 *  - 떡국용 만두(고기·김치·반반) 합계 3팩 이상이면 주문 하나에 2,000원 (양지육수는 팩 수에 안 셈). 3팩마다가 아니라 주문당 한 번
 *  - 주문 id(출처 주문) 하나로 한 번만 쓴다. 출처 주문은 결제 끝남 · 결제 24시간 안 · 떡국 예약 자체가 아님 (서버가 주문 만들 때 DB 로 다시 판정)
 *  - 「이미 씀」 기록은 새 DB 칸 없이 lines(jsonb) 의 orderDiscount = { ruleId: TTEOKGUK_DEAL_RULE_ID, source: 출처 주문 id } 로 남긴다
 *  - 2번째 주문 할인과 겹치면 이 특가만 (줄 하나에 주문 전체 할인은 하나만 붙는다 — pricing.ts)
 * 순수 함수 + 브라우저 저장만. 클라이언트에서도 import 하므로 서버 전용 코드를 넣지 않는다 (DB 쪽은 tteokgukDeal.server.ts).
 * 끄는 법: TTEOKGUK_DEAL_ENABLED=false 로 배포 (화면 문구·할인이 같이 사라진다). 예약이 닫히면(reserve.ts closesAt) 팝업도 저절로 사라진다.
 */
import type { PricedLine } from './pricing';

export const TTEOKGUK_DEAL_ENABLED = true;
export const TTEOKGUK_DEAL_RULE_ID = 'tteokguk-after-order-2000';
/** 포스 주문서·화면에 찍히는 할인 이름 */
export const TTEOKGUK_DEAL_TITLE = '떡국 예약 특가';
export const TTEOKGUK_DEAL_AMOUNT = 2000;
export const TTEOKGUK_DEAL_MIN_PACKS = 3;
/** 출처 주문 결제 뒤 이 시간 안에만 */
export const TTEOKGUK_DEAL_WINDOW_MS = 24 * 3600_000;

/** 팩 수에 세는 상품 — 떡국용 만두 고기·김치·반반 (양지육수 10015916 은 세지 않는다). id 가 바뀌어도 잡히게 포스 이름도 본다 */
export const TTEOKGUK_PACK_ITEMS: { id: string; title: string }[] = [
  { id: '9860830', title: '떡국용 만두 (고기)' },
  { id: '9860840', title: '떡국용 만두 (김치)' },
  { id: '9860852', title: '떡국용 만두 (반반)' },
];

const isPack = (l: { itemId: string; title: string }) => TTEOKGUK_PACK_ITEMS.some((p) => p.id === l.itemId || p.title === l.title);

/** 떡국용 만두 팩 수 합계 (증정 줄 제외) */
export function tteokgukPacks(lines: { itemId: string; title: string; qty: number; gift?: boolean }[]): number {
  return lines.reduce((s, l) => s + (!l.gift && isPack(l) ? Math.max(0, Number(l.qty) || 0) : 0), 0);
}

/** 이 주문에서 깎을 금액. 3팩 미만이면 0. 결제가 0원이 되지 않게 최소 1원은 남긴다 (실제 메뉴에선 일어나지 않음) */
export function tteokgukDealAmount(packs: number, total: number): number {
  if (!TTEOKGUK_DEAL_ENABLED || packs < TTEOKGUK_DEAL_MIN_PACKS) return 0;
  return Math.max(0, Math.min(TTEOKGUK_DEAL_AMOUNT, total - 1));
}

/** 결제가 끝난 상태들 (reserve.server.ts·secondOrder.ts 와 같다) */
export const DEAL_PAID_STATES = ['PAID', 'POS_SENDING', 'POS_OK', 'POS_FAILED'];

export interface DealSourceLite {
  status: string;
  test: boolean;
  paidAt: string | null;
  pickup: string;
}

/**
 * 출처 주문이 특가 자격을 주는가. used = 이 출처로 이미 특가를 쓴 (결제 끝난) 다른 주문이 있는가.
 * test = 지금 주문이 시험 주문인가 (시험은 시험 주문끼리만).
 */
export function dealSourceOk(src: DealSourceLite | null, used: boolean, test: boolean, now = Date.now()): boolean {
  if (!TTEOKGUK_DEAL_ENABLED || !src || used) return false;
  if (src.test !== test) return false;
  if (!DEAL_PAID_STATES.includes(src.status)) return false;
  const paid = Date.parse(src.paidAt ?? '');
  if (!Number.isFinite(paid) || paid > now || now - paid > TTEOKGUK_DEAL_WINDOW_MS) return false;
  if (/^RT/.test(src.pickup ?? '')) return false; // 떡국 예약 자체는 출처가 될 수 없다
  return true;
}

/** 이 주문 줄에 특가가 붙어 있으면 그 출처 주문 id */
export function dealSourceOf(o: { lines: Pick<PricedLine, 'orderDiscount'>[] }): string | null {
  for (const l of o.lines ?? []) if (l.orderDiscount?.ruleId === TTEOKGUK_DEAL_RULE_ID && l.orderDiscount.source) return l.orderDiscount.source;
  return null;
}

/**
 * 특가를 줄에 붙인다 — 떡국용 만두 줄 중 가장 비싼 줄부터(없으면 다른 줄), 주문 전체 할인이 이미 붙은 줄·증정 줄은 건너뛴다.
 * 포스에 「떡국 예약 특가」 줄 할인(FIXED_AMOUNT)으로 들어가 합계가 결제 금액과 맞는다. 붙인 금액을 돌려준다.
 */
export function applyTteokgukDeal(lines: PricedLine[], source: string): number {
  let rest = tteokgukDealAmount(tteokgukPacks(lines), lines.reduce((s, l) => s + l.lineTotal, 0));
  const target = rest;
  const order = lines
    .map((_, i) => i)
    .filter((i) => !lines[i].gift && !lines[i].orderDiscount)
    .sort((a, b) => Number(isPack(lines[b])) - Number(isPack(lines[a])) || lines[b].lineTotal - lines[a].lineTotal);
  for (const i of order) {
    if (rest <= 0) break;
    const l = lines[i];
    const amt = Math.min(rest, l.lineTotal);
    if (amt <= 0) continue;
    l.orderDiscount = { ruleId: TTEOKGUK_DEAL_RULE_ID, title: TTEOKGUK_DEAL_TITLE, amount: amt, source };
    l.lineDiscount += amt;
    l.lineTotal -= amt;
    rest -= amt;
  }
  return target - rest;
}

/* ───────── 브라우저: 팝업 링크로 들어온 출처 주문 id 를 이 탭에 기억 ───────── */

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
