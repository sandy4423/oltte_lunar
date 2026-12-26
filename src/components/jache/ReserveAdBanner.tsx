'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { RESERVE_EVENTS, reserveDays, type ReserveKey } from '@/lib/jache/reserve';

/**
 * 예약 광고 띠 — 주문 화면 맨 위에서 예약 화면으로 보낸다
 * (사장님 2026-12-26 「전골세트 (자체앱) 주문화면 상단에는 떡국용만두 예약주문 광고 띄우고」).
 * 글은 reserve.ts 의 예약 설정에서 만든다(제목·받는 날). 예약이 끝나면(closesAt·받는 날 지남) 저절로 사라진다.
 * 사진: 추석(2026-09-22) 떡국용 만두 판매 때 사장님이 올린 9알 포장 사진(반반 = 고기 5 + 김치 4).
 *   장부앱 저장소 uploads/campaign/tteokguk26/… 에서 가져옴 (사장님 12-26 「이전에 추석때 명절떡국용으로 쓴 사진들 있을거야 찾아서 가져와」).
 *   포스에 등록된 떡국용 사진 3장은 개편 전 8알 사진이라 쓰지 않는다 (사장님 12-26 「저건 예전거야 (개편전) 지금은 9알」).
 */
const IMG: Partial<Record<ReserveKey, string>> = { tteokguk: '/jache/tteokguk-9.jpg' };

export function ReserveAdBanner({ eventKey = 'tteokguk', className = '' }: { eventKey?: ReserveKey; className?: string }) {
  const ev = RESERVE_EVENTS[eventKey];
  const [on, setOn] = useState(false);
  useEffect(() => setOn(reserveDays(ev).length > 0), [ev]);
  if (!on) return null;
  const img = IMG[eventKey];
  return (
    <Link
      href={ev.path}
      className={`flex h-20 items-center gap-3 rounded-2xl border border-orange-200 bg-orange-50 p-2 pr-3 transition active:scale-[0.99] ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {img && <img src={img} alt="" className="h-16 w-16 shrink-0 rounded-xl bg-orange-100 object-cover" />}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[16px] font-bold tracking-tight text-zinc-900">{ev.title}</span>
        <span className="truncate text-[13px] text-zinc-600">{ev.days.map((d) => d.label).join(' · ')} 수령</span>
      </span>
      <span className="flex h-9 shrink-0 items-center gap-0.5 rounded-full bg-brand-dark pl-3 pr-2 text-[13px] font-bold text-white">
        예약
        <ChevronRight className="h-4 w-4" strokeWidth={2.5} aria-hidden />
      </span>
    </Link>
  );
}
