/**
 * 자체앱 할인 규칙 — 한 곳에서만 정한다 (손님 화면 표시 + 서버 금액 계산 + 토스포스 주문 할인 줄이 모두 이 파일을 쓴다).
 *
 * 지금 규칙
 *  - 세트할인: 「쫄면세트 (1인 강력추천)」「쫄우동 세트」 1개마다 −1,000원
 *    (포스 표시가 14,500 → 손님이 내는 값 13,500. 포스 키오스크도 같은 이름 「세트할인」 FIXED_AMOUNT 로 찍는다)
 *  - 송도 불쫄면 세트에도 세트할인 −1,000원 (사장님 2027-01-02 「할인 당연후해야지」 — 포스 세트할인 대상에 같은 날 추가. 그 전에는 없었다)
 *
 *  - 퍼센트 할인(PERCENT_RULES): 기간 안에만, 세트할인 뺀 1개 값에서 % 를 깎는다(원 단위 버림)
 *    · 첫눈 10%: 2026-11-19 하루 (사장님 11-19 「단톡방에서만 할인할테니. 우리 자체앱으로만 할인 걸자」, 맥15 #h7651)
 *
 *  - 2번째 주문 할인(SECOND_ORDER_*): 번호당 딱 한 번, 주문 전체에서 1,000원 (기간 안, 사장님 2026-11-26 「자체앱 2번째 주문 1,000원 할인 (손님당 1번)」, 2주)
 *    · 자격 판정·금액 분배는 secondOrder.ts (서버가 DB 로 다시 판정). 증정(gift.ts) 기준 금액은 이 할인 「전」 값으로 본다
 *
 *  - 선택지 무료(CHOICE_FREE_RULES): 기간 안에 그 상품에서 고른 선택지 1개 값을 깎는다
 *    · 전골 이벤트 칼국수 무료: 2026-12-05 하루, 시원·얼큰 만두전골에서 「칼국수 사리」 고르면 전골 1개당 사리 1개(2,000원) 무료
 *      (사장님 12-05 「오늘 하루 자체 앱으로 주문 시 전골 하나당 칼국수 하나 무료」, 맥15 #h9f24). 포스엔 전골 줄에 칼국수 사리 + 할인 줄로 찍힌다
 *
 * 앞으로 단골 이벤트 등을 더할 때: DISCOUNT_RULES·PERCENT_RULES 에 규칙을 추가한다. 할인·무료는 사장님 승인 뒤에만.
 * 클라이언트에서도 import 하므로 서버 전용 코드를 넣지 않는다.
 */

import { getClientPromo } from './promo';

export interface DiscountRule {
  id: string;
  /** 포스 주문서·화면에 찍히는 할인 이름 */
  title: string;
  /** 토스포스 카탈로그 상품 id (우선) */
  itemIds: string[];
  /** 상품 id 가 바뀌어도 잡히도록 카탈로그 이름도 같이 본다 */
  itemTitles: string[];
  /** 1개마다 깎는 금액(원) */
  amountPerUnit: number;
}

export const DISCOUNT_RULES: DiscountRule[] = [
  {
    id: 'set-1000',
    title: '세트할인',
    itemIds: ['10054200', '18744444', '18784689'],
    itemTitles: ['쫄면세트 (1인 강력추천)', '쫄우동 세트', '송도 불쫄면 세트 (1인)'],
    amountPerUnit: 1000,
  },
  // 새해 온가족 세트: 포스 값 45,500(따로 시킬 때 값) − 세트할인 6,600 = 38,900 (사장님 2027-01-02 「기존가에서 할인하는 방식으로 표헌하도록」「바꿔」).
  // 포스에도 같은 금액의 자동 할인 「세트할인」(새로 만든 것)이 이 상품에 걸려 있다
  {
    id: 'family-6600',
    title: '세트할인',
    itemIds: ['20354931'],
    itemTitles: ['새해 온가족 세트'],
    amountPerUnit: 6600,
  },
];

export interface ChoiceFreeRule {
  id: string;
  title: string;
  itemIds: string[];
  itemTitles: string[];
  /** 무료로 줄 선택지 이름 */
  choiceTitles: string[];
  /** 상품 1개당 무료 선택지 수 */
  freePerUnit: number;
  start: string;
  end: string;
  /** 하루 한정 수량(상품 개수). 서버가 오늘 결제된 몫을 세어 넘는 몫은 할인하지 않는다 (choiceFree.server.ts) */
  limitUnits?: number;
}

export const CHOICE_FREE_RULES: ChoiceFreeRule[] = [
  {
    id: 'jeongol-kalguksu-1205',
    title: '전골 이벤트 칼국수 무료',
    itemIds: ['9499024', '9499086'],
    itemTitles: ['시원 만두전골 (비조리)', '얼큰 만두전골 (비조리)'],
    choiceTitles: ['칼국수 사리'],
    freePerUnit: 1,
    start: '2026-12-05T00:00:00+09:00',
    end: '2026-12-06T00:00:00+09:00',
    limitUnits: 20, // 사장님 12-05 단톡방 공지 「20그릇 한정」
  },
];

/** 화면 쪽: 한정 수량이 다 나간 행사 (서버 /api/menu/event 로 받은 값). 서버에선 쓰지 않는다 — 서버는 priceCart 의 choiceFreeUsed 로 자른다 */
const clientSoldOut = new Set<string>();
export function markChoiceFreeSoldOut(ruleId: string, soldOut: boolean): void {
  if (soldOut) clientSoldOut.add(ruleId);
  else clientSoldOut.delete(ruleId);
}

type ChoiceLite = { title: string; price: number; qty: number };

export function activeChoiceFreeRules(item: { itemId: string; title: string }, now: Date = new Date()): ChoiceFreeRule[] {
  const t = now.getTime();
  return CHOICE_FREE_RULES.filter((r) => !(typeof window !== 'undefined' && clientSoldOut.has(r.id)) && t >= Date.parse(r.start) && t < Date.parse(r.end) && (r.itemIds.includes(item.itemId) || r.itemTitles.includes(item.title)));
}

/** 이 선택지가 지금 무료 대상인가 (화면 「1개 무료」 표시용) */
export function isFreeChoice(item: { itemId: string; title: string }, choiceTitle: string, now?: Date): boolean {
  return activeChoiceFreeRules(item, now).some((r) => r.choiceTitles.includes(choiceTitle));
}

/** 2번째 주문 할인 — 끄는 법: ENABLED=false 로 배포하거나 END 를 앞당긴다 (둘 다 화면 문구와 할인이 같이 사라진다) */
export const SECOND_ORDER_ENABLED = true;
export const SECOND_ORDER_RULE_ID = 'second-order-1000';
export const SECOND_ORDER_TITLE = '2번째 주문 할인';
export const SECOND_ORDER_AMOUNT = 1000;
export const SECOND_ORDER_START = '2026-11-26T00:00:00+09:00';
/** 끝(미포함) = 12/10 23:59:59 까지 */
export const SECOND_ORDER_END = '2026-12-11T00:00:00+09:00';
/** 화면 표시용 마지막 날 */
export const SECOND_ORDER_UNTIL_LABEL = '12/10까지';

export function secondOrderWindowOpen(now: Date = new Date()): boolean {
  if (!SECOND_ORDER_ENABLED) return false;
  const t = now.getTime();
  return t >= Date.parse(SECOND_ORDER_START) && t < Date.parse(SECOND_ORDER_END);
}

export interface PercentRule {
  id: string;
  title: string;
  percent: number;
  /** 시작(포함)·끝(미포함) — 한국 시각을 +09:00 로 적는다 */
  start: string;
  end: string;
  /** 있으면 이 코드로 들어온 주문만 (promo.ts — ?d=코드) */
  code?: string;
  /** 있으면 이 상품에만 (토스포스 카탈로그 id 또는 이름). 없으면 모든 상품 */
  itemIds?: string[];
  itemTitles?: string[];
}

export const PERCENT_RULES: PercentRule[] = [
  // 단골톡방 한정 김치만두 50%: 11/30(월) 20:40~21:00 마감, 교자 김치 단품만 (사장님 11-30 「20:40 부터 자체앱에서만 "단골톡방 한정 할인"이라면서 김치만두 단독 50% 할인 걸어」, 맥15 #h57be)
  { id: 'dangol-kimchi-50', title: '단골톡방 한정 할인', percent: 50, start: '2026-11-30T20:40:00+09:00', end: '2026-11-30T21:17:00+09:00', code: 'dangol', itemIds: ['8721301'], itemTitles: ['교자 김치'] }, // 사장님 20:5x 「21:10까지 열어둬」
  // 같은 행사 특새우만두 단품 20% (사장님 11-30 20:5x 「새우는 20% 할인해」)
  { id: 'dangol-shrimp-20', title: '단골톡방 한정 할인', percent: 20, start: '2026-11-30T20:50:00+09:00', end: '2026-11-30T21:17:00+09:00', code: 'dangol', itemIds: ['9405956'], itemTitles: ['[하루20판한정] 특새우만두'] },
  { id: 'first-snow-10', title: '첫눈 10%', percent: 10, start: '2026-11-19T00:00:00+09:00', end: '2026-11-20T00:00:00+09:00', code: 'dangol' }, // 단톡방 링크(?d=dangol)만 — 사장님 11-19
];

export function activePercentRules(now: Date = new Date(), code: string | null = null): PercentRule[] {
  const t = now.getTime();
  return PERCENT_RULES.filter((r) => t >= Date.parse(r.start) && t < Date.parse(r.end) && (!r.code || r.code === code));
}

export interface AppliedDiscount {
  ruleId: string;
  title: string;
  amountPerUnit: number;
}

/**
 * 상품 1개에 붙는 할인 목록.
 * unitList(1개 정가 = 기본가 + 선택지)를 주면 기간 중인 퍼센트 할인도 붙인다 — 세트할인 뺀 값 기준.
 */
export function discountsFor(item: { itemId: string; title: string; choices?: ChoiceLite[] }, unitList?: number, now?: Date, code?: string | null): AppliedDiscount[] {
  const fixed: AppliedDiscount[] = DISCOUNT_RULES.filter((r) => r.itemIds.includes(item.itemId) || r.itemTitles.includes(item.title)).map((r) => ({
    ruleId: r.id,
    title: r.title,
    amountPerUnit: r.amountPerUnit,
  }));
  // 선택지 무료 — 고른 선택지가 있을 때만 그 값만큼 (안 고르면 0)
  for (const r of activeChoiceFreeRules(item, now)) {
    let left = r.freePerUnit;
    let amt = 0;
    for (const c of item.choices ?? []) {
      if (left <= 0 || !r.choiceTitles.includes(c.title) || c.price <= 0) continue;
      const n = Math.min(left, c.qty);
      amt += c.price * n;
      left -= n;
    }
    if (amt > 0) fixed.push({ ruleId: r.id, title: r.title, amountPerUnit: amt });
  }
  if (unitList == null) return fixed;
  let rest = Math.max(0, unitList - fixed.reduce((s, d) => s + d.amountPerUnit, 0));
  const out = [...fixed];
  // code 를 안 주면 브라우저에 기억된 단톡방 코드(서버에선 없음 → 서버는 꼭 넘긴다)
  for (const r of activePercentRules(now, code === undefined ? getClientPromo() : code)) {
    if ((r.itemIds || r.itemTitles) && !(r.itemIds?.includes(item.itemId) || r.itemTitles?.includes(item.title))) continue;
    const amt = Math.floor((rest * r.percent) / 100);
    if (amt > 0) {
      out.push({ ruleId: r.id, title: r.title, amountPerUnit: amt });
      rest -= amt;
    }
  }
  return out;
}

/** 상품 1개당 할인 합계 (unitList 를 주면 퍼센트 할인 포함) */
export function unitDiscountFor(item: { itemId: string; title: string; choices?: ChoiceLite[] }, unitList?: number): number {
  return discountsFor(item, unitList).reduce((s, d) => s + d.amountPerUnit, 0);
}

/** 화면에 빨간 글씨로 보일 할인 이름들 */
export function discountTitles(item: { itemId: string; title: string; choices?: ChoiceLite[] }, unitList?: number): string[] {
  const t = discountsFor(item, unitList).map((d) => d.title);
  // 메뉴 카드·창 머리(선택지 모름)에는 진행 중인 선택지 무료 행사 이름도 보여 준다
  if (!item.choices) for (const r of activeChoiceFreeRules(item)) if (!t.includes(r.title)) t.push(r.title);
  return t;
}
