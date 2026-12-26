'use client';

import { useEffect, useState } from 'react';
import { getDealSource } from '@/lib/jache/tteokgukDeal';

/**
 * 이 탭에 기억된 출처 주문(완료 화면 팝업 링크 ?a=)이 지금 떡국 예약 특가 자격을 주는가.
 * 서버에 물어 ok 일 때만 출처 id 를 돌려준다. 모르거나 실패하면 null (화면은 특가를 안 그리고, 주문에도 안 보낸다).
 * refreshKey 가 바뀌면 다시 묻는다 (주소에서 막 기억한 직후 등).
 */
export function useTteokgukDeal(enabled: boolean, refreshKey: unknown = null): string | null {
  const [source, setSource] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return setSource(null);
    const a = getDealSource();
    if (!a) return setSource(null);
    let off = false;
    fetch(`/api/menu/reserve/deal?a=${encodeURIComponent(a)}`, { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => !off && setSource(d?.ok === true ? a : null))
      .catch(() => !off && setSource(null));
    return () => {
      off = true;
    };
  }, [enabled, refreshKey]);
  return source;
}
