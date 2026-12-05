'use client';

import { useEffect, useState } from 'react';
import { markChoiceFreeSoldOut } from '@/lib/jache/discounts';

/** 한정 행사 남은 개수 {규칙id: n}. 받으면 다 나간 행사는 화면 계산에서도 끈다(markChoiceFreeSoldOut). 못 받으면 null */
export function useEventLeft(): Record<string, number> | null {
  const [left, setLeft] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    let off = false;
    fetch('/api/menu/event', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (off || !d?.left) return;
        for (const [id, n] of Object.entries(d.left as Record<string, number>)) markChoiceFreeSoldOut(id, n <= 0);
        setLeft(d.left);
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, []);
  return left;
}
