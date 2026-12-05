'use client';

import { useEffect, useState } from 'react';
import { Crown } from 'lucide-react';
import { CHOICE_FREE_RULES } from '@/lib/jache/discounts';

/**
 * 단골 전용 행사 띠 — 메뉴 화면 맨 위 (사장님 12-05 「자체 앱 상단에 해당 이벤트가 단골 전용으로 진행된다는 거를 본인들이 VIP 느낌을 받게끔」).
 * 자체앱을 아는 손님 = 단골톡방 손님이라 할인은 모든 자체앱 주문에 걸고, 화면에서만 「단골톡방 전용」으로 알린다.
 * 행사 기간(CHOICE_FREE_RULES 의 start~end) 밖이면 안 보인다 — 끝나면 저절로 사라짐.
 */
const EVENT_ID = 'jeongol-kalguksu-1205';

export function DangolEventBanner({ className = '' }: { className?: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const r = CHOICE_FREE_RULES.find((x) => x.id === EVENT_ID);
    if (!r) return;
    const t = Date.now();
    setOn(t >= Date.parse(r.start) && t < Date.parse(r.end));
  }, []);
  if (!on) return null;
  return (
    <div className={`relative overflow-hidden rounded-2xl bg-zinc-900 px-4 py-3.5 text-white shadow-[0_8px_24px_-12px_rgba(24,24,27,0.6)] ${className}`}>
      <div className="pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full bg-amber-300/15 blur-2xl" />
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-2 py-0.5 text-[11px] font-bold text-zinc-900">
        <Crown className="h-3.5 w-3.5" strokeWidth={2.5} />
        단골톡방 전용
      </span>
      <p className="mt-2 text-[17px] font-bold leading-snug tracking-tight">오늘만, 전골 1개당 칼국수 사리 무료</p>
      <p className="mt-0.5 text-[13px] text-zinc-300">전골 담을 때 칼국수 사리 선택 · 오늘 밤 12시까지</p>
    </div>
  );
}
