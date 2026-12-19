/**
 * 자체앱 전용 상품의 한정 수량 (layout.ts JACHE_ONLY 의 limit) — 서버 전용.
 * 사장님 2026-12-16 「비 올때 만두 전골 세트 … 오늘 하루만 10세트 한정」.
 * 오늘(KST) 결제된 운영 주문에서 그 상품 줄의 수량을 더한다. 다 나가면 메뉴판·주문 확정 모두 품절로 본다.
 * 조회 실패면 null — 부르는 쪽이 다 나간 것으로 본다(약속한 수량보다 더 팔지 않게).
 */
import { createServerSupabaseClient } from '@/lib/supabase';
import { JACHE_ONLY, jacheOnlyState } from './layout';
import { isTestMode } from './config.server';
import type { MenuCategory } from './types';

const PAID = ['PAID', 'POS_SENDING', 'POS_OK', 'POS_FAILED'];

function kstDate(d = new Date()): string {
  return new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
}

/** 한정 수량이 걸린(기간 안) 상품 이름 → 남은 개수. 조회 실패면 0 */
export async function jacheLimitLeft(now: Date = new Date()): Promise<Map<string, number>> {
  const rules = JACHE_ONLY.filter((r) => r.limit != null && jacheOnlyState(r.title, now) === 'open');
  const left = new Map<string, number>();
  if (!rules.length) return left;
  const used = new Map<string, number>(rules.map((r) => [r.title, 0]));
  if (!isTestMode()) {
    try {
      const { data, error } = await (createServerSupabaseClient() as any)
        .from('jache_orders')
        .select('lines')
        .eq('order_date', kstDate(now))
        .eq('is_test', false)
        .in('status', PAID);
      if (error) throw new Error(error.message);
      for (const row of (data ?? []) as { lines: { title: string; qty: number }[] }[]) {
        for (const l of row.lines ?? []) if (used.has(l.title)) used.set(l.title, used.get(l.title)! + (Number(l.qty) || 0));
      }
    } catch (e) {
      console.error('[jache] 한정 수량 조회 실패', e instanceof Error ? e.message : e);
      for (const r of rules) left.set(r.title, 0);
      return left;
    }
  }
  for (const r of rules) left.set(r.title, Math.max(0, r.limit! - used.get(r.title)!));
  return left;
}

/** 메뉴판에 반영 — 다 나가면 품절, 남았으면 설명 끝에 남은 개수 */
export function applyJacheLimits(menu: MenuCategory[], left: Map<string, number>): MenuCategory[] {
  if (!left.size) return menu;
  return menu.map((c) => ({
    ...c,
    items: c.items.map((it) => {
      if (!left.has(it.title)) return it;
      const n = left.get(it.title)!;
      const rule = JACHE_ONLY.find((r) => r.title === it.title);
      const limit = rule?.limit ?? n;
      // 보이는 수(shown)가 있으면 손님에겐 그 수 기준으로 보이고, 실제로는 limit 까지 판다
      const total = rule?.shown ?? limit;
      const shownLeft = rule?.shown != null ? Math.max(1, rule.shown - (limit - n)) : n;
      return n <= 0
        ? { ...it, soldOut: true }
        : { ...it, description: `${it.description ? it.description + ' · ' : ''}오늘 ${total}세트 한정 · ${shownLeft}세트 남았어요` };
    }),
  }));
}
