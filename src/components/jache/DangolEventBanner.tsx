'use client';

import { useEffect, useState } from 'react';
import { Crown, Plus } from 'lucide-react';
import type { MenuItem } from '@/lib/jache/types';
import { won } from '@/lib/jache/cart';
import { CHOICE_FREE_RULES } from '@/lib/jache/discounts';

/**
 * 단골 전용 행사 띠 — 메뉴 화면 맨 위 (사장님 12-05 「자체 앱 상단에 해당 이벤트가 단골 전용으로 진행된다는 거를 본인들이 VIP 느낌을 받게끔」).
 * 자체앱을 아는 손님 = 단골톡방 손님이라 할인은 모든 자체앱 주문에 걸고, 화면에서만 「단골톡방 전용」으로 알린다.
 * 행사 기간(CHOICE_FREE_RULES 의 start~end) 밖이면 안 보인다 — 끝나면 저절로 사라짐.
 */
const EVENT_ID = 'jeongol-kalguksu-1205';

/** items = 메뉴판 전체 상품(행사 전골을 여기서 찾는다), onPick = 그 전골 담기 창 열기 */
export function DangolEventBanner({ className = '', items = [], onPick, left }: { className?: string; items?: MenuItem[]; onPick?: (item: MenuItem) => void; left?: Record<string, number> | null }) {
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  const rule = CHOICE_FREE_RULES.find((x) => x.id === EVENT_ID);
  const picks = rule ? items.filter((it) => !it.soldOut && (rule.itemIds.includes(it.id) || rule.itemTitles.includes(it.title))) : [];
  useEffect(() => {
    const r = CHOICE_FREE_RULES.find((x) => x.id === EVENT_ID);
    if (!r) return;
    const t = Date.now();
    setOn(t >= Date.parse(r.start) && t < Date.parse(r.end));
  }, []);
  if (!on) return null;
  const n = left?.[EVENT_ID];
  const gone = n != null && n <= 0;
  return (
    <div className={`relative overflow-hidden rounded-2xl bg-zinc-900 px-4 py-3.5 text-white shadow-[0_8px_24px_-12px_rgba(24,24,27,0.6)] ${className}`}>
      <div className="pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full bg-amber-300/15 blur-2xl" />
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-2 py-0.5 text-[11px] font-bold text-zinc-900">
        <Crown className="h-3.5 w-3.5" strokeWidth={2.5} />
        단골톡방 전용
      </span>
      <p className="mt-2 text-[17px] font-bold leading-snug tracking-tight">오늘만, 전골 1개당 칼국수 사리 무료</p>
      <p className="mt-0.5 text-[13px] text-zinc-300">
        {gone ? '오늘 준비한 20그릇이 모두 나갔어요' : <>칼국수 사리가 자동으로 담겨요 · {n != null ? <b className="font-bold text-amber-300">남은 {n}그릇</b> : '20그릇 한정'}</>}
      </p>
      {!gone && onPick && picks.length > 0 &&
        (open ? (
          <div className="mt-3 grid grid-cols-2 gap-2">
            {picks.map((it) => (
              <button
                key={it.id}
                type="button"
                onClick={() => onPick(it)}
                className="flex min-h-[56px] flex-col items-start justify-center rounded-xl bg-white px-3 py-2 text-left text-zinc-900 transition active:scale-[0.98]"
              >
                <span className="text-[15px] font-bold leading-tight">{it.title.replace(/\s*\(비조리\)/, '')}</span>
                <span className="text-[13px] text-zinc-500">{won(it.price)}</span>
              </button>
            ))}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="mt-3 flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-amber-300 text-[15px] font-bold text-zinc-900 transition active:scale-[0.98]"
          >
            <Plus className="h-5 w-5" strokeWidth={2.5} />
            전골 담기
          </button>
        ))}
    </div>
  );
}
