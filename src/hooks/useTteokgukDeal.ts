'use client';

import { useEffect, useState } from 'react';
import { getDealSource, type DealPrior } from '@/lib/jache/tteokgukDeal';

/**
 * 이 탭에 기억된 먼저 한 떡국용 예약(문자 링크 ?a=)과 합산할 금액.
 * 서버에 물어 ok 일 때만 돌려준다. 모르거나 실패하면 null (화면은 이번 주문만으로 계산하고, 서버에도 안 보낸다).
 * refreshKey 가 바뀌면 다시 묻는다 (주소에서 막 기억한 직후 등).
 */
export function useTteokgukDeal(enabled: boolean, refreshKey: unknown = null): DealPrior | null {
  const [prior, setPrior] = useState<DealPrior | null>(null);
  useEffect(() => {
    if (!enabled) return setPrior(null);
    const a = getDealSource();
    if (!a) return setPrior(null);
    let off = false;
    fetch(`/api/menu/reserve/deal?a=${encodeURIComponent(a)}`, { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => !off && setPrior(d?.ok === true ? { id: a, base: Number(d.base) || 0, credit: Number(d.credit) || 0 } : null))
      .catch(() => !off && setPrior(null));
    return () => {
      off = true;
    };
  }, [enabled, refreshKey]);
  return prior;
}
