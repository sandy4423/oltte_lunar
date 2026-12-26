'use client';

import { useEffect, useState } from 'react';
import type { ReserveKey } from '@/lib/jache/reserve';

const POLL_MS = 20_000;

/**
 * 「지금 N명 보는 중 · 오늘 N명 방문」 한 줄 (사장님 2026-12-26). 숫자는 /api/menu/reserve/live 의 실제 기록.
 * 과일 화면(LiveNow)과 같게: 0 인 쪽은 빼고, 둘 다 0 이거나 불러오지 못하면 아무것도 그리지 않는다. 탭이 숨겨져 있으면 부르지 않는다.
 */
export function ReserveLive({ eventKey, variant = 'line' }: { eventKey: ReserveKey | 'menu'; variant?: 'line' | 'stack' }) {
  const [n, setN] = useState(0);
  const [today, setToday] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const r = await fetch(`/api/menu/reserve/live?e=${eventKey}`, { cache: 'no-store' });
        const d = await r.json();
        if (alive && typeof d?.now === 'number') setN(d.now);
        if (alive && typeof d?.today === 'number') setToday(d.today);
      } catch { /* 숫자 없이 둔다 */ }
    };
    load();
    const t = setInterval(load, POLL_MS);
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { alive = false; clearInterval(t); document.removeEventListener('visibilitychange', onVis); };
  }, [eventKey]);

  if (n < 1 && today < 1) return null;
  // 주문 화면 제목 오른쪽: 두 줄, 오른쪽 정렬
  if (variant === 'stack') {
    return (
      <div className="shrink-0 pb-1 text-right text-[13px] leading-snug text-zinc-500" aria-live="polite">
        {n >= 1 && (
          <p className="flex items-center justify-end gap-1.5">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-dark" aria-hidden="true" />
            <span>지금 <b className="font-bold tabular-nums text-brand-dark">{n}명</b> 보는 중</span>
          </p>
        )}
        {today >= 1 && <p>오늘 <b className="font-bold tabular-nums text-zinc-700">{today}명</b> 방문</p>}
      </div>
    );
  }
  return (
    <p className="mb-4 flex items-center gap-2 text-[13px] text-zinc-500" aria-live="polite">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-dark" aria-hidden="true" />
      <span>
        {n >= 1 && <><b className="font-bold tabular-nums text-brand-dark">지금 {n}명</b> 보는 중</>}
        {n >= 1 && today >= 1 && ' · '}
        {today >= 1 && <>오늘 <b className="font-bold tabular-nums text-zinc-700">{today}명</b> 방문</>}
      </span>
    </p>
  );
}
