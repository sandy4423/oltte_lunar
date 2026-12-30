'use client';

/**
 * 예약 화면 (전골 /menu/jeongol · 떡국용 /menu/tteokguk, 사장님 2026-12-24). 고르기 → 받는 날 → 받는 시간 → 결제(/menu/checkout).
 * 규칙·날짜·시간·한도는 src/lib/jache/reserve.ts 한 곳.
 */
import { OriginNote } from '@/components/jache/OriginNote';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Soup, Trash2 } from 'lucide-react';
import type { CartLine, MenuItem } from '@/lib/jache/types';
import { choiceSummary, kstNow, lineKey, lineTotal, won } from '@/lib/jache/cart';
import { RESERVE_EVENTS, getReserveMode, hourLabel, parseReserve, reserveCartKey, reserveCode, reserveDays, reserveHours, reserveItemOf, reserveLabel, reserveAcceptNow, setReserveMode, type ReserveDay, type ReserveKey, type ReserveLeft } from '@/lib/jache/reserve';
import { useJacheCart } from '@/hooks/useJacheCart';
import { ItemSheet, Stepper } from '@/components/jache/ItemSheet';
import { ReserveAdBanner } from '@/components/jache/ReserveAdBanner';
import { ReserveLive } from '@/components/jache/ReserveLive';
import { Price } from '@/components/jache/Price';
import { TTEOKGUK_DEAL_MIN_TOTAL, TTEOKGUK_DEAL_PERCENT, TTEOKGUK_SETS, dealBase, dealShort, dealWindowOpen, saveDealSourceFromUrl, tteokgukDealAmount } from '@/lib/jache/tteokgukDeal';
import { useTteokgukDeal } from '@/hooks/useTteokgukDeal';

const FONT = { fontFamily: '"Pretendard Variable", Pretendard, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif' };
/** 「오늘 」「내일 」 — 날짜만 보고 헷갈리지 않게 */
const dayWord = (date: string) => {
  const kst = (t: number) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
  return date === kst(Date.now()) ? '오늘 ' : date === kst(Date.now() + 86400e3) ? '내일 ' : '';
};

export function ReservePage({ eventKey }: { eventKey: ReserveKey }) {
  const ev = RESERVE_EVENTS[eventKey];
  const short = (l: { itemId?: string; id?: string; title: string }) => reserveItemOf(ev, { id: l.itemId ?? l.id ?? '', title: l.title })?.name ?? l.title;
  const router = useRouter();
  const cart = useJacheCart(reserveCartKey(ev.key));
  const [items, setItems] = useState<MenuItem[] | null>(null);
  const [left, setLeft] = useState<ReserveLeft>({ days: {}, items: {} });
  const [failed, setFailed] = useState(false);
  const [sheet, setSheet] = useState<MenuItem | null>(null);
  const [days, setDays] = useState<ReserveDay[] | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [hour, setHour] = useState<number | null>(null);
  const [ended, setEnded] = useState(false);
  const whenRef = useRef<HTMLElement>(null);
  // 떡국 10% 할인: 문자 링크(?a=먼저 한 예약 id)를 이 탭에 기억 → 서버가 확인해 준 금액을 합쳐 본다 (tteokgukDeal.ts)
  const [dealKey, setDealKey] = useState(0);
  useEffect(() => {
    if (ev.key !== 'tteokguk') return;
    saveDealSourceFromUrl();
    setDealKey(1);
  }, [ev.key]);
  const dealPrior = useTteokgukDeal(ev.key === 'tteokguk' && dealKey > 0, dealKey);
  const dealOn = ev.key === 'tteokguk' && dealKey > 0 && dealWindowOpen();
  const base = dealBase(cart.lines.map((l) => ({ ...l, amount: lineTotal(l) })));
  const dealAmt = dealOn ? tteokgukDealAmount(base, dealPrior) : 0;
  const short30 = dealShort(base, dealPrior);

  const load = useCallback(() => {
    setFailed(false);
    fetch(`/api/menu/reserve?e=${ev.key}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        setItems(d.items);
        setLeft(d.left);
      })
      .catch(() => setFailed(true));
  }, [ev.key]);
  useEffect(load, [load]);

  useEffect(() => {
    const tick = () => {
      setDays(reserveDays(ev));
      setEnded(!reserveAcceptNow(ev, kstNow())); // 포스가 켜져 있어야 주문서가 나온다 (anytime 예약은 밤에도 받고 아침에 보낸다)
    };
    tick();
    // 결제 화면에서 「바꾸기」로 돌아오면 고른 날·시간을 살린다
    const prev = parseReserve(getReserveMode());
    if (prev && prev.event.key === ev.key && reserveHours(ev, prev.day.date).includes(prev.hour)) {
      setDate(prev.day.date);
      setHour(prev.hour);
    }
    const t = setInterval(tick, 30000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hours = date ? reserveHours(ev, date) : [];
  const timeOk = hour !== null && hours.includes(hour);
  const dayLeft = date ? left.days[date] : undefined;
  const inCart = (id: string) => cart.lines.filter((l) => l.itemId === id).reduce((s, l) => s + l.qty, 0);
  const overItem = ev.items.find((c) => left.items[c.id] != null && inCart(c.id) > left.items[c.id]);
  const missing =
    cart.count === 0 ? ev.missing
    : !date ? '받는 날을 골라 주세요'
    : !timeOk ? '받는 시간을 골라 주세요'
    : dayLeft != null && cart.count > dayLeft ? `${dayLeft}개까지 예약할 수 있어요`
    : overItem ? `${overItem.name} ${left.items[overItem.id]}개까지 예약할 수 있어요`
    : null;
  const closed = days && days.length === 0 ? '예약이 끝났어요' : ended ? '오전 9시 ~ 밤 9시에 예약할 수 있어요' : null;
  const picked = date && timeOk ? parseReserve(reserveCode(ev, date, hour!)) : null;
  const pick = (it: MenuItem) => {
    if (it.optionGroups.length > 0) return setSheet(it);
    const line: CartLine = { key: lineKey(it.id, []), itemId: it.id, title: it.title, basePrice: it.price, imageUrl: it.imageUrl, qty: 1, choices: [] };
    cart.add(line);
  };

  // 세트 버튼: 낱개를 한 번에 담는다 (할인은 합계 규칙이 알아서 붙는다). 한 상품이라도 없거나 마감이면 그 세트는 못 담는다
  const sets = TTEOKGUK_SETS.flatMap((s) => {
    const parts = s.items.flatMap((p) => {
      const it = items?.find((x) => x.id === p.id);
      return it && it.optionGroups.length === 0 ? [{ it, qty: p.qty }] : [];
    });
    if (parts.length !== s.items.length) return [];
    const full = parts.some((p) => left.items[p.it.id] != null && left.items[p.it.id] < p.qty);
    return [{ ...s, parts, full, list: parts.reduce((n, p) => n + p.it.price * p.qty, 0) }];
  });
  const addSet = (s: (typeof sets)[number]) => {
    for (const { it, qty } of s.parts) cart.add({ key: lineKey(it.id, []), itemId: it.id, title: it.title, basePrice: it.price, imageUrl: it.imageUrl, qty, choices: [] });
  };

  const next = () => {
    if (missing) {
      if (cart.count > 0) whenRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setReserveMode(reserveCode(ev, date!, hour!));
    router.push('/menu/checkout');
  };

  return (
    <main className="min-h-dvh bg-[#FBFAF7] pb-36 text-zinc-900" style={FONT}>
      <div className="mx-auto max-w-xl px-5">
        <header className="pb-4 pt-8">
          <p className="text-sm font-semibold text-brand-dark">올때만두</p>
          <h1 className="mt-1 text-[28px] font-extrabold tracking-tight">{ev.title}</h1>
          {closed && <p className="mt-3 inline-block rounded-full bg-zinc-900 px-3 py-1 text-sm font-medium text-white">{closed}</p>}
        </header>
        {ev.live && <ReserveLive eventKey={ev.key} />}
        {/* 전골 예약 화면 맨 위에 떡국용 예약 광고 (사장님 12-26) */}
        {ev.key === 'jeongol' && <ReserveAdBanner className="mb-4" />}
        {dealOn && !closed && (
          <p className="mb-4 rounded-xl bg-orange-50 px-3 py-2.5 text-center text-[15px] font-bold text-brand-dark ring-1 ring-orange-200">
            {won(TTEOKGUK_DEAL_MIN_TOTAL)} 이상 {TTEOKGUK_DEAL_PERCENT}% 할인
            {dealPrior && <span className="mt-0.5 block text-[13px] font-semibold text-zinc-600">먼저 예약한 {won(dealPrior.base)} 포함</span>}
          </p>
        )}

        {failed && (
          <div className="py-20 text-center">
            <p className="text-base font-medium text-zinc-700">메뉴를 불러오지 못했어요</p>
            <button onClick={load} className="mt-4 h-12 rounded-2xl bg-zinc-900 px-6 text-sm font-bold text-white">
              다시 불러오기
            </button>
          </div>
        )}
        {!items && !failed && (
          <div className="grid grid-cols-2 gap-3">
            {[0, 1].map((i) => (
              <div key={i} className="h-56 animate-pulse rounded-2xl bg-zinc-200/60" />
            ))}
          </div>
        )}

        {items && (
          <div className="space-y-4">
            {dealOn && sets.length > 0 && (
              <ul className="space-y-2">
                {sets.map((s) => (
                  <li key={s.key}>
                    <button
                      onClick={() => addSet(s)}
                      disabled={!!closed || s.full}
                      aria-label={`${s.name} 담기`}
                      className="flex w-full items-center justify-between gap-3 rounded-2xl border border-orange-200 bg-white p-4 text-left transition active:scale-[0.98] disabled:opacity-50"
                    >
                      <span className="min-w-0">
                        <span className="block text-base font-extrabold leading-snug">{s.name}</span>
                        <span className="block text-[13px] text-zinc-500">{s.sub}</span>
                        <span className="mt-1 block text-[15px] font-semibold">{s.full ? '마감' : <Price pay={s.list - tteokgukDealAmount(s.list)} list={s.list} />}</span>
                      </span>
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-50 text-brand-dark ring-1 ring-orange-200">
                        <Plus className="h-5 w-5" strokeWidth={2.5} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <ul className="grid grid-cols-2 gap-3">
              {items.map((it) => {
                const full = left.items[it.id] === 0;
                return (
                <li key={it.id}>
                  <button
                    onClick={() => pick(it)}
                    disabled={!!closed || full}
                    aria-label={`${short(it)} 담기`}
                    className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-zinc-200/80 bg-white text-left transition active:scale-[0.98] disabled:opacity-50"
                  >
                    {/* 사진 없는 상품(양지육수)은 빈 회색 칸 대신 국그릇 그림 — 사장님 12-29 「육수는 왜 없어」 */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {it.imageUrl ? <img src={it.imageUrl} alt="" className="aspect-[4/3] w-full bg-zinc-100 object-cover" /> : (
                      <span className="flex aspect-[4/3] w-full items-center justify-center bg-orange-50 text-brand-dark">
                        <Soup className="h-14 w-14" strokeWidth={1.5} />
                      </span>
                    )}
                    <span className="flex flex-1 items-end justify-between gap-1 p-3">
                      <span>
                        <span className="block text-[15px] font-bold leading-snug">{short(it)}</span>
                        <span className="block text-[13px] text-zinc-500">{reserveItemOf(ev, it)?.sub}</span>
                        <span className="mt-1 block text-[15px] font-semibold tabular-nums">{full ? '마감' : won(it.price)}</span>
                      </span>
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-50 text-brand-dark ring-1 ring-orange-200">
                        <Plus className="h-5 w-5" strokeWidth={2.5} />
                      </span>
                    </span>
                  </button>
                </li>
                );
              })}
            </ul>

            {cart.hydrated && cart.count > 0 && (
              <section className="rounded-2xl border border-zinc-200/80 bg-white p-4">
                <ul className="divide-y divide-zinc-100">
                  {cart.lines.map((l) => (
                    <li key={l.key} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-[15px] font-bold leading-snug">{short(l)}</p>
                          {l.choices.length > 0 && <p className="mt-0.5 text-[13px] text-zinc-500">{choiceSummary(l.choices)}</p>}
                        </div>
                        <button onClick={() => cart.remove(l.key)} aria-label={`${short(l)} 빼기`} className="-mr-2 -mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-zinc-400 active:bg-zinc-100">
                          <Trash2 className="h-5 w-5" />
                        </button>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between">
                        <Stepper small value={l.qty} min={1} max={20} onChange={(q) => cart.setQty(l.key, q)} />
                        <span className="text-[15px] font-bold tabular-nums">{won(lineTotal(l))}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {days && days.length > 0 && (
              <section ref={whenRef} className="rounded-2xl border border-orange-200 bg-orange-50 p-4">
                <h2 className="text-base font-extrabold">받는 날</h2>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {days.map((d) => {
                    const full = left.days[d.date] === 0;
                    const on = date === d.date;
                    return (
                      <button
                        key={d.date}
                        disabled={full}
                        aria-pressed={on}
                        onClick={() => {
                          setDate(d.date);
                          if (hour !== null && !reserveHours(ev, d.date).includes(hour)) setHour(null);
                        }}
                        className={`h-14 rounded-xl text-base font-bold tabular-nums transition active:scale-[0.97] disabled:opacity-40 ${on ? 'bg-brand-dark text-white' : 'bg-white text-zinc-700 ring-1 ring-orange-200'}`}
                      >
                        {dayWord(d.date)}
                        {d.label}
                        {full && ' 마감'}
                      </button>
                    );
                  })}
                </div>
                {date && (
                  <>
                    <h2 className="mt-5 text-base font-extrabold">받는 시간</h2>
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      {hours.map((h) => (
                        <button
                          key={h}
                          aria-pressed={hour === h}
                          onClick={() => setHour(h)}
                          className={`h-12 rounded-xl text-[15px] font-bold tabular-nums transition active:scale-[0.97] ${hour === h ? 'bg-brand-dark text-white' : 'bg-white text-zinc-700 ring-1 ring-orange-200'}`}
                        >
                          {hourLabel(h)}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </section>
            )}
            {ev.hint && <p className="text-center text-sm font-semibold text-zinc-600">{ev.hint}</p>}
            <OriginNote />
          </div>
        )}
      </div>

      {items && !closed && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-200 bg-white/95 backdrop-blur">
          <div className="mx-auto max-w-xl px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
            {dealOn && base > 0 && short30 > 0 && <p className="mb-1.5 text-center text-sm font-bold text-brand-dark">{won(short30)} 더 담으면 {TTEOKGUK_DEAL_PERCENT}% 할인</p>}
            {picked && <p className="mb-2 text-center text-sm font-semibold text-zinc-600">{reserveLabel(picked.day, picked.hour)} 수령</p>}
            <button
              onClick={next}
              aria-disabled={!!missing}
              className={`flex h-14 w-full items-center rounded-2xl px-5 text-base font-bold text-white transition active:scale-[0.99] ${missing ? 'justify-center bg-zinc-400' : 'justify-between bg-brand-dark'}`}
            >
              {missing ?? (
                <>
                  <span>예약하기</span>
                  {dealAmt > 0 ? <Price pay={cart.total - dealAmt} list={cart.total} className="[&_s]:text-white/60" /> : <span className="tabular-nums">{won(cart.total)}</span>}
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {sheet && <ItemSheet item={sheet} onClose={() => setSheet(null)} onAdd={cart.add} />}
    </main>
  );
}
