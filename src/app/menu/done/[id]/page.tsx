import Link from 'next/link';
import { BingsuBanner } from '@/components/jache/BingsuBanner';
import { notFound } from 'next/navigation';
import { orderStore, verifyOrderTokenFor, isOrderId } from '@/lib/jache/orderStore.server';
import { won } from '@/lib/jache/cart';
import { SecondOrderLine } from '@/components/jache/SecondOrderLine';
import { paidCountForPhone, secondOrderForPhone } from '@/lib/jache/secondOrder.server';
import { ThirdGiftLine } from '@/components/jache/ThirdGiftLine';
import { thirdGiftWindowOpen } from '@/lib/jache/gift';
import { RESERVE_EVENTS, parseReserve, reserveDays } from '@/lib/jache/reserve';
import { TteokgukDealPopup } from '@/components/jache/TteokgukDealPopup';
import { validDealSource } from '@/lib/jache/tteokgukDeal.server';

export const dynamic = 'force-dynamic';

const FONT = { fontFamily: '"Pretendard Variable", Pretendard, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif' };

export default async function DonePage({ params, searchParams }: { params: { id: string }; searchParams: { t?: string } }) {
  const id = decodeURIComponent(params.id);
  if (!isOrderId(id) || !verifyOrderTokenFor(id, searchParams.t)) notFound();
  const o = await orderStore().get(id);
  if (!o || o.status === 'PENDING') notFound();

  // 취소 알림톡 버튼이 이 화면으로 온다 → 404 대신 「취소·환불」 상태를 보여 준다 (결제 전 취소면 환불 줄 없음)
  const cancelled = o.status === 'CANCELLED';
  const refunded = cancelled && !!o.paidAt;
  // 첫 주문이면 다음 주문 할인 안내 (이 주문 포함 결제된 주문이 정확히 1건이고 아직 안 쓴 번호)
  const nextSecond = cancelled ? null : await secondOrderForPhone(o.phone, o.test);
  // 결제된 주문이 1·2건이면 「3번째 주문엔 제로식혜」 안내 (맥15 #he917 「손님 주문 유도」)
  const paidN = cancelled || !thirdGiftWindowOpen() ? null : await paidCountForPhone(o.phone, o.test);
  const nextThird = paidN === 1 || paidN === 2;
  const sent = o.status === 'POS_OK';
  // 밤·쉬는 날에도 받는 예약(떡국용): 결제되면 예약은 끝난 것 — 포스 주문서는 가게가 열리면 나간다. 「확인 중·늦어지고 있어요」를 띄우지 않는다
  const rsvAnytime = !!parseReserve(o.pickup)?.event.anytime;
  const booked = rsvAnytime && (sent || o.status === 'PAID' || o.status === 'POS_SENDING');
  // 떡국용 예약을 받는 동안엔 빙수 배너 자리에 떡국용 예약 버튼 (사장님 12-24). 떡국용을 방금 예약한 손님에겐 빙수 배너 그대로
  const tteokguk = RESERVE_EVENTS.tteokguk;
  const showTteokguk = reserveDays(tteokguk).length > 0 && parseReserve(o.pickup)?.event.key !== 'tteokguk';
  const shortNo = o.orderNumber.replace(/^테스트-/, '');
  // 떡국 예약 특가 팝업 (사장님 12-26): 예약 받는 중 · 이 주문이 결제 끝남(포스 실패 제외) · 24시간 안 · 떡국 예약 아님 · 이 주문 링크로 아직 안 씀 — 서버가 판정 (tteokgukDeal.ts)
  const dealPopup = showTteokguk && ['PAID', 'POS_SENDING', 'POS_OK'].includes(o.status) && (await validDealSource(o.id, o.test)) === o.id;
  // 주문 전체 할인(2번째 주문 할인·떡국 예약 특가)은 이름을 붙여 한 줄씩
  const orderDiscounts = new Map<string, number>();
  for (const l of o.lines) if (l.orderDiscount) orderDiscounts.set(l.orderDiscount.title, (orderDiscounts.get(l.orderDiscount.title) ?? 0) + l.orderDiscount.amount);

  return (
    <main className="min-h-dvh bg-[#FBFAF7] pb-16 text-zinc-900" style={FONT}>
      <div className="mx-auto max-w-xl px-5">
        <section className="pb-8 pt-14 text-center">
          {o.test && <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">시험 주문</span>}
          <p className="mt-3 text-sm font-semibold text-zinc-500">{cancelled ? '주문 취소' : booked ? '예약 접수' : sent ? '주문 접수' : '가게 확인 중'}</p>
          <p className={`mt-1 text-[56px] font-extrabold leading-none tracking-tight tabular-nums ${cancelled ? 'text-zinc-300' : 'text-[#CC590C]'}`}>{shortNo}</p>
          {cancelled ? (
            <p className="mt-5 text-xl font-bold">{refunded ? `${won(o.totalAmount)} 환불 완료` : '주문이 취소됐어요'}</p>
          ) : (
            <>
              <p className="mt-5 text-xl font-bold">{o.pickupLabel} {o.pickup.startsWith('R') ? '수령' : '픽업'}</p>
              <p className="mt-1.5 text-sm text-zinc-500">사거리 모서리, 파출소 대각선 맞은편</p>
              {!sent && !booked && <p className="mt-4 text-sm font-semibold text-red-600">접수가 늦어지고 있어요. 곧 연락드릴게요</p>}
            </>
          )}
        </section>

        <section className="rounded-2xl border border-zinc-200/80 bg-white p-4">
          <ul className="divide-y divide-zinc-100">
            {o.lines.map((l, i) => (
              <li key={i} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-[15px] font-bold leading-snug">
                    {l.title} <span className="font-semibold text-zinc-500">×{l.qty}</span>
                    {l.gift && <span className="ml-1.5 text-[13px] font-semibold text-green-700">증정</span>}
                  </p>
                  {l.choices.length > 0 && (
                    <p className="mt-0.5 text-[13px] text-zinc-500">{l.choices.map((c) => (c.qty > 1 ? `${c.title} ${c.qty}` : c.title)).join(' · ')}</p>
                  )}
                </div>
                <span className="shrink-0 text-[15px] font-semibold tabular-nums">{won(l.lineTotal + (l.orderDiscount?.amount ?? 0))}</span>
              </li>
            ))}
          </ul>
          {o.requests.length > 0 && <p className="mt-3 border-t border-zinc-100 pt-3 text-[13px] text-zinc-600">{o.requests.join(' · ')}</p>}
          {Array.from(orderDiscounts).map(([title, amt]) => (
            <p key={title} className="mt-3 flex justify-between border-t border-zinc-100 pt-3 text-sm font-semibold text-brand-dark">
              <span>{title}</span>
              <span className="tabular-nums">-{won(amt)}</span>
            </p>
          ))}
          <div className="mt-3 flex items-baseline justify-between border-t border-zinc-100 pt-3">
            <span className="text-sm font-semibold text-zinc-600">{refunded ? '환불' : '결제'}</span>
            <span className={`text-lg font-extrabold tabular-nums ${cancelled ? 'text-zinc-500' : ''}`}>{won(o.totalAmount)}</span>
          </div>
          {o.discountAmount > 0 && <p className="mt-0.5 text-right text-xs text-zinc-500">할인 −{won(o.discountAmount)} 포함</p>}
        </section>

        {nextSecond && <SecondOrderLine next className="mt-4 justify-center" />}
        {nextThird && <ThirdGiftLine next className={`${nextSecond ? 'mt-1.5' : 'mt-4'} justify-center`} />}

        {/* 빙수 배너는 결제완료 화면에만 (사장님 11-19 「결제완료화면에만 배너 둬」) */}
        {!cancelled &&
          (showTteokguk ? (
            <Link href={tteokguk.path} className="mt-6 flex h-14 items-center justify-center rounded-2xl bg-brand-dark text-base font-bold text-white">
              새해 첫 떡국용 만두 미리 예약하기
            </Link>
          ) : (
            <BingsuBanner variant={shortNo.length + (o.lines[0]?.qty ?? 0)} />
          ))}

        <Link href="/menu" className="mt-6 flex h-12 items-center justify-center rounded-2xl text-sm font-bold text-zinc-600 ring-1 ring-zinc-300">
          메뉴 보기
        </Link>
      </div>
      {dealPopup && <TteokgukDealPopup orderId={o.id} />}
    </main>
  );
}
