/**
 * 만두 수령 화면(/admin)에 보여 줄 자체앱 예약(떡국용·전골) 목록과 「수령 완료」 기록 — 서버 전용.
 * 사장님 2026-12-26 「받는날 주문서도 나오지만, 우리 만두 수령시스템(크롬)에서 확인 및 처리하는것도 알려줘야지」
 *  - 예약은 jache_orders(pickup 이 R…), 수령 화면이 보던 것은 orders 표라 그동안 하나도 안 떴다.
 *  - 수령 기록은 새 칸 없이 webhook_events 한 줄(source jache_pickup, 열쇠 jache:pickup:<주문 id>).
 *    되돌리면 줄을 지우지 않고 state 만 undone 으로 바꾼다.
 *  - 여기서는 손님에게 아무것도 보내지 않고, 포스 주문·결제도 건드리지 않는다.
 *  - 전화번호는 뒷자리 4개만 내보낸다.
 */
import { createServerSupabaseClient } from '@/lib/supabase';
import { parseReserve, reserveItemOf, reserveLabel } from './reserve';

const SOURCE = 'jache_pickup';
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
}

/** 어제 받을 예약부터 앞으로 받을 예약까지, 받는 시각 순 */
export async function listReservations(now = Date.now()): Promise<ReservationRow[]> {
  const sb: any = createServerSupabaseClient();
  const { data, error } = await sb
    .from('jache_orders')
    .select('id, order_number, pickup, lines, requests, total_amount, phone')
    .eq('is_test', false)
    .like('pickup', 'R%')
    .in('status', LIVE)
    .gte('created_at', new Date(now - 45 * DAY_MS).toISOString())
    .order('created_at', { ascending: true })
    .limit(1000);
  if (error) throw new Error(`예약 조회 실패: ${error.message}`);
  const y = kstDate(now - DAY_MS);
  const from = y < START ? START : y;
  const rows: ReservationRow[] = [];
  for (const o of (data ?? []) as any[]) {
    const r = parseReserve(o.pickup);
    if (!r || r.day.date < from) continue;
    rows.push({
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
    });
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
  return rows.sort((a, b) => a.at - b.at || a.orderNumber.localeCompare(b.orderNumber));
}

/** 수령 완료(picked) / 되돌리기. 살아 있는 예약만 */
export async function setReservationPicked(id: string, picked: boolean): Promise<{ ok: true; pickedAt: string | null } | { ok: false; error: string }> {
  const sb: any = createServerSupabaseClient();
  const { data: o, error } = await sb.from('jache_orders').select('id, status, pickup').eq('id', id).eq('is_test', false).maybeSingle();
  if (error) throw new Error(`예약 조회 실패: ${error.message}`);
  if (!o || !parseReserve(o.pickup)) return { ok: false, error: '예약을 찾을 수 없어요' };
  if (!LIVE.includes(o.status)) return { ok: false, error: '취소된 예약이에요' };
  const at = new Date().toISOString();
  const { error: e2 } = await sb
    .from('webhook_events')
    .upsert({ idempotency_key: keyOf(id), source: SOURCE, payload: { state: picked ? 'picked' : 'undone', at }, processed_at: at }, { onConflict: 'idempotency_key' });
  if (e2) throw new Error(`수령 기록 실패: ${e2.message}`);
  return { ok: true, pickedAt: picked ? at : null };
}
