/** 예약 남은 개수 (서버 전용). 결제된 예약 주문의 수량을 날짜별·상품별로 센다. 조회 실패면 0 — 약속한 수량보다 더 받지 않게 */
import { createServerSupabaseClient } from '@/lib/supabase';
import { isTestMode } from './config.server';
import type { ReserveEvent, ReserveLeft } from './reserve';

const PAID = ['PAID', 'POS_SENDING', 'POS_OK', 'POS_FAILED'];

export async function reserveLeft(ev: ReserveEvent): Promise<ReserveLeft> {
  const days: Record<string, number> = Object.fromEntries(ev.days.filter((d) => d.limit != null).map((d) => [d.date, d.limit!]));
  const items: Record<string, number> = Object.fromEntries(ev.items.filter((i) => i.limit != null).map((i) => [i.id, i.limit!]));
  if (isTestMode()) return { days, items };
  try {
    const { data, error } = await (createServerSupabaseClient() as any).from('jache_orders').select('pickup, lines').eq('is_test', false).like('pickup', `R${ev.code}20%`).in('status', PAID);
    if (error) throw new Error(error.message);
    const ids = new Set(ev.items.map((i) => i.id));
    for (const row of (data ?? []) as { pickup: string; lines: { itemId: string; qty: number }[] }[]) {
      const date = row.pickup.slice(2, 12);
      for (const l of row.lines ?? []) {
        if (!ids.has(l.itemId)) continue;
        const q = Number(l.qty) || 0;
        if (date in days) days[date] -= q;
        if (l.itemId in items) items[l.itemId] -= q;
      }
    }
    for (const k of Object.keys(days)) days[k] = Math.max(0, days[k]);
    for (const k of Object.keys(items)) items[k] = Math.max(0, items[k]);
    return { days, items };
  } catch (e) {
    console.error('[jache] 예약 수량 조회 실패', e instanceof Error ? e.message : e);
    return { days: Object.fromEntries(Object.keys(days).map((k) => [k, 0])), items: Object.fromEntries(Object.keys(items).map((k) => [k, 0])) };
  }
}
