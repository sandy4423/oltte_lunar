'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { RESERVE_EVENTS, reserveDays } from '@/lib/jache/reserve';
import { TTEOKGUK_DEAL_MIN_TOTAL, TTEOKGUK_DEAL_PERCENT, markPopupSeen, popupSeen } from '@/lib/jache/tteokgukDeal';
import { won } from '@/lib/jache/cart';

/**
 * 주문 완료 화면 팝업 — 떡국용 예약 (사장님 2026-12-26, 12-29 부터 「3만원 이상 10%」, 규칙 tteokgukDeal.ts).
 * 보일지는 완료 화면(서버)이 정한다(결제 끝남 · 떡국 예약 아님 · 예약 받는 중). 여기선 주문마다 한 번만(닫거나 누르면 기억).
 * 사진: 9알 포장 사진(ReserveAdBanner 와 같은 것). 포스에 등록된 떡국용 사진은 개편 전 8알이라 쓰지 않는다.
 */
export function TteokgukDealPopup({ orderId }: { orderId: string }) {
  const ev = RESERVE_EVENTS.tteokguk;
  const [days, setDays] = useState<string | null>(null);
  useEffect(() => {
    const d = reserveDays(ev);
    if (d.length === 0 || popupSeen(orderId)) return;
    setDays(d.map((x) => x.label).join(' · '));
  }, [ev, orderId]);
  if (!days) return null;
  const close = () => {
    markPopupSeen(orderId);
    setDays(null);
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={ev.title}>
      <button aria-label="닫기" className="absolute inset-0 bg-zinc-900/40" onClick={close} />
      <div className="relative w-full overflow-hidden rounded-t-3xl bg-white px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 shadow-2xl sm:max-w-md sm:rounded-3xl">
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/jache/tteokguk-9.jpg" alt="" className="h-24 w-24 shrink-0 rounded-2xl bg-orange-100 object-cover" />
          <div className="min-w-0">
            <p className="text-[20px] font-extrabold leading-tight tracking-tight text-zinc-900">{ev.title}</p>
            <p className="mt-1.5 text-[15px] font-bold text-brand-dark">
              {won(TTEOKGUK_DEAL_MIN_TOTAL)} 이상 {TTEOKGUK_DEAL_PERCENT}% 할인
            </p>
            <p className="mt-1 text-[13px] text-zinc-500">{days} 수령</p>
          </div>
        </div>
        <Link
          href={ev.path}
          onClick={() => markPopupSeen(orderId)}
          className="mt-5 flex h-14 w-full items-center justify-center rounded-2xl bg-brand-dark text-base font-bold text-white transition active:scale-[0.99]"
        >
          예약하기
        </Link>
        <button onClick={close} className="mt-2 flex h-12 w-full items-center justify-center rounded-2xl text-[15px] font-semibold text-zinc-500 active:bg-zinc-100">
          닫기
        </button>
      </div>
    </div>
  );
}
