/**
 * 자체앱(/menu) 전용 카테고리 배치 — 포스·키오스크 카테고리는 그대로 두고 자체앱 화면에서만 다시 나눈다.
 * 사장님 2026-11-19 「자체 앱에서는 카테고리 분류를 새롭게 해서 새로 배치해. 우리 마케팅 전략에 맞게 배치해.」
 *
 * 근거 (store-automation docs/marketing/2026-11-12-브랜드-전략.md, 최근 30일 매장·픽업 판매 tosspos_order_items):
 *  - 세트: 한 문장 「만두엔 쫄면」 = 세트 자체. 겨울 대표는 쫄우동 세트(전략 ②), 쫄면세트는 매출 1위 상품
 *  - 쫄우동·쫄면: 겨울 신메뉴 쫄우동을 단품 맨 앞에, 송도쫄면 검색 1위인 쫄면이 다음
 *  - 교자: 판매량 순(고기 453 · 김치 304 · 특새우 150 · 갈비 97 · 불 52)
 *  - 왕만두: 반죽부터 직접 빚는 메뉴, 리뷰 이벤트 보상도 왕만두
 *  - 만두전골·떡국: 「집에서 끓여 먹는 포장 전골」 두 번째 축 + 곁들이·떡국용
 *
 * 규칙: 한 상품은 한 칸에만(장바구니 수량 표시가 헷갈리지 않게). 이름에 할인·가격 문구 넣지 않음.
 * 배치에 없는 새 상품은 빠지지 않게 ① 원래 카테고리에 맞는 칸 맨 뒤, ② 그것도 없으면 맨 아래에 원래 카테고리 이름으로 붙는다.
 */
import type { MenuCategory, MenuItem } from '@/lib/jache/types';

interface Slot {
  /** 토스 상품 id — 이름이 바뀌어도 그대로 따라간다 */
  id: string;
  /** id 가 바뀌었을 때(삭제 후 재등록) 이름으로 다시 찾는다 */
  title: string;
}

interface LayoutCategory {
  /** 화면 칩 이동(cat-${id})에 쓰는 안정적인 문자열 */
  id: string;
  title: string;
  items: Slot[];
}

/**
 * 자체앱에서만 파는 상품 — 포스엔 「고객용 채널 노출」을 꺼서(키오스크·토스오더 안 보임) 만들고, 자체앱은 기간 안에만 보여 준다.
 * 기간 밖이면 자체앱에서도 숨는다(주문 확정 때도 같은 기준이라 못 산다).
 *  - 주말 온가족 세트 28,000: 쫄면류 2 + 교자 2 + 왕만두 1 (사장님 2026-12-12 「쫄면류2 + 교자류2 + 왕만두류, 13500*2 = 27000」
 *    → 같은 날 「28,000원으로 해야 되는데 내가 27,000원으로 잘못했어」 — 값은 포스 상품 가격이 정답, 여기는 설명만
 *    「토스포스에는 키오스크랑 토스오더에는 안보이게 하고 자체앱에만 만들어」). 12/12~12/13 「오늘 내일 한정」
 */
export const JACHE_ONLY: {
  title: string;
  start: string;
  end: string;
  /** 기간 중 팔 수 있는 개수 (없으면 무제한) — limit.server.ts */
  limit?: number;
  /** 손님 화면에 보이는 한정 수 (실제 한도 limit 보다 작게). 보이는 수가 다 나가도 limit 까지는 「1세트 남았어요」로 판다 */
  shown?: number;
}[] = [
  // 첫 판 12/12~12/13. 다시 열기: 사장님 2026-12-19 「주말세트 또 열어. 오늘 5시부터 5세트 한정. (우리 시스템에는 10개 까지 열어둬 그냥. 보이기는 5개로.)」
  // 12/19 사장님 「아니 전골세트.」→「닫지말고 두개열어」 — 전골 세트와 같이 연다
  // 다시 열기: 사장님 2026-12-26(토) 「주말 온가족 전골세트 올리고」 — 그런 이름의 상품은 없어 12/19 처럼 두 세트를 같이 연다. 주말 이틀(12/26~12/27), 한정 수량은 말씀 없어 두지 않음
  { title: '주말 온가족 세트', start: '2026-12-26T09:00:00+09:00', end: '2026-12-28T00:00:00+09:00' },
  // 사장님 2026-12-16 「전골1 + 만두1판 + 쫄면/쫄우동 1그릇 + 왕만두1개 … 자체앱에서만 오늘 하루만 10세트 한정 … 이름은 "비 올때 만두 전골 세트"」
  // 값은 포스 상품 가격이 정답: 30,400(= 13,500 + 16,900 + 2,000 − 2,000, 사리 무료) → 같은 날 사장님 「29,900으로 드리자」
  // 다시 열기: 사장님 2026-12-19 「주말세트 또 열어. 오늘 5시부터 5세트 한정 (시스템 10개, 보이기 5개)」→「5시반부터라고 해」→「아니 전골세트.」
  // 다시 열기: 사장님 2026-12-26(토) 「주말 온가족 전골세트 올리고」 — 위 온가족 세트와 같이, 주말 이틀
  // 12/26 10시 사장님 「비올때 전골세트가 아니라 이번 주말용 "연말 온가족 전골세트"로」 → 아래 새 세트를 올리면서 내림 (09:27~10:1x 만 열렸음)
  { title: '비 올때 만두 전골 세트', start: '2026-12-26T09:00:00+09:00', end: '2026-12-26T10:10:00+09:00' },
  // 연말 온가족 전골세트 38,900 (3~4인): 만두전골 1 + 교자 2판 + 쫄우동·쫄면 1그릇 + 왕만두·찐빵 2개 + 칼국수 사리·제로식혜 무료.
  //  사장님 2026-12-26 「이번 주말용 "연말 온가족 전골세트"로 구성해봐 제안줘」→ 원가 반영 재제안(38,900, 원가율 33~34%) →「올려」. 값은 포스 상품(20354931) 가격이 정답.
  //  이번 주말 이틀. 한정 수량은 말씀 없어 두지 않음
  { title: '연말 온가족 전골세트', start: '2026-12-26T10:00:00+09:00', end: '2026-12-28T00:00:00+09:00' },
];

/**
 * 자체앱 창을 열 때 미리 골라 둘 선택지 (상품 이름 → 옵션 묶음 이름 → 선택지 이름). 손님이 바꿀 수 있다.
 *  - 주말 온가족 세트 면 1·면 2 = 쫄우동 (사장님 2026-12-12 「온가족세트 기본선택을 쫄우동으로 해놔 (원가율 더 좋으니)」)
 *    2026-12-13 포스 선택지가 「쫄우동 (한 그릇 포장, 5분 안에 먹어요)」「쫄우동 (따로 포장)」 둘로 나뉨(사장님) →
 *    기본은 따로 포장(집에 가져가는 가족 세트라 붇지 않게). 손님이 한 그릇으로 바꿀 수 있다
 */
export const JACHE_DEFAULT_CHOICES: Record<string, Record<string, string>> = {
  '비 올때 만두 전골 세트': { '전골': '시원 만두전골', '면': '쫄우동 (따로 포장)', '교자': '교자 고기', '왕만두 or 찐빵 1개': '왕 고기', '오늘만 서비스': '칼국수 사리 (무료)' },
  // 포스 옵션 묶음 이름은 가게 전체에서 겹칠 수 없어 「전골 (시원·얼큰)」「교자 첫째 판」처럼 따로 지음 (667445~667452)
  '연말 온가족 전골세트': { '전골 (시원·얼큰)': '시원 만두전골', '교자 첫째 판': '교자 고기', '교자 둘째 판': '교자 고기', '쫄우동·쫄면': '쫄우동 (따로 포장)', '왕만두·찐빵 1': '왕 고기', '왕만두·찐빵 2': '왕 김치', '서비스': '칼국수 사리 (무료)', '서비스 식혜': '제로식혜 1개 (무료)' },
  '주말 온가족 세트': { '면 1': '쫄우동 (따로 포장)', '면 2': '쫄우동 (따로 포장)', '교자 1': '교자 고기', '교자 2': '교자 고기', '서비스 음료': '제로식혜 1개 (무료)' },
};

/**
 * 세트 값 옆에 줄긋기로 보여 줄 「따로 시킬 때 값」과 할인 이름 — 화면 표시용일 뿐, 받는 돈은 포스 상품 가격 그대로다.
 * 사장님 2026-12-26(쫄우동 세트의 「13,500원 14,500원 / 세트할인」 캡처) 「가격을 이거랑 동일한 방식으로 표현하자」.
 *  - 연말 온가족 전골세트: 시원 전골 16,900 + 교자 6,500×2 + 쫄우동 8,000 + 왕만두 2,000×2 + 칼국수사리 2,000 + 제로식혜 1,600 = 45,500
 *  - 주말 온가족 세트: 쫄우동 8,000×2 + 교자 6,500×2 + 왕만두 2,000 + 제로식혜 1,600 = 32,600
 * 단품 값이 바뀌면 여기도 고친다(세트 값보다 작거나 같으면 줄긋기는 안 보인다).
 */
export const JACHE_LIST_PRICE: Record<string, { list: number; label: string }> = {
  '연말 온가족 전골세트': { list: 45500, label: '세트할인' },
  '주말 온가족 세트': { list: 32600, label: '세트할인' },
};

/** 'open' = 자체앱 전용·기간 안, 'closed' = 자체앱 전용·기간 밖, null = 일반 상품 */
export function jacheOnlyState(title: string, now: Date = new Date()): 'open' | 'closed' | null {
  const r = JACHE_ONLY.find((x) => x.title === title);
  if (!r) return null;
  const t = now.getTime();
  return t >= Date.parse(r.start) && t < Date.parse(r.end) ? 'open' : 'closed';
}

export const JACHE_LAYOUT: LayoutCategory[] = [
  {
    id: 'set',
    title: '세트',
    items: [
      { id: '20354931', title: '연말 온가족 전골세트' },
      { id: '20022918', title: '비 올때 만두 전골 세트' },
      { id: '19853859', title: '주말 온가족 세트' },
      { id: '18744444', title: '쫄우동 세트' },
      { id: '10054200', title: '쫄면세트 (1인 강력추천)' },
      { id: '18784689', title: '송도 불쫄면 세트 (1인)' },
    ],
  },
  {
    id: 'noodle',
    title: '쫄우동·쫄면',
    items: [
      { id: '18741353', title: '쫄우동' },
      { id: '9498996', title: '올때 쫄면' },
      { id: '18784650', title: '송도 불쫄면' },
    ],
  },
  {
    id: 'gyoza',
    title: '교자',
    items: [
      { id: '18175589', title: '교자 고기' },
      { id: '8721301', title: '교자 김치' },
      { id: '9405956', title: '[하루20판한정] 특새우만두' },
      { id: '11220366', title: '갈비만두' },
      { id: '8721283', title: '[매운만두] 불만두' },
    ],
  },
  {
    id: 'wang',
    title: '왕만두',
    items: [
      { id: '8721306', title: '왕 고기' },
      { id: '8721322', title: '왕 찐빵' },
      { id: '8721311', title: '왕 김치' },
    ],
  },
  {
    id: 'jeongol',
    title: '만두전골·떡국',
    items: [
      { id: '9499024', title: '시원 만두전골 (비조리)' },
      { id: '9499086', title: '얼큰 만두전골 (비조리)' },
      { id: '10539749', title: '전골만두 추가 (8알)' },
      { id: '9825038', title: '칼국수사리' },
      { id: '10015916', title: '양지육수 (1200ml)' },
      { id: '9860852', title: '떡국용 만두 (반반)' },
      { id: '9860830', title: '떡국용 만두 (고기)' },
      { id: '9860840', title: '떡국용 만두 (김치)' },
      { id: '10758839', title: '[장모님의] 떡국떡 1kg' },
    ],
  },
  {
    id: 'drink',
    title: '음료',
    items: [
      { id: '8721334', title: '제로식혜 뚱캔' },
      { id: '11416954', title: '코카콜라 뚱캔' },
      { id: '11416945', title: '제로콜라 뚱캔' },
      { id: '11416958', title: '사이다' },
    ],
  },
];

/**
 * 날짜를 정해 맨 위에 올리는 칸 — 그 기간에만 JACHE_LAYOUT 앞에 붙고, 같은 상품은 원래 칸에서 빠진다(한 상품은 한 칸에만).
 * 기간이 지나면 저절로 원래 배치로 돌아간다(되돌리는 배포가 필요 없다).
 *  - 12/31 하루: 사장님 2026-12-31 「오늘은 전 채널 떡국용만두와 육수를 가장 위로 올려놔」
 */
const TOP_TODAY: { start: string; end: string; cat: LayoutCategory }[] = [
  {
    start: '2026-12-31T00:00:00+09:00',
    end: '2027-01-01T00:00:00+09:00',
    cat: {
      id: 'tteok',
      title: '떡국용 만두',
      items: [
        { id: '20446598', title: '떡국용 만두 3팩 세트' },
        { id: '20446599', title: '떡국 한 상 세트' },
        { id: '9860830', title: '떡국용 만두 (고기)' },
        { id: '9860840', title: '떡국용 만두 (김치)' },
        { id: '9860852', title: '떡국용 만두 (반반)' },
        { id: '10015916', title: '양지육수 (1200ml)' },
      ],
    },
  },
];

/** 지금 시각의 배치 — 평소엔 JACHE_LAYOUT 그대로 */
export function layoutAt(now: Date = new Date()): LayoutCategory[] {
  const t = now.getTime();
  const tops = TOP_TODAY.filter((x) => t >= Date.parse(x.start) && t < Date.parse(x.end)).map((x) => x.cat);
  if (!tops.length) return JACHE_LAYOUT;
  const taken = new Set(tops.flatMap((c) => c.items.map((i) => i.id)));
  return [...tops, ...JACHE_LAYOUT.map((c) => ({ ...c, items: c.items.filter((i) => !taken.has(i.id)) }))];
}

/** 배치에 없는 새 상품이 원래 어느 토스 카테고리에 있었는지로 붙일 칸 (토스 카테고리 id → 자체앱 칸 id) */
const FALLBACK_BY_TOSS_CATEGORY: Record<string, string> = {
  '1767066': 'noodle', // 쫄우동
  '970067': 'jeongol', // 떡국용 & 사리
  '1094410': 'drink', // 음료
};

/** 사진 있는 판매 중 상품이 하나도 없는 칸은 숨긴다 (sanitizeCatalog 와 같은 기준) */
function visible(c: MenuCategory): boolean {
  return c.items.some((i) => !i.soldOut && i.imageUrl);
}

/** sanitizeCatalog 결과(토스 카테고리) → 자체앱 배치. 숨김·품절 상태는 건드리지 않는다 */
export function applyJacheLayout(menu: MenuCategory[], now: Date = new Date()): MenuCategory[] {
  const LAYOUT = layoutAt(now);
  const byId = new Map<string, number>();
  const byTitle = new Map<string, number>();
  LAYOUT.forEach((cat, ci) =>
    cat.items.forEach((s, si) => {
      const key = ci * 1000 + si;
      byId.set(s.id, key);
      byTitle.set(s.title, key);
    }),
  );

  const placed: { key: number; item: MenuItem }[][] = LAYOUT.map(() => []);
  const extras = new Map<string, MenuCategory>(); // 맨 아래로 가는 새 상품 (원래 카테고리 이름 그대로)
  const seen = new Set<string>();

  for (const cat of menu) {
    cat.items.forEach((item, idx) => {
      if (seen.has(item.id)) return;
      seen.add(item.id);
      const key = byId.get(item.id) ?? byTitle.get(item.title);
      if (key !== undefined) {
        placed[Math.floor(key / 1000)].push({ key, item });
        return;
      }
      const fallback = LAYOUT.findIndex((c) => c.id === FALLBACK_BY_TOSS_CATEGORY[cat.id]);
      if (fallback >= 0) {
        placed[fallback].push({ key: fallback * 1000 + 900 + idx, item });
        return;
      }
      const extra = extras.get(cat.id) ?? { id: `etc-${cat.id}`, title: cat.title, items: [] };
      extra.items.push(item);
      extras.set(cat.id, extra);
    });
  }

  const laid: MenuCategory[] = LAYOUT.map((cat, ci) => ({
    id: cat.id,
    title: cat.title,
    items: placed[ci].sort((a, b) => a.key - b.key).map((p) => p.item),
  }));
  return laid.concat(Array.from(extras.values())).filter(visible);
}
