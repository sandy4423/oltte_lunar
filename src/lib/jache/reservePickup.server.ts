/**
 * 만두 수령 화면(/admin)에 보여 줄 자체앱 예약(떡국용·전골) 목록과 「수령 완료」 기록 — 서버 전용.
 * 사장님 2026-12-26 「받는날 주문서도 나오지만, 우리 만두 수령시스템(크롬)에서 확인 및 처리하는것도 알려줘야지」
 *  - 예약은 jache_orders(pickup 이 R…), 수령 화면이 보던 것은 orders 표라 그동안 하나도 안 떴다.
 *  - 수령 기록은 새 칸 없이 webhook_events 한 줄(source jache_pickup, 열쇠 jache:pickup:<주문 id>).
 *    되돌리면 줄을 지우지 않고 state 만 undone 으로 바꾼다.
 *  - 여기서는 손님에게 아무것도 보내지 않고, 포스 주문·결제도 건드리지 않는다.
 *  - 전화번호는 뒷자리 4개만 내보낸다.
 *  - 「매장 결제로 변경」(2026-12-30, payChange.ts): 바꾼 예약은 앱 주문이 취소(환불) 상태·네이버 예약이 취소 상태가 돼도 목록에 남는다(손님은 받으러 온다).
 */
import { createServerSupabaseClient } from '@/lib/supabase';
import { parseReserve, reserveItemOf, reserveLabel } from './reserve';
import { PAYCHANGE_SOURCE, payChangeBlock, payChangeKey, payChangeView, type PayChangeView } from './payChange';

const SOURCE = 'jache_pickup';
const NAVER_SOURCE = 'naver_reserve';
/** 네이버 예약 id — 수령 화면에서는 「NB<예약번호>」 */
export const NAVER_ID_RE = /^NB[0-9A-Za-z_-]{1,40}$/;
/** 당근 공동구매 주문 — store-automation daangn/gonggu-sync.mjs 가 5분마다 넣는다. 수령 화면에서는 「DG<주문상품 번호>」 */
const DAANGN_SOURCE = 'daangn_gonggu';
export const DAANGN_ID_RE = /^DG[0-9A-Za-z_-]{1,40}$/;
/** 매장에서 예약하고 포스로 미리 결제한 손님 (사장님 2026-12-30 「현장에서 결제했으니 넣어둬」) — 맥6 세션이 webhook_events 에 한 줄 넣는다(열쇠 store:reserve:<id>). 수령 화면에서는 「ST<id>」 */
const STORE_SOURCE = 'store_reserve';
export const STORE_ID_RE = /^ST[0-9A-Za-z_-]{1,40}$/;
const LIVE = ['PAID', 'POS_SENDING', 'POS_OK', 'POS_FAILED'];
const DAY_MS = 86400_000;
/** 이 화면을 쓰기 시작한 날 — 그 전 예약은 수령 기록이 없어 「남은 건」으로 잘못 보이므로 뺀다 */
const START = '2026-12-26';
const keyOf = (id: string) => `jache:pickup:${id}`;
const kstDate = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

export interface ReservationRow {
  id: string;
  orderNumber: string;
  kind: string; // 떡국용 | 전골
  date: string; // yyyy-mm-dd
  dayLabel: string; // 12/30(수)
  when: string; // 12/30(수) 오후 3시
  at: number;
  items: { name: string; qty: number; options: string[] }[];
  requests: string[];
  total: number;
  phoneTail: string;
  pickedAt: string | null;
  source?: 'app' | 'naver' | 'daangn' | 'store';
  /** 매장에서 받을 돈(결제 안 된 당근 주문). 0·없음 = 결제 끝 */
  due?: number;
  /** 「매장 결제로 변경」 상태 (없으면 바꾼 적 없음) */
  payChange?: PayChangeView;
  /** 「매장 결제로 변경」 버튼을 보일 예약 (받는 날 당일 · 미리 결제한 앱·네이버 예약 · 아직 안 받음) */
  canPayChange?: boolean;
}

/** 네이버 예약 한 줄(webhook_events.payload) → 수령 화면 줄. 모양이 이상하면 null (취소·빈 값 포함) */
function naverRow(payload: any, from: string, changed: (id: string) => boolean = () => false): ReservationRow | null {
  const p = payload;
  if (!p || typeof p !== 'object') return null;
  const bookingId = typeof p.bookingId === 'string' || typeof p.bookingId === 'number' ? String(p.bookingId) : '';
  // 매장 결제로 바꾼 예약은 네이버에서 취소(환불)돼도 남긴다
  if (p.status !== 'confirmed' && p.status !== 'completed' && !(p.status === 'cancelled' && changed(`NB${bookingId}`))) return null;
  const date = typeof p.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : '';
  const hour = Number(p.hour);
  if (!bookingId || !NAVER_ID_RE.test(`NB${bookingId}`) || !date || date < from || !Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  const at = Date.parse(`${date}T${String(hour).padStart(2, '0')}:00:00+09:00`);
  if (!Number.isFinite(at)) return null;
  const [, mm, dd] = date.split('-').map(Number);
  const wd = '일월화수목금토'[new Date(`${date}T12:00:00+09:00`).getUTCDay()];
  const dayLabel = `${mm}/${dd}(${wd})`;
  const items = (Array.isArray(p.items) ? p.items : [])
    .filter((l: any) => l && typeof l === 'object')
    .map((l: any) => ({ name: String(l.name ?? ''), qty: Number(l.qty) || 0, options: [] as string[] }));
  return {
    id: `NB${bookingId}`,
    orderNumber: `네이버예약-${String(bookingId).slice(-4)}`, // 받는 날 포스 주문서 번호와 같게
    kind: typeof p.kind === 'string' && p.kind ? p.kind : '떡국용',
    date,
    dayLabel,
    when: reserveLabel({ date, label: dayLabel }, hour),
    at,
    items,
    requests: typeof p.request === 'string' && p.request.trim() ? [p.request.trim()] : [],
    total: Number(p.total) || 0,
    phoneTail: typeof p.phoneTail === 'string' ? p.phoneTail.replace(/\D/g, '').slice(-4) : '',
    pickedAt: null,
    source: 'naver',
  };
}

/** 당근 공동구매 한 줄 → 수령 화면 줄. 받는 시각이 없어 그날 마감까지로 보여 준다. 취소는 null */
function daangnRow(p: any, from: string): ReservationRow | null {
  if (!p || typeof p !== 'object' || (p.status !== 'confirmed' && p.status !== 'completed')) return null;
  const id = `DG${String(p.orderItemId ?? '')}`;
  const date = typeof p.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : '';
  const until = Number(p.untilHour);
  if (!DAANGN_ID_RE.test(id) || !date || date < from || !Number.isInteger(until) || until < 0 || until > 23) return null;
  const [, mm, dd] = date.split('-').map(Number);
  const dayLabel = `${mm}/${dd}(${'일월화수목금토'[new Date(`${date}T12:00:00+09:00`).getUTCDay()]})`;
  const total = Number(p.total) || 0;
  return {
    id,
    orderNumber: '당근',
    kind: '공동구매',
    date,
    dayLabel,
    when: `${reserveLabel({ date, label: dayLabel }, until)}까지`,
    at: Date.parse(`${date}T${String(until).padStart(2, '0')}:00:00+09:00`),
    items: (Array.isArray(p.items) ? p.items : []).map((l: any) => ({ name: String(l?.name ?? ''), qty: Number(l?.qty) || 0, options: [] as string[] })),
    requests: [],
    total,
    phoneTail: String(p.phoneTail ?? '').replace(/\D/g, '').slice(-4),
    pickedAt: p.status === 'completed' ? (typeof p.pickedAt === 'string' ? p.pickedAt : (p.updatedAt ?? null)) : null, // 당근에서 「픽업 완료」를 누른 것
    source: 'daangn',
    due: p.paid === true ? 0 : total,
  };
}

/** 매장에서 예약·결제한 한 줄 → 수령 화면 줄. 취소·모양 이상은 null */
function storeRow(p: any, from: string): ReservationRow | null {
  if (!p || typeof p !== 'object' || p.status !== 'confirmed') return null;
  const id = `ST${String(p.id ?? '')}`;
  const date = typeof p.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : '';
  const hour = Number(p.hour);
  if (!STORE_ID_RE.test(id) || !date || date < from || !Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  const [, mm, dd] = date.split('-').map(Number);
  const dayLabel = `${mm}/${dd}(${'일월화수목금토'[new Date(`${date}T12:00:00+09:00`).getUTCDay()]})`;
  const total = Number(p.total) || 0;
  return {
    id,
    orderNumber: '매장결제',
    kind: typeof p.kind === 'string' && p.kind ? p.kind : '떡국용',
    date,
    dayLabel,
    when: reserveLabel({ date, label: dayLabel }, hour),
    at: Date.parse(`${date}T${String(hour).padStart(2, '0')}:00:00+09:00`),
    items: (Array.isArray(p.items) ? p.items : []).map((l: any) => ({ name: String(l?.name ?? ''), qty: Number(l?.qty) || 0, options: [] as string[] })),
    requests: typeof p.request === 'string' && p.request.trim() ? [p.request.trim()] : [],
    total,
    phoneTail: String(p.phoneTail ?? '').replace(/\D/g, '').slice(-4),
    pickedAt: null,
    source: 'store',
    due: p.paid === true ? 0 : total,
  };
}

/** 어제 받을 예약부터 앞으로 받을 예약까지, 받는 시각 순 */
export async function listReservations(now = Date.now()): Promise<ReservationRow[]> {
  const sb: any = createServerSupabaseClient();
  // 「매장 결제로 변경」 기록 (되돌린 것은 뺀다). 못 읽으면 표시만 빠진다 — 목록은 그대로
  const pc = new Map<string, any>();
  try {
    const { data: ch, error: e5 } = await sb.from('webhook_events').select('idempotency_key, payload').eq('source', PAYCHANGE_SOURCE).order('created_at', { ascending: false }).limit(500);
    if (e5) throw new Error(e5.message);
    const head = payChangeKey('');
    for (const x of (ch ?? []) as any[]) {
      const k = String(x?.idempotency_key ?? '');
      if (k.startsWith(head) && x?.payload && x.payload.state !== 'undone') pc.set(k.slice(head.length), x.payload);
    }
  } catch (e) {
    console.error('[reservations] 결제 변경 기록 조회 실패', e instanceof Error ? e.message : e);
  }
  const COLS = 'id, order_number, pickup, lines, requests, total_amount, phone, status';
  const { data: live, error } = await sb
    .from('jache_orders')
    .select(COLS)
    .eq('is_test', false)
    .like('pickup', 'R%')
    .in('status', LIVE)
    .gte('created_at', new Date(now - 45 * DAY_MS).toISOString())
    .order('created_at', { ascending: true })
    .limit(1000);
  if (error) throw new Error(`예약 조회 실패: ${error.message}`);
  // 매장 결제로 바꿔 앱 결제가 환불(CANCELLED)된 예약 — 손님은 받으러 오므로 목록에 남긴다
  const changedIds = Array.from(pc.keys()).filter((id) => !NAVER_ID_RE.test(id) && !DAANGN_ID_RE.test(id));
  let data: any[] = live ?? [];
  if (changedIds.length) {
    const { data: moved, error: e6 } = await sb.from('jache_orders').select(COLS).eq('is_test', false).like('pickup', 'R%').eq('status', 'CANCELLED').in('id', changedIds);
    if (e6) throw new Error(`예약 조회 실패: ${e6.message}`);
    data = data.concat(moved ?? []);
  }
  const y = kstDate(now - DAY_MS);
  const from = y < START ? START : y;
  const rows: ReservationRow[] = [];
  for (const o of (data ?? []) as any[]) {
    const r = parseReserve(o.pickup);
    if (!r || r.day.date < from) continue;
    rows.push({
      source: 'app',
      id: o.id,
      orderNumber: o.order_number,
      kind: r.event.key === 'tteokguk' ? '떡국용' : '전골',
      date: r.day.date,
      dayLabel: r.day.label,
      when: reserveLabel(r.day, r.hour),
      at: r.at,
      items: (o.lines ?? []).map((l: any) => ({
        name: reserveItemOf(r.event, { id: String(l.itemId), title: l.title })?.name ?? l.title,
        qty: Number(l.qty) || 0,
        options: (l.choices ?? []).map((c: any) => String(c.title ?? '')).filter(Boolean),
      })),
      requests: Array.isArray(o.requests) ? o.requests.map(String) : [],
      total: o.total_amount,
      phoneTail: String(o.phone ?? '').replace(/\D/g, '').slice(-4),
      pickedAt: null,
      payChange: payChangeView(pc.get(o.id), now, o.status === 'CANCELLED') ?? undefined,
    });
  }
  try {
    const { data: nv, error: e3 } = await sb.from('webhook_events').select('payload').eq('source', NAVER_SOURCE).order('created_at', { ascending: false }).limit(500);
    if (e3) throw new Error(e3.message);
    const seen = new Set<string>();
    for (const x of (nv ?? []) as any[]) {
      const row = naverRow(x?.payload, from, (id) => pc.has(id));
      if (row && !seen.has(row.id)) {
        seen.add(row.id);
        row.payChange = payChangeView(pc.get(row.id), now) ?? undefined;
        rows.push(row);
      }
    }
  } catch (e) {
    console.error('[reservations] 네이버 예약 조회 실패', e instanceof Error ? e.message : e);
  }
  try {
    const { data: dg, error: e4 } = await sb.from('webhook_events').select('payload').eq('source', DAANGN_SOURCE).order('created_at', { ascending: false }).limit(500);
    if (e4) throw new Error(e4.message);
    for (const x of (dg ?? []) as any[]) {
      const row = daangnRow(x?.payload, from);
      if (row) rows.push(row);
    }
  } catch (e) {
    console.error('[reservations] 당근 주문 조회 실패', e instanceof Error ? e.message : e);
  }
  try {
    const { data: st, error: e7 } = await sb.from('webhook_events').select('payload').eq('source', STORE_SOURCE).order('created_at', { ascending: false }).limit(200);
    if (e7) throw new Error(e7.message);
    for (const x of (st ?? []) as any[]) {
      const row = storeRow(x?.payload, from);
      if (row) rows.push(row);
    }
  } catch (e) {
    console.error('[reservations] 매장 예약 조회 실패', e instanceof Error ? e.message : e);
  }
  if (rows.length) {
    const { data: ev, error: e2 } = await sb.from('webhook_events').select('idempotency_key, payload').eq('source', SOURCE).in('idempotency_key', rows.map((x) => keyOf(x.id)));
    if (e2) throw new Error(`수령 기록 조회 실패: ${e2.message}`);
    const by = new Map<string, any>((ev ?? []).map((x: any) => [x.idempotency_key, x.payload]));
    for (const x of rows) {
      const p = by.get(keyOf(x.id));
      if (p?.state === 'picked') x.pickedAt = p.at ?? null;
    }
  }
  const today = kstDate(now);
  for (const x of rows) {
    // 앱 환불이 실패한 예약은 다시 누를 수 있다(토스 취소는 같은 열쇠로 한 번만 된다). 네이버 실패는 사람이 본다
    const hasChange = !!x.payChange && !(x.source === 'app' && x.payChange.state === 'failed');
    x.canPayChange = payChangeBlock({ source: x.source, date: x.date, total: x.total, pickedAt: x.pickedAt, hasChange }, today) === null;
  }
  return rows.sort((a, b) => a.at - b.at || a.orderNumber.localeCompare(b.orderNumber));
}

/** 수령 완료(picked) / 되돌리기. 살아 있는 예약만 */
export async function setReservationPicked(id: string, picked: boolean): Promise<{ ok: true; pickedAt: string | null } | { ok: false; error: string }> {
  const sb: any = createServerSupabaseClient();
  if (NAVER_ID_RE.test(id)) {
    const { data: nv, error: e0 } = await sb.from('webhook_events').select('payload').eq('source', NAVER_SOURCE).eq('idempotency_key', `naver:reserve:${id.slice(2)}`).maybeSingle();
    if (e0) throw new Error(`네이버 예약 조회 실패: ${e0.message}`);
    const st = nv?.payload?.status;
    if (!nv || (st !== 'confirmed' && st !== 'completed' && !(st === 'cancelled' && (await hasPayChange(sb, id))))) return { ok: false, error: '예약을 찾을 수 없어요' };
    return writePicked(sb, id, picked);
  }
  if (DAANGN_ID_RE.test(id)) {
    const { data: dg, error: e0 } = await sb.from('webhook_events').select('payload').eq('source', DAANGN_SOURCE).eq('idempotency_key', `daangn:order:${id.slice(2)}`).maybeSingle();
    if (e0) throw new Error(`당근 주문 조회 실패: ${e0.message}`);
    if (!dg) return { ok: false, error: '주문을 찾을 수 없어요' };
    if (dg.payload?.status === 'cancelled') return { ok: false, error: '취소된 주문이에요' };
    if (dg.payload?.status === 'completed' && !picked) return { ok: false, error: '당근에서 픽업 완료된 주문이에요. 당근 앱에서 되돌려 주세요' };
    return writePicked(sb, id, picked);
  }
  if (STORE_ID_RE.test(id)) {
    const { data: st, error: e0 } = await sb.from('webhook_events').select('payload').eq('source', STORE_SOURCE).eq('idempotency_key', `store:reserve:${id.slice(2)}`).maybeSingle();
    if (e0) throw new Error(`매장 예약 조회 실패: ${e0.message}`);
    if (!st || st.payload?.status !== 'confirmed') return { ok: false, error: '예약을 찾을 수 없어요' };
    return writePicked(sb, id, picked);
  }
  const { data: o, error } = await sb.from('jache_orders').select('id, status, pickup').eq('id', id).eq('is_test', false).maybeSingle();
  if (error) throw new Error(`예약 조회 실패: ${error.message}`);
  if (!o || !parseReserve(o.pickup)) return { ok: false, error: '예약을 찾을 수 없어요' };
  if (!LIVE.includes(o.status) && !(o.status === 'CANCELLED' && (await hasPayChange(sb, id)))) return { ok: false, error: '취소된 예약이에요' };
  return writePicked(sb, id, picked);
}

/** 매장 결제로 바꾼 예약인가 (되돌린 기록은 아님) */
async function hasPayChange(sb: any, id: string): Promise<boolean> {
  const { data, error } = await sb.from('webhook_events').select('payload').eq('source', PAYCHANGE_SOURCE).eq('idempotency_key', payChangeKey(id)).maybeSingle();
  if (error) throw new Error(`결제 변경 기록 조회 실패: ${error.message}`);
  return !!data?.payload && data.payload.state !== 'undone';
}

async function writePicked(sb: any, id: string, picked: boolean): Promise<{ ok: true; pickedAt: string | null }> {
  const at = new Date().toISOString();
  const { error: e2 } = await sb
    .from('webhook_events')
    .upsert({ idempotency_key: keyOf(id), source: SOURCE, payload: { state: picked ? 'picked' : 'undone', at }, processed_at: at }, { onConflict: 'idempotency_key' });
  if (e2) throw new Error(`수령 기록 실패: ${e2.message}`);
  return { ok: true, pickedAt: picked ? at : null };
}
