import type { CartChoice, CartLine } from './types';
import { unitDiscountFor } from './discounts';

export const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;

export function lineKey(itemId: string, choices: CartChoice[]): string {
  const sig = [...choices]
    .sort((a, b) => a.choiceId.localeCompare(b.choiceId))
    .map((c) => `${c.choiceId}x${c.qty}`)
    .join(',');
  return `${itemId}|${sig}`;
}

/** 1개 정가 = 기본가 + 선택지 합 (포스 표시가) */
export function unitPrice(line: Pick<CartLine, 'basePrice' | 'choices'>): number {
  return line.basePrice + line.choices.reduce((s, c) => s + c.price * c.qty, 0);
}

/** 1개당 할인 (정가를 넘지 않게) — 규칙은 discounts.ts */
export function unitDiscount(line: Pick<CartLine, 'itemId' | 'title' | 'basePrice' | 'choices'>): number {
  return Math.min(unitDiscountFor(line, unitPrice(line)), unitPrice(line));
}

/** 손님이 내는 1개 값 */
export const unitPay = (line: Pick<CartLine, 'itemId' | 'title' | 'basePrice' | 'choices'>) => unitPrice(line) - unitDiscount(line);

export const lineListTotal = (line: CartLine) => unitPrice(line) * line.qty;
export const lineTotal = (line: CartLine) => unitPay(line) * line.qty;
export const cartTotal = (lines: CartLine[]) => lines.reduce((s, l) => s + lineTotal(l), 0);
export const cartCount = (lines: CartLine[]) => lines.reduce((s, l) => s + l.qty, 0);

/** 요청 칩 (서버도 이 목록만 받는다) */
export const REQUESTS = ['단무지 안 주셔도 돼요', '젓가락 안 주셔도 돼요'] as const; // 사장님 11-19 「없어도 돼요 말고 안 주셔도 돼요로 해」. 「도착하면 전화」는 뺌

/**
 * 손님이 직접 쓰는 주문 메시지 (사장님 2026-12-19 「우리 자체앱에 주문메시지 기능 넣어」).
 * requests 배열에 「메시지: …」 한 줄로 들어가 포스 주문 메모·주문 완료 화면에 같이 찍힌다 (DB 칸 추가 없음).
 */
export const ORDER_MESSAGE_MAX = 60;
export const ORDER_MESSAGE_PREFIX = '메시지: ';
/** 줄바꿈·제어 문자를 공백으로, 앞뒤 공백 제거, 길이 제한. 비면 '' */
export function cleanOrderMessage(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, ORDER_MESSAGE_MAX);
}

export function choiceSummary(choices: CartChoice[]): string {
  return choices.map((c) => (c.qty > 1 ? `${c.title} ${c.qty}` : c.title)).join(' · ');
}

/* ───────── 영업 시간 (한국 시각) ───────── */

export const OPEN_MIN = 9 * 60;
export const CLOSE_MIN = 21 * 60;
export const PREP_MIN = 15;

export interface KstNow {
  /** 0=일 … 2=화 */
  weekday: number;
  minutes: number;
  /** 서울 날짜 yyyy-mm-dd (임시 휴무일 확인용) */
  date?: string;
}

/** 화요일 말고 쉬는 날 — 이날은 주문을 받지 않는다 (사장님 2026-12-24 「우리 신정 쉼」) */
export const CLOSED_DATES: string[] = ['2027-01-01'];
export const kstDateOf = (d: Date | number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

export function kstNow(date = new Date()): KstNow {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { weekday: wd, minutes: Number(get('hour')) * 60 + Number(get('minute')), date: kstDateOf(date) };
}

export const hhmm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export type OpenState =
  | { state: 'closedDay' }
  | { state: 'ended' }
  | { state: 'open'; canNow: boolean; opensAt: number; slots: number[] };

/** 오늘 주문 가능 상태 + 15분 간격 픽업 시간 (마지막 20:45) */
/** 그날만 마감을 늦추기 (사장님 2026-11-30 단골톡방 김치만두 행사 「왜 주문이 끝났다고 돼있냐 얼른열어」 — → 「21:10까지 열어둬」: 21:10 까지 주문, 픽업 21:30 까지) */
const LATE_CLOSE: { until: string; closeMin: number }[] = [{ until: '2026-11-30T21:17:00+09:00', closeMin: 21 * 60 + 46 }];
function closeMinNow(): number {
  const t = Date.now();
  const hit = LATE_CLOSE.find((x) => t < Date.parse(x.until) && t > Date.parse(x.until) - 12 * 3600e3);
  return hit ? hit.closeMin : CLOSE_MIN;
}

export function pickupState(now: KstNow): OpenState {
  if (now.weekday === 2 || (now.date && CLOSED_DATES.includes(now.date))) return { state: 'closedDay' };
  const CLOSE_MIN = closeMinNow();
  const earliest = Math.max(OPEN_MIN, Math.ceil((now.minutes + PREP_MIN) / 15) * 15);
  const slots: number[] = [];
  for (let m = earliest; m < CLOSE_MIN; m += 15) slots.push(m);
  if (slots.length === 0) return { state: 'ended' };
  const canNow = now.minutes >= OPEN_MIN && now.minutes + PREP_MIN < CLOSE_MIN;
  return { state: 'open', canNow, opensAt: OPEN_MIN, slots };
}
