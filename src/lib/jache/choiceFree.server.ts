/**
 * 선택지 무료 행사의 오늘 사용량 (서버 전용) — 한정 수량(limitUnits) 계산용.
 * 오늘(KST) 결제된(PAID·POS_*) 운영 주문에서 그 행사 할인이 붙은 줄의 개수를 더한다. 시험 모드는 0.
 * 조회가 실패하면 null — 부르는 쪽이 한정 수량을 다 쓴 것으로 본다(약속보다 더 주지 않게).
 */
import { createServerSupabaseClient } from '@/lib/supabase';
import { CHOICE_FREE_RULES } from './discounts';
import { isTestMode } from './config.server';

const PAID = ['PAID', 'POS_SENDING', 'POS_OK', 'POS_FAILED'];

function kstDate(d = new Date()): string {
  return new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
}

export async function choiceFreeUsedToday(): Promise<Record<string, number> | null> {
  const rules = CHOICE_FREE_RULES.filter((r) => r.limitUnits != null);
  const out: Record<string, number> = {};
  for (const r of rules) out[r.id] = 0;
  if (!rules.length || isTestMode()) return out;
  try {
    const { data, error } = await (createServerSupabaseClient() as any)
      .from('jache_orders')
      .select('lines')
      .eq('order_date', kstDate())
      .eq('is_test', false)
      .in('status', PAID);
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as { lines: { qty: number; discounts?: { title: string }[] }[] }[]) {
      for (const l of row.lines ?? []) for (const r of rules) if (l.discounts?.some((d) => d.title === r.title)) out[r.id] += Number(l.qty) || 0;
    }
    return out;
  } catch (e) {
    console.error('[jache] 행사 사용량 조회 실패', e instanceof Error ? e.message : e);
    return null;
  }
}

/** 남은 개수 (조회 실패면 0) */
export async function choiceFreeLeft(): Promise<Record<string, number>> {
  const used = await choiceFreeUsedToday();
  const out: Record<string, number> = {};
  for (const r of CHOICE_FREE_RULES) if (r.limitUnits != null) out[r.id] = used ? Math.max(0, r.limitUnits - (used[r.id] ?? 0)) : 0;
  return out;
}
