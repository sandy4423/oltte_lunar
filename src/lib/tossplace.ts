/**
 * 토스포스 오픈API (서버 전용 — 클라이언트 컴포넌트에서 import 금지).
 * 키는 환경변수에서만 읽고 어떤 응답에도 싣지 않는다.
 *   TOSSPLACE_OPENAPI_ACCESS_KEY / TOSSPLACE_OPENAPI_SECRET / TOSSPLACE_MERCHANT_ID
 */
import type { MenuCategory, MenuChoice, MenuItem, MenuOptionGroup } from '@/lib/jache/types';
import type { PricedLine } from '@/lib/jache/pricing';
import { splitVat } from '@/lib/jache/pricing';
import { applyJacheLayout, jacheOnlyState } from '@/lib/jache/layout';
import { findGiftItem, type GiftItem } from '@/lib/jache/gift';
import { reserveItemOf, type ReserveEvent } from '@/lib/jache/reserve';

const BASE = 'https://open-api.tossplace.com/api-public/openapi/v1';

/* ───────── 카탈로그 원본 형태 (쓰는 필드만) ───────── */

interface RawChoice {
  id: string;
  title: string;
  state: string;
  enabled: boolean;
  priceValue: number;
  quantityEnabled: boolean;
  maxQuantity: number;
}
interface RawOption {
  id: string;
  title: string;
  enabled: boolean;
  required: boolean;
  minChoices: number;
  maxChoices: number;
  choices: RawChoice[];
}
interface RawItem {
  id: string;
  title: string;
  state: string;
  enabled: boolean;
  order: number;
  description: string | null;
  imageUrl: string | null;
  labels: string[] | null;
  price: { title?: string; priceType?: string; priceUnit?: number; priceValue: number } | null;
  diningOptions: string[] | null;
  category: { id: string; title: string; enabled: boolean; order: number };
  options: RawOption[] | null;
}

function credentials() {
  const accessKey = process.env.TOSSPLACE_OPENAPI_ACCESS_KEY;
  const secret = process.env.TOSSPLACE_OPENAPI_SECRET;
  const merchantId = process.env.TOSSPLACE_MERCHANT_ID;
  if (!accessKey || !secret || !merchantId) throw new Error('토스포스 환경변수가 없습니다');
  return { accessKey, secret, merchantId };
}

export async function tossplaceFetch<T>(path: string, init?: RequestInit & { next?: { revalidate: number } }): Promise<T> {
  const { accessKey, secret, merchantId } = credentials();
  const res = await fetch(`${BASE}/merchants/${merchantId}${path}`, {
    ...init,
    headers: {
      'x-access-key': accessKey,
      'x-secret-key': secret,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`토스포스 응답 ${res.status}`);
  const body = (await res.json()) as { resultType?: string; success?: T };
  if (body.resultType && body.resultType !== 'SUCCESS') throw new Error('토스포스 결과 실패');
  return body.success as T;
}

/* ───────── 메뉴 정리 ───────── */

// 임산부 할인 분류(포스 분류 id 1315458)는 주문앱에 안 보인다. 2027-01-02 포스 분류 이름을 「임산부 할인」으로 바꾸다 이름이 달라져 2분쯤 보인 일이 있어 두 이름 모두 뺀다
const EXCLUDE_CATEGORIES = new Set(['Pregnancy', '임산부 할인']);
const EXCLUDE_TITLES = new Set(['교자 2+1 행사', '쫄면 1+1', '공기밥']); // 공기밥: 사장님 11-19 「공기밥도 숨겨」
const MAX_QTY_CAP = 9;

function excluded(it: RawItem): boolean {
  if (!it.enabled || it.category?.enabled === false) return true;
  if (EXCLUDE_CATEGORIES.has(it.category.title)) return true;
  if (it.title.startsWith('리뷰 ') || EXCLUDE_TITLES.has(it.title)) return true;
  if (it.diningOptions && !it.diningOptions.includes('TOGO')) return true;
  return false;
}

/**
 * 단품이 품절이면 세트 속 같은 선택지도 품절 (2026-12-12 사장님 「자체앱도 재고 연동 실시간 다 돼 있는 거 맞지?」 점검).
 * 포스는 재고 0 이면 단품만 품절로 바꾸고 세트 옵션(쫄우동 세트의 「교자 고기」, 온가족 세트의 「왕 찐빵」 등)은 그대로 둔다.
 * 이름이 같으면 같은 상품으로 본다 — 앞의 [하루20판한정]·[매운만두] 같은 머리말은 떼고 비교. 음료는 이름이 달라 따로 잇는다.
 */
// 「제로식혜 1개 (무료)」(온가족 세트 필수 서비스)는 잇지 않는다 — 식혜가 떨어지면 세트 전체가 막히므로
const CHOICE_ALIAS: Record<string, string> = { '제로식혜': '제로식혜 뚱캔' };
// 뒤의 (…) 도 뗀다 — 온가족 세트 「쫄우동 (따로 포장)」「쫄우동 (한 그릇 포장, …)」 = 단품 「쫄우동」 (2026-12-13)
const bareTitle = (s: string) => s.replace(/^\s*\[[^\]]*\]\s*/, '').replace(/\s+\([^)]*\)\s*$/, '').trim();
export function soldOutTitles(raw: RawItem[]): Set<string> {
  return new Set(raw.filter((r) => r.state !== 'ON_SALE').map((r) => bareTitle(r.title)));
}

function toChoice(c: RawChoice, sold: Set<string>): MenuChoice {
  const t = bareTitle(c.title);
  return {
    id: c.id,
    title: c.title,
    price: c.priceValue ?? 0,
    soldOut: c.state !== 'ON_SALE' || sold.has(t) || sold.has(CHOICE_ALIAS[t] ?? ''),
    qtyEnabled: !!c.quantityEnabled && c.maxQuantity > 1,
    maxQty: Math.min(c.maxQuantity || 1, MAX_QTY_CAP),
  };
}

function toGroup(o: RawOption, sold: Set<string>): MenuOptionGroup {
  const choices = (o.choices ?? []).filter((c) => c.enabled).map((c) => toChoice(c, sold));
  const max = Math.max(1, Math.min(o.maxChoices || 1, choices.length || 1));
  return { id: o.id, title: o.title, required: !!o.required, min: o.required ? Math.max(1, o.minChoices) : 0, max, choices };
}

/** 카탈로그 → 손님용 메뉴. 순서는 카탈로그 그대로(카테고리 order → 상품 order). */
export function sanitizeCatalog(raw: RawItem[], hidden: Set<string> = new Set()): MenuCategory[] {
  const cats = new Map<string, { order: number; cat: MenuCategory }>();
  const sold = soldOutTitles(raw);
  // 자체앱 전용 상품(layout.ts JACHE_ONLY)은 포스 「고객용 채널 노출」이 꺼져 있어도(키오스크·토스오더 숨김) 기간 안이면 보이고, 기간 밖이면 숨긴다
  const shown = (r: RawItem) => {
    const only = jacheOnlyState(r.title);
    if (only === 'closed') return false;
    if (only === 'open') return !hidden.has(r.category?.id);
    return !hidden.has(r.id) && !hidden.has(r.category?.id);
  };
  for (const it of raw.filter((r) => !excluded(r) && shown(r)).sort((a, b) => a.order - b.order)) {
    const price = it.price?.priceValue ?? 0;
    const item: MenuItem = {
      id: it.id,
      title: it.title,
      description: (it.description ?? '').trim(),
      price,
      imageUrl: it.imageUrl,
      soldOut: it.state !== 'ON_SALE',
      labels: it.labels ?? [],
      optionGroups: (it.options ?? []).filter((o) => o.enabled).map((o) => toGroup(o, sold)).filter((g) => g.choices.length > 0),
    };
    const slot = cats.get(it.category.id) ?? { order: it.category.order, cat: { id: it.category.id, title: it.category.title, items: [] } };
    slot.cat.items.push(item);
    cats.set(it.category.id, slot);
  }
  return Array.from(cats.values())
    .sort((a, b) => a.order - b.order)
    .map((c) => c.cat)
    // 전부 품절이거나, 판매 중인 건 사진 없는 곁들이뿐인 카테고리(예: 냉쫄면 여름시즌의 「빨간 소스」)는 숨긴다
    .filter((c) => c.items.some((i) => !i.soldOut && i.imageUrl));
}

/**
 * 포스 「고객용 채널 노출」을 끈 상품·카테고리 id (사장님 11-19 「자체앱도 채널에 보이기 표시와 연동해」).
 * 공개 API 에는 이 값이 없어 맥미니가 포스 내부 값(kioskEnabled)을 1분마다 jache_menu_hidden 에 넣는다(store-automation tosspos/jache-menu-hidden.mjs).
 * 읽기 실패하면 빈 목록(숨김 없음) — 메뉴판이 통째로 막히지 않게.
 */
async function fetchHidden(): Promise<Set<string>> {
  try {
    const { createServerSupabaseClient } = await import('@/lib/supabase');
    const { data } = await (createServerSupabaseClient() as any).from('jache_menu_hidden').select('item_id');
    return new Set(((data ?? []) as { item_id: string }[]).map((r) => String(r.item_id)));
  } catch {
    return new Set();
  }
}

export async function fetchMenu(): Promise<{ categories: MenuCategory[]; gift: GiftItem | null }> {
  const [raw, hidden] = await Promise.all([tossplaceFetch<RawItem[]>('/catalog/items', { next: { revalidate: 60 } }), fetchHidden()]);
  // 자체앱 전용 카테고리 배치 (포스 카테고리는 그대로) — src/lib/jache/layout.ts
  const { jacheLimitLeft, applyJacheLimits } = await import('@/lib/jache/limit.server');
  return { categories: applyJacheLimits(applyJacheLayout(sanitizeCatalog(raw, hidden)), await jacheLimitLeft()), gift: findGiftItem(raw) };
}

/** 주문 확정용 — 캐시 없이 지금 메뉴판 (품절 즉시 반영). 포스 주문의 itemPrice 를 위해 원본 가격 칸도 돌려준다 */
export async function fetchCatalogFresh(): Promise<{ menu: MenuCategory[]; priceMeta: Map<string, PosItemPrice>; gift: GiftItem | null }> {
  const [raw, hidden] = await Promise.all([tossplaceFetch<RawItem[]>('/catalog/items', { cache: 'no-store' }), fetchHidden()]);
  const priceMeta = new Map<string, PosItemPrice>();
  for (const it of raw) {
    priceMeta.set(it.id, {
      title: it.price?.title ?? '기본',
      priceType: it.price?.priceType ?? 'FIXED',
      priceUnit: it.price?.priceUnit ?? 1,
      priceValue: it.price?.priceValue ?? 0,
      isTaxFree: false,
      taxInclusive: true,
    });
  }
  // 한정 수량(오늘 10세트 등)이 다 나갔으면 주문 확정에서도 품절 — src/lib/jache/limit.server.ts
  const { jacheLimitLeft, applyJacheLimits } = await import('@/lib/jache/limit.server');
  return { menu: applyJacheLimits(applyJacheLayout(sanitizeCatalog(raw, hidden)), await jacheLimitLeft()), priceMeta, gift: findGiftItem(raw) };
}

/** 예약 상품 — 포스 재고 품절과 상관없이 판매 중으로 본다(예약분은 따로 만든다). 옵션 품절은 그대로 지킨다. 순서는 reserve.ts 의 items 순 */
export async function fetchReserveItems(ev: ReserveEvent): Promise<MenuItem[]> {
  const pos = (r: { id: string; title: string }) => ev.items.findIndex((x) => x.id === r.id || x.title === r.title);
  const raw = await tossplaceFetch<RawItem[]>('/catalog/items', { cache: 'no-store' });
  const sold = soldOutTitles(raw);
  return raw
    .filter((r) => r.enabled && !!reserveItemOf(ev, r))
    .sort((a, b) => pos(a) - pos(b))
    .map((it) => ({
      id: it.id,
      title: it.title,
      description: (it.description ?? '').trim(),
      price: it.price?.priceValue ?? 0,
      imageUrl: it.imageUrl,
      soldOut: false,
      labels: [],
      optionGroups: (it.options ?? []).filter((o) => o.enabled).map((o) => toGroup(o, sold)).filter((g) => g.choices.length > 0),
    }));
}

/* ───────── 포스 주문 생성 ───────── */

export interface PosItemPrice {
  title: string;
  priceType: string;
  priceUnit: number;
  priceValue: number;
  isTaxFree: boolean;
  taxInclusive: boolean;
}

export interface PosOrderInput {
  /** 우리 주문 id — 토스 orderKey (같은 키 재전송은 토스가 거부 → 중복 주문 없음) */
  orderKey: string;
  orderNumber: string;
  lines: PricedLine[];
  listPrice: number;
  discountAmount: number;
  totalAmount: number;
  memo: string;
  /** 결제 승인 시각 ISO */
  approvedAt: string;
  /** 시험 모드: 메뉴판 상품 대신 「[테스트] 이름」 임의 상품으로 넣는다 */
  test: boolean;
  /** 예약 주문 줄의 포스 분류 이름 */
  adHocCategory?: string;
  /** 전골 예약: 포스 재고 품절이어도 들어가게 상품 번호 대신 임의 상품(이름·값 그대로)으로 넣는다. 포스 재고는 줄지 않는다 */
  adHoc?: boolean;
  /** itemId → 메뉴판 가격 칸 (없으면 기본값) */
  priceMeta?: Map<string, PosItemPrice>;
}

const isoNoMs = (iso: string) => new Date(iso).toISOString().replace(/\.\d{3}Z$/, 'Z');

export function buildPosOrderBody(input: PosOrderInput) {
  const lineItems = input.lines.map((l) => {
    const meta = input.priceMeta?.get(l.itemId);
    const itemPrice: PosItemPrice = {
      title: meta?.title ?? '기본',
      priceType: meta?.priceType ?? 'FIXED',
      priceUnit: meta?.priceUnit ?? 1,
      priceValue: l.basePrice,
      isTaxFree: false,
      taxInclusive: true,
    };
    const appliedDiscounts = l.discounts.map((d) => {
      const amount = d.amountPerUnit * l.qty;
      return { title: d.title, type: 'FIXED_AMOUNT', amount, percentage: 0, fixedAmount: amount };
    });
    // 주문 전체 할인(2번째 주문 할인)은 한 줄에 줄 전체 금액으로 붙는다 (수량을 곱하지 않음)
    if (l.orderDiscount) appliedDiscounts.push({ title: l.orderDiscount.title, type: 'FIXED_AMOUNT', amount: l.orderDiscount.amount, percentage: 0, fixedAmount: l.orderDiscount.amount });
    const base = { diningOption: 'TOGO', itemPrice, quantity: l.qty, ...(appliedDiscounts.length ? { appliedDiscounts } : {}) };
    if (input.test) {
      // 시험 주문은 실매장 포스 매출에 잡히지 않게 금액을 전부 0원으로 넣는다(2026-11-18 15,500원 시험 주문이 매출로 잡힌 사고)
      return {
        diningOption: 'TOGO',
        itemPrice: { ...itemPrice, priceValue: 0 },
        quantity: l.qty,
        targetType: 'AD_HOC',
        item: { title: `[테스트] ${l.title} (${l.basePrice.toLocaleString('ko-KR')}원)`, code: 'TEST', category: { title: '테스트' } },
        optionChoices: l.choices.map((c) => ({ option: { title: c.optionTitle }, title: c.title, price: 0, quantity: c.qty })),
      };
    }
    if (input.adHoc) {
      return {
        ...base,
        targetType: 'AD_HOC',
        item: { title: l.title, code: 'RESERVE', category: { title: input.adHocCategory ?? '예약' } },
        optionChoices: l.choices.map((c) => ({ option: { title: c.optionTitle }, title: c.title, price: c.price, quantity: c.qty })),
      };
    }
    return {
      ...base,
      targetType: 'ITEM',
      targetId: l.itemId,
      optionChoices: l.choices.map((c) => ({ optionId: c.optionId, optionChoiceId: c.choiceId, price: c.price, quantity: c.qty })),
    };
  });
  if (input.test) {
    const zero = { listPrice: 0, discountAmount: 0, tipAmount: 0, serviceChargeAmount: 0, taxAmount: 0, supplyAmount: 0, taxExemptAmount: 0, totalAmount: 0 };
    return {
      order: { orderKey: input.orderKey, orderNumber: input.orderNumber, lineItems, chargePrice: zero, memo: `${input.memo} (실제 금액 ${input.totalAmount.toLocaleString('ko-KR')}원)` },
      payments: [{ approvedAt: isoNoMs(input.approvedAt), amount: 0, taxAmount: 0, supplyAmount: 0, taxExemptAmount: 0, tipAmount: 0 }],
    };
  }
  const { taxAmount, supplyAmount } = splitVat(input.totalAmount);
  return {
    order: {
      orderKey: input.orderKey,
      orderNumber: input.orderNumber,
      lineItems,
      chargePrice: {
        listPrice: input.listPrice,
        discountAmount: -input.discountAmount,
        tipAmount: 0,
        serviceChargeAmount: 0,
        taxAmount,
        supplyAmount,
        taxExemptAmount: 0,
        totalAmount: input.totalAmount,
      },
      memo: input.memo,
    },
    payments: [
      {
        approvedAt: isoNoMs(input.approvedAt),
        amount: input.totalAmount,
        taxAmount,
        supplyAmount,
        taxExemptAmount: 0,
        tipAmount: 0,
      },
    ],
  };
}

export type PosCreateResult =
  | { ok: true; posOrderId: string; orderState: string | null }
  | { ok: false; retryable: boolean; status: number; error: string };

/** 한 번 보내기. 키는 로그·응답에 싣지 않는다 */
export async function postPosOrder(body: unknown): Promise<PosCreateResult> {
  const { accessKey, secret, merchantId } = credentials();
  let res: Response;
  try {
    res = await fetch(`${BASE}/merchants/${merchantId}/order/orders?printOrderSheet=true`, {
      method: 'POST',
      headers: { 'x-access-key': accessKey, 'x-secret-key': secret, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    return { ok: false, retryable: true, status: 0, error: `네트워크: ${e instanceof Error ? e.message : String(e)}` };
  }
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* 본문이 JSON 이 아님 */
  }
  if (res.ok && json?.resultType === 'SUCCESS' && json?.success?.id) {
    return { ok: true, posOrderId: String(json.success.id), orderState: json.success.orderState ?? null };
  }
  const reason = json?.error ? JSON.stringify(json.error).slice(0, 500) : text.slice(0, 500);
  return { ok: false, retryable: res.status >= 500 || res.status === 429, status: res.status, error: `HTTP ${res.status} ${reason}` };
}

/** 네트워크·5xx 는 최대 3번(1초·3초 쉬고) 다시. 4xx 는 바로 실패 */
export async function createPosOrderWithRetry(body: unknown, maxAttempts = 3): Promise<PosCreateResult & { attempts: number }> {
  let last: PosCreateResult = { ok: false, retryable: false, status: 0, error: '시도 안 함' };
  for (let i = 1; i <= maxAttempts; i++) {
    last = await postPosOrder(body);
    if (last.ok || !last.retryable) return { ...last, attempts: i };
    if (i < maxAttempts) await new Promise((r) => setTimeout(r, i === 1 ? 1000 : 3000));
  }
  return { ...last, attempts: maxAttempts };
}

export async function getPosOrder(posOrderId: string): Promise<any> {
  return tossplaceFetch<any>(`/order/orders/${encodeURIComponent(posOrderId)}`, { cache: 'no-store' });
}

export type PosLookup =
  | { found: true; id: string; orderState: string | null }
  | { found: false }
  | { error: string };

/**
 * 우리 주문 id(orderKey)로 포스 주문을 찾는다 — GET …/order/orders/by-order-key/{orderKey} (docs.tossplace.com order-methods).
 * 자동 환불 전에 「정말 포스에 안 들어갔나」를 확인하는 데 쓴다. 없으면 {found:false}, 판단이 안 되면 {error} (그때는 환불하지 않는다).
 */
export async function findPosOrderByKey(orderKey: string): Promise<PosLookup> {
  let creds;
  try {
    creds = credentials();
  } catch (e) {
    return { error: e instanceof Error ? e.message : '토스포스 설정 없음' };
  }
  let res: Response;
  try {
    res = await fetch(`${BASE}/merchants/${creds.merchantId}/order/orders/by-order-key/${encodeURIComponent(orderKey)}`, {
      headers: { 'x-access-key': creds.accessKey, 'x-secret-key': creds.secret, 'Content-Type': 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });
  } catch (e) {
    return { error: `네트워크: ${e instanceof Error ? e.message : String(e)}` };
  }
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* 본문이 JSON 이 아님 */
  }
  if (res.ok && json?.resultType === 'SUCCESS') {
    const o = json.success;
    if (!o?.id || (o.orderKey && o.orderKey !== orderKey)) return { error: '조회 응답이 이상함' };
    return { found: true, id: String(o.id), orderState: o.orderState ?? null };
  }
  // 없는 주문: HTTP 404 + {resultType:'FAIL', error:{errorCode:'4040', reason:'존재하지 않는 주문입니다 …'}} (2026-11-26 실제 조회로 확인).
  // 경로가 틀려 생긴 404(본문이 토스 API 형식이 아님)는 「없음」으로 보지 않는다 — 잘못 환불하지 않게
  if (res.status === 404 && json?.resultType === 'FAIL') return { found: false };
  return { error: `HTTP ${res.status} ${(json?.error ? JSON.stringify(json.error) : text).slice(0, 300)}` };
}
