/**
 * 예약 화면 「지금 N명 보는 중 · 오늘 N명 방문」 — GET /api/menu/reserve/live?e=tteokguk → { now, today }
 * (2026-12-26 사장님 「과일에서 한 것처럼 지금 보고 있는 사람 수 · 오늘 방문자수」)
 *
 * oltte-bookkeeping 의 /api/fresh/live 와 같은 방식이다. 실제 기록만 센다 (지어내거나 올리지 않는다).
 *  · 지금  = 최근 3분 안에 그 화면(page = 예약 주소)에 기록이 남은 서로 다른 방문자(visitor)
 *  · 오늘  = 한국 시각 0시부터 그 화면을 연(ctx — 화면을 열 때마다 1번 남는 기록) 서로 다른 방문자. 지금 수보다 작을 수 없다
 *  · behavior_events 표를 그대로 읽는다(새 표 없음). 사장님 확인용 기기(noTrack)는 수집기가 애초에 안 보낸다.
 * 인스턴스별 15초 캐시, 실패하면 0·0 (화면은 숫자가 없으면 줄 자체를 그리지 않는다).
 */
import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase';
import { RESERVE_EVENTS, type ReserveKey } from '@/lib/jache/reserve';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const WINDOW_MS = 3 * 60_000;
const CACHE_MS = 15_000;
const cache = new Map<string, { at: number; now: number; today: number }>();

type Rows = { data: { visitor: string | null }[] | null; error: { message: string } | null };
type Q = {
  select: (c: string) => Q;
  gte: (c: string, v: string) => Q;
  eq: (c: string, v: string) => Q;
  limit: (n: number) => PromiseLike<Rows>;
};

const json = (now: number, today: number) =>
  NextResponse.json({ now, today }, { headers: { 'Cache-Control': 'no-store' } });

/** 한국 시각 오늘 0시(UTC ISO) */
function kstMidnightIso(ms: number): string {
  const kst = new Date(ms + 9 * 3600_000);
  return new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()) - 9 * 3600_000).toISOString();
}

const distinct = (r: Rows) => new Set((r.data ?? []).map((x) => x.visitor).filter(Boolean)).size;

export async function GET(req: NextRequest) {
  const key = req.nextUrl.searchParams.get('e') as ReserveKey | 'menu' | null;
  // e=menu → 주문 화면(/menu) 자체의 방문자 (사장님 2026-12-26 「이 위치에 현재 몇명 방문자수 몇명 왜없어」 — 주문 화면 제목 오른쪽)
  const ev: { key: string; path: string; live?: boolean } | undefined =
    key === 'menu' ? { key: 'menu', path: '/menu', live: true } : key ? RESERVE_EVENTS[key] : undefined;
  if (!ev || !ev.live) return json(0, 0);

  const t = Date.now();
  const hit = cache.get(ev.key);
  if (hit && t - hit.at < CACHE_MS) return json(hit.now, hit.today);

  try {
    // behavior_events 는 생성 타입에 없어서 느슨한 타입으로 읽는다 (api/menu/behavior 와 같다)
    const sb = createServerSupabaseClient() as unknown as { from: (t: string) => Q };
    const base = () => sb.from('behavior_events').select('visitor').eq('page', ev.path).eq('meta->>app', 'mandu');
    const nowRes = await base().gte('created_at', new Date(t - WINDOW_MS).toISOString()).limit(5000);
    if (nowRes.error) throw new Error(nowRes.error.message);
    const todayRes = await base().gte('created_at', kstMidnightIso(t)).eq('event', 'ctx').limit(20000);
    if (todayRes.error) throw new Error(todayRes.error.message);
    const now = distinct(nowRes);
    const today = Math.max(now, distinct(todayRes));
    cache.set(ev.key, { at: t, now, today });
    return json(now, today);
  } catch (e) {
    console.error('[menu/reserve/live] 조회 실패:', e instanceof Error ? e.message : e);
    return json(0, 0);
  }
}
