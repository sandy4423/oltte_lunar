/**
 * 예약 주문 (사장님 2026-12-24 「오늘 내일 전골 미리 예약 받을 수 있는 링크」
 *  → 「주문 받아가지고 그거를 포스기에 넣어서 몇 시 전골 예약 수령이라고 메시지 달아서 … 직원은 주문서 뽑아서 유리창에 붙여」
 *  → 「수령 예상 시간을 고를 수 있도록 … 오후 3시부터 저녁 9시까지」 → 완료 화면에 「새해 첫 떡국용 만두 미리 예약하기」 버튼).
 * 손님 화면 /menu/jeongol · /menu/tteokguk. 결제·포스 전송·알림톡은 자체앱 것을 그대로 쓴다.
 *  - 포스 재고가 품절이어도 예약은 받는다(예약분은 따로 만든다). 그래서 포스엔 상품 번호가 아니라 임의 상품 줄로 넣는다(tossplace.ts adHoc) — 포스 재고는 줄지 않는다
 *  - 한도: 날짜별(day.limit, 그날 받을 개수) 또는 상품별(item.limit, 기간 전체). 결제된 예약만 센다(reserve.server.ts)
 *  - 예약은 영업 중(09~21시)에만 받는다 — 포스가 켜져 있어야 주문서가 나온다
 *    단 anytime 예약(떡국용, 사장님 12-24 밤 「떡국용 만두·육수 예약 페이지 열어」)은 밤·쉬는 날에도 받는다:
 *    결제까지만 하고(PAID) 포스 주문서는 가게가 열리면(posSendAt, 08:40~) 되살피기 크론이 보낸다
 * 날짜·시간·한도를 바꾸려면 아래 RESERVE_EVENTS 만 고친다. 닫으려면 days 를 비운다.
 * 클라이언트에서도 import 하므로 서버 전용 코드를 넣지 않는다.
 */
import { CLOSED_DATES, CLOSE_MIN, OPEN_MIN, kstDateOf, pickupState, type KstNow } from './cart';

export type ReserveKey = 'jeongol' | 'tteokguk';
export interface ReserveDay {
  date: string; // yyyy-mm-dd (KST)
  label: string; // 12/24(목)
  /** 그날 받을 개수 (상품 합). 없으면 날짜 한도 없음 */
  limit?: number;
}
export interface ReserveItem {
  id: string; // 토스포스 상품 id
  title: string; // 포스 상품 이름 (id 가 바뀌면 이름으로 찾는다)
  name: string; // 손님 화면 이름
  sub: string;
  /** 기간 전체에서 받을 개수. 없으면 상품 한도 없음 */
  limit?: number;
}
export interface ReserveEvent {
  key: ReserveKey;
  /** 밤·쉬는 날에도 예약을 받는다 (포스 주문서는 가게가 열리면 나간다) */
  anytime?: boolean;
  /** pickup 코드 글자 */
  code: string;
  path: string;
  title: string;
  /** 포스 주문 메모 「[예약] 12/25(금) 저녁 6시 ○○」 */
  memo: string;
  posCategory: string;
  missing: string;
  hint?: string;
  items: ReserveItem[];
  days: ReserveDay[];
  hours: number[];
  /** 예약 마감 시각(+09:00). 지나면 남은 날짜가 있어도 예약을 받지 않는다 */
  closesAt?: string;
  /**
   * 포스 주문서를 결제 때가 아니라 **받는 날 아침**(그날 08:40~)에 보낸다. 그 전에는 결제만 된 채(PAID) 둔다.
   * 사장님 2026-12-26 「떡국용만두는 포스에 넣으면 햇갈리자나」 — 12/31 받을 예약이 12/26 포스 진행 목록에 오늘 주문처럼 떴다(호출·완료 버튼까지).
   */
  posOnPickupDay?: boolean;
  /** 화면 위 「지금 N명 보는 중 · 오늘 N명 방문」 줄 (실제 기록만, /api/menu/reserve/live) */
  live?: boolean;
}

export const RESERVE_EVENTS: Record<ReserveKey, ReserveEvent> = {
  jeongol: {
    key: 'jeongol',
    code: 'J',
    path: '/menu/jeongol',
    title: '만두전골 예약',
    memo: '전골 예약 수령',
    posCategory: '전골 예약',
    missing: '전골을 골라 주세요',
    hint: '전골에는 칼국수가 잘 어울려요', // 사장님 12-24
    items: [
      { id: '9499024', title: '시원 만두전골 (비조리)', name: '시원 만두전골', sub: '2~3인분 · 비조리' },
      { id: '9499086', title: '얼큰 만두전골 (비조리)', name: '얼큰 만두전골', sub: '2~3인분 · 비조리' },
    ],
    days: [
      { date: '2026-12-24', label: '12/24(목)', limit: 10 },
      { date: '2026-12-25', label: '12/25(금)', limit: 30 },
      { date: '2026-12-26', label: '12/26(토)', limit: 30 }, // 사장님 12-24 밤 「만두전골은 토요일 일요일도 예약해서 살 수 있도록 이번 주말에 열어놔」
      { date: '2026-12-27', label: '12/27(일)', limit: 30 },
    ],
    hours: [15, 16, 17, 18, 19, 20, 21], // 사장님 12-24 「오후 3시부터 저녁 9시까지」
    closesAt: '2026-12-27T18:10:00+09:00', // 사장님 12-27 「전골 품절 … 모든 메뉴들 지금 현 시간부로 품절」 — 다시 열려면 이 줄을 지우고 days 에 날짜를 더한다
  },
  tteokguk: {
    key: 'tteokguk',
    code: 'T',
    path: '/menu/tteokguk',
    title: '새해 떡국용 만두 예약',
    memo: '떡국용 예약 수령',
    posCategory: '떡국용 예약',
    missing: '만두를 골라 주세요',
    items: [
      { id: '9860830', title: '떡국용 만두 (고기)', name: '떡국용 만두 고기', sub: '9개들이', limit: 45 },
      { id: '9860840', title: '떡국용 만두 (김치)', name: '떡국용 만두 김치', sub: '9개들이', limit: 35 },
      { id: '9860852', title: '떡국용 만두 (반반)', name: '떡국용 만두 반반', sub: '고기 5 + 김치 4', limit: 40 },
      { id: '10015916', title: '양지육수 (1200ml)', name: '양지육수', sub: '1200ml', limit: 30 },
    ],
    days: [
      { date: '2026-12-30', label: '12/30(수)' },
      { date: '2026-12-31', label: '12/31(목)' },
    ],
    hours: [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21],
    // 사장님 2026-12-24 「추천대로해」 — 12/30(수) 밤 마감. 12/31 당일 손님은 평소 포장 주문·매장 구매 (빚을 양을 전날 확정)
    closesAt: '2026-12-30T21:00:00+09:00',
    anytime: true,
    posOnPickupDay: true,
    live: true,
  },
};
/** 오늘 예약은 받는 시간 1시간 전까지 */
export const RESERVE_LEAD_MIN = 60;

export const reserveItemOf = (ev: ReserveEvent, it: { id: string; title: string }) => ev.items.find((x) => x.id === it.id || x.title === it.title);

const at = (date: string, hour: number) => Date.parse(`${date}T${String(hour).padStart(2, '0')}:00:00+09:00`);

/** 받아 둔 예약 주문서를 보내기 시작하는 시각 — 08:40 (사장님 2026-12-29 「주문서는 8:40에 뽑도록 항상」, 전에는 09:20) */
export const POS_READY_MIN = 8 * 60 + 40;
/** 아침에 포스가 아직 안 켜져 못 들어가면 이 시각(09:20)까지는 실패·환불로 넘기지 않고 5분마다 다시 보낸다 */
export const POS_RETRY_UNTIL_MIN = OPEN_MIN + 20;
const KST_MS = 9 * 3600_000;
const DAY_MS = 86400_000;
/** 포스 주문서를 보낼 수 있는 가장 이른 시각(ms). 지금 영업 중(쉬는 날 아님 · 08:40~21:00)이면 지금, 아니면 다음 영업일 08:40 */
export function posSendAt(now = Date.now()): number {
  const today0 = Math.floor((now + KST_MS) / DAY_MS) * DAY_MS - KST_MS; // 오늘 00:00 (KST)
  for (let i = 0; i < 8; i++) {
    const day0 = today0 + i * DAY_MS;
    if (new Date(day0 + KST_MS).getUTCDay() === 2 || CLOSED_DATES.includes(kstDateOf(day0))) continue; // 화요일·임시 휴무
    const ready = day0 + POS_READY_MIN * 60_000;
    if (now < ready) return ready;
    if (now < day0 + CLOSE_MIN * 60_000) return now;
  }
  return now;
}

/**
 * 이 날짜에 지금 고를 수 있는 시간.
 *  - 내일 이후 날짜: 문 여는 9시부터 전부 (사장님 2026-12-29 단골 톡방 「9시부터 가능합니다!」 —
 *    밤·쉬는 날에는 주문서가 나가는 주문서 시각에서 1시간을 더해 다음 날이 11시부터만 보였다)
 *  - 받는 날 당일: 지금(문 열기 전이면 9시)부터 1시간 뒤
 */
export function reserveHours(ev: ReserveEvent, date: string, now = Date.now()): number[] {
  if (ev.anytime && date > kstDateOf(now)) return ev.hours;
  const from = ev.anytime ? Math.max(now, Date.parse(`${date}T00:00:00+09:00`) + OPEN_MIN * 60_000) : now;
  return ev.hours.filter((h) => at(date, h) - from >= RESERVE_LEAD_MIN * 60_000);
}
/** 아직 받을 수 있는 날짜 */
export function reserveDays(ev: ReserveEvent, now = Date.now()): ReserveDay[] {
  if (ev.closesAt && now >= Date.parse(ev.closesAt)) return [];
  return ev.days.filter((d) => reserveHours(ev, d.date, now).length > 0);
}
/** 지금 예약을 받는 시간인가 (쉬는 날 아님 · 09시~마감 전) */
export function reserveOpenNow(now: KstNow): boolean {
  return pickupState(now).state === 'open' && now.minutes >= OPEN_MIN && now.minutes < CLOSE_MIN;
}
/** 이 예약을 지금 받는가 — anytime 예약은 언제나, 나머지는 영업 중에만 */
export const reserveAcceptNow = (ev: ReserveEvent, now: KstNow): boolean => !!ev.anytime || reserveOpenNow(now);
/** 이 예약의 포스 주문서를 보낼 수 있는 가장 이른 시각(ms). 받는 날 아침에 보내는 예약은 그날 08:40~, 나머지는 지금 */
export function reservePosAt(pickup: unknown, now = Date.now()): number {
  const r = parseReserve(pickup);
  if (!r) return now;
  if (r.event.posOnPickupDay) return posSendAt(Math.max(now, Date.parse(`${r.day.date}T00:00:00+09:00`)));
  return r.event.anytime ? posSendAt(now) : now;
}
/** 예약 주문을 포스로 지금 보낼지('now'), 기다릴지('wait') — 밤·쉬는 날에 받은 예약은 가게가 열릴 때까지, 받는 날 아침에 보내는 예약은 그날까지 */
export function posSendTiming(pickup: unknown, now = Date.now()): 'now' | 'wait' {
  return reservePosAt(pickup, now) > now ? 'wait' : 'now';
}

/** 아침 첫 전송 구간(08:40~09:20)인 예약인가 — 이때 실패는 포스가 아직 안 켜진 것일 수 있다 */
export function posMorningRetry(pickup: unknown, now = Date.now()): boolean {
  const min = Math.floor(((now + KST_MS) % DAY_MS) / 60_000);
  return !!parseReserve(pickup)?.event.anytime && min >= POS_READY_MIN && min < POS_RETRY_UNTIL_MIN;
}

export const hourLabel = (h: number) => (h < 12 ? `오전 ${h}시` : h === 12 ? '낮 12시' : h < 18 ? `오후 ${h - 12}시` : h < 21 ? `저녁 ${h - 12}시` : `밤 ${h - 12}시`);

/** 주문에 저장하는 pickup 값 「RJ2026-12-25T18」 ↔ {event, day, hour} */
export const reserveCode = (ev: ReserveEvent, date: string, hour: number) => `R${ev.code}${date}T${String(hour).padStart(2, '0')}`;
export function parseReserve(pickup: unknown): { event: ReserveEvent; day: ReserveDay; hour: number; at: number } | null {
  const m = typeof pickup === 'string' ? /^R([A-Z])(\d{4}-\d{2}-\d{2})T(\d{2})$/.exec(pickup) : null;
  const event = m && Object.values(RESERVE_EVENTS).find((e) => e.code === m[1]);
  if (!m || !event) return null;
  const hour = Number(m[3]);
  const [, mm, dd] = m[2].split('-').map(Number);
  const wd = '일월화수목금토'[new Date(`${m[2]}T12:00:00+09:00`).getUTCDay()];
  // 목록에서 빠진 지난 날짜의 주문도 읽을 수 있게 이름을 만들어 준다
  const day = event.days.find((d) => d.date === m[2]) ?? { date: m[2], label: `${mm}/${dd}(${wd})` };
  return { event, day, hour, at: at(m[2], hour) };
}
export const reserveLabel = (day: ReserveDay, hour: number) => `${day.label} ${hourLabel(hour)}`;

export interface ReserveLeft {
  days: Record<string, number>;
  items: Record<string, number>;
}

/* ───────── 손님 화면 상태 (예약 장바구니는 일반 장바구니와 따로) ───────── */

export const reserveCartKey = (key: ReserveKey) => `jache-reserve-cart-v1-${key}`;
const MODE_KEY = 'jache-reserve-mode';
/** 예약 화면에서 결제로 넘어왔는가 — 카카오 로그인·결제 실패로 돌아와도 이어지게 이 탭에 기억. 값 = 고른 pickup 코드 */
export function getReserveMode(): string | null {
  try {
    const v = window.sessionStorage.getItem(MODE_KEY);
    return parseReserve(v) ? v : null;
  } catch {
    return null;
  }
}
export function setReserveMode(code: string | null): void {
  try {
    if (code) window.sessionStorage.setItem(MODE_KEY, code);
    else window.sessionStorage.removeItem(MODE_KEY);
  } catch {
    /* 저장소 막힘 */
  }
}
