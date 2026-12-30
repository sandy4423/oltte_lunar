'use client';

import { useCallback, useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { getAdminPassword } from '@/lib/adminAuth';
import type { ReservationRow } from '@/lib/jache/reservePickup.server';

/**
 * 예약(자체앱 떡국용·전골, 네이버 예약, 당근 공동구매, 매장에서 예약·결제한 것 — 사장님 2026-12-30 「앱 예약이던 뭐든 다 저 형식으로」) — 받는 날짜별 목록 + 「수령 완료」. 만두 수령 화면 맨 위 (사장님 2026-12-26).
 * 「수령 완료」를 누르면 확인창을 한 번 띄운다(사장님 2026-12-30). 주문 번호는 날마다 001 부터라 겹치니 뒷번호를 크게 보여 준다. 매장 컴퓨터에 종일 띄워 두는 화면이라 1분마다 새로 읽는다.
 * 「매장 결제로 변경」(사장님 2026-12-30 「케익 결제 변경했던 거랑 똑같이」): 미리 결제한 앱·네이버 예약을 받는 날 매장 포스(이음카드 등)로 다시 받고 먼저 낸 결제를 환불한다.
 *  순서는 케이크 때와 같다 — 포스에서 먼저 결제 → 「매장 결제로 변경」 → 「포스에서 결제 받았나요?」 아직이에요 / 받았어요 · 바꾸기. 규칙은 lib/jache/payChange.ts
 */
const PAID_NAME = { app: '앱 결제', naver: '네이버 결제' } as const;
const TONE = { ok: 'text-emerald-700', wait: 'text-amber-700', bad: 'font-bold text-red-700' } as const;
type PayAsk = { row: ReservationRow; step: 'ask' | 'done'; check: 'loading' | 'ok' | 'bad'; msg?: string; state?: 'done' | 'requested' };
const kstToday = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const hhmm = (iso: string) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));

export function AdminReservations() {
  const [rows, setRows] = useState<ReservationRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ row: ReservationRow; picked: boolean } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pay, setPay] = useState<PayAsk | null>(null);
  const [rowError, setRowError] = useState<{ id: string; msg: string } | null>(null);
  const [, setTick] = useState(0);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/reservations', { headers: { 'x-admin-password': getAdminPassword() }, cache: 'no-store' });
      if (!r.ok) throw new Error();
      setRows((await r.json()).rows);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  // 네이버 요청의 「되돌리기」(1분)가 떠 있는 동안에는 5초마다 다시 그려 시간이 지나면 사라지게 한다
  const undoable = !!rows?.some((r) => r.payChange?.undoUntil && r.payChange.undoUntil > Date.now());
  useEffect(() => {
    if (!undoable) return;
    const t = setInterval(() => setTick((n) => n + 1), 5_000);
    return () => clearInterval(t);
  }, [undoable]);

  const open = (row: ReservationRow, picked: boolean) => {
    setSaveError(null);
    setAsk({ row, picked });
  };
  const close = useCallback(() => setAsk(null), []);
  useEffect(() => {
    if (!ask || busy) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ask, busy, close]);

  const postPicked = async (row: ReservationRow, picked: boolean): Promise<string | null> => {
    try {
      const r = await fetch('/api/admin/reservations', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-password': getAdminPassword() }, body: JSON.stringify({ id: row.id, picked }) });
      const d = await r.json().catch(() => null);
      return r.ok ? null : (d?.error ?? '저장하지 못했어요. 다시 눌러 주세요');
    } catch {
      return '저장하지 못했어요. 다시 눌러 주세요';
    }
  };
  const save = async () => {
    if (!ask || busy) return;
    const { row, picked } = ask;
    setBusy(row.id);
    setSaveError(null);
    const error = await postPicked(row, picked);
    await load();
    setBusy(null);
    if (error) setSaveError(error);
    else setAsk(null);
  };

  const postPay = async (id: string, action: 'change' | 'undo'): Promise<{ error: string | null; state?: 'done' | 'requested' }> => {
    try {
      const r = await fetch('/api/admin/reservations/paychange', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-password': getAdminPassword() }, body: JSON.stringify({ id, action }) });
      const d = await r.json().catch(() => null);
      return r.ok ? { error: null, state: d?.state } : { error: d?.error ?? '저장하지 못했어요. 화면을 새로 고쳐 상태를 확인해 주세요' };
    } catch {
      return { error: '저장하지 못했어요. 화면을 새로 고쳐 상태를 확인해 주세요' };
    }
  };
  /** 확인창을 열면서 바꿀 수 있는 예약인지·먼저 낸 결제가 그대로 있는지 본다(읽기만) */
  const openPay = async (row: ReservationRow) => {
    setRowError(null);
    setPay({ row, step: 'ask', check: 'loading' });
    let msg: string | undefined;
    try {
      const r = await fetch(`/api/admin/reservations/paychange?id=${encodeURIComponent(row.id)}`, { headers: { 'x-admin-password': getAdminPassword() }, cache: 'no-store' });
      if (!r.ok) msg = (await r.json().catch(() => null))?.error ?? '확인하지 못했어요. 다시 눌러 주세요';
    } catch {
      msg = '확인하지 못했어요. 다시 눌러 주세요';
    }
    setPay((p) => (p && p.row.id === row.id && p.step === 'ask' ? { ...p, check: msg ? 'bad' : 'ok', msg } : p));
  };
  const closePay = useCallback(() => setPay(null), []);
  const changePay = async () => {
    if (!pay || busy || pay.step !== 'ask' || pay.check !== 'ok') return;
    setBusy(pay.row.id);
    const r = await postPay(pay.row.id, 'change');
    await load();
    setBusy(null);
    setPay((p) => (p ? (r.error ? { ...p, check: 'bad', msg: r.error } : { ...p, step: 'done', state: r.state, msg: undefined }) : p));
  };
  const pickAfterPay = async () => {
    if (!pay || busy) return;
    setBusy(pay.row.id);
    const error = await postPicked(pay.row, true);
    await load();
    setBusy(null);
    if (error) setPay((p) => (p ? { ...p, msg: error } : p));
    else setPay(null);
  };
  const undoPay = async (row: ReservationRow) => {
    if (busy) return;
    setBusy(row.id);
    const r = await postPay(row.id, 'undo');
    await load();
    setBusy(null);
    setRowError(r.error ? { id: row.id, msg: r.error } : null);
  };

  if (failed && !rows)
    return (
      <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4">
        <p className="font-bold text-red-700">예약을 불러오지 못했어요</p>
        <button onClick={load} className="mt-2 h-11 rounded-lg bg-red-600 px-4 font-bold text-white">다시 불러오기</button>
      </div>
    );
  if (!rows || rows.length === 0) return null;

  const today = kstToday();
  const days = Array.from(new Set(rows.map((r) => r.date)));
  return (
    <section className="mb-6 rounded-xl border border-orange-200 bg-orange-50/60 p-4" aria-label="예약">
      <h2 className="text-lg font-bold text-gray-900">예약</h2>
      {days.map((date) => {
        const list = rows.filter((r) => r.date === date);
        const left = list.filter((r) => !r.pickedAt).length;
        return (
          <div key={date} className="mt-3">
            <p className={`text-base font-bold ${date === today ? 'text-orange-700' : 'text-gray-600'}`}>
              {date === today ? '오늘 ' : ''}{list[0].dayLabel} · {left > 0 ? `남은 ${left}건` : '모두 수령'}
            </p>
            <ul className="mt-2 grid gap-2 md:grid-cols-2">
              {list.map((r) => (
                <li key={r.id} className={`flex items-center justify-between gap-3 rounded-lg border bg-white p-3 ${r.pickedAt ? 'border-gray-200 opacity-60' : 'border-orange-200'}`}>
                  <div className="min-w-0">
                    <p className="text-base font-bold text-gray-900">{r.when.replace(`${r.dayLabel} `, '')} · {r.orderNumber} · 뒷번호 {r.phoneTail}</p>
                    {r.items.map((it, i) => (
                      <p key={i} className="text-[15px] text-gray-800">{it.name} <b>{it.qty}</b>{it.options.length > 0 && <span className="text-gray-500"> ({it.options.join(', ')})</span>}</p>
                    ))}
                    {r.requests.length > 0 && <p className="text-sm text-orange-700">{r.requests.join(' · ')}</p>}
                    {!r.pickedAt && !!r.due && <p className="text-[15px] font-bold text-red-700">받을 돈 {r.due.toLocaleString('ko-KR')}원</p>}
                    {r.payChange && (
                      <p className={`mt-1 text-sm ${TONE[r.payChange.tone]}`}>
                        {r.payChange.text}
                        {!!r.payChange.undoUntil && r.payChange.undoUntil > Date.now() && (
                          <button disabled={busy === r.id} onClick={() => undoPay(r)} className="ml-2 h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm font-bold text-gray-700 disabled:opacity-50">되돌리기</button>
                        )}
                      </p>
                    )}
                    {rowError?.id === r.id && <p role="alert" className="mt-1 text-sm font-bold text-red-700">{rowError.msg}</p>}
                  </div>
                  <div className="flex shrink-0 flex-col items-stretch gap-2">
                    {r.pickedAt ? (
                      <button disabled={busy === r.id} onClick={() => open(r, false)} className="h-12 rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-600">
                        {hhmm(r.pickedAt)} 수령<br />되돌리기
                      </button>
                    ) : (
                      <button disabled={busy === r.id} onClick={() => open(r, true)} className="h-12 rounded-lg bg-orange-600 px-4 text-base font-bold text-white disabled:opacity-50">수령 완료</button>
                    )}
                    {r.canPayChange && (
                      <button disabled={busy === r.id} onClick={() => openPay(r)} className="h-11 rounded-lg border border-gray-300 bg-white px-2 text-sm font-bold text-gray-700 transition active:scale-[0.98] disabled:opacity-50">매장 결제로 변경</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      <Dialog open={!!ask} onOpenChange={() => !busy && close()}>
        {ask && (
          <DialogContent role="dialog" aria-modal="true" aria-labelledby="pickup-ask" className="w-[min(92vw,26rem)] rounded-2xl">
            <DialogTitle id="pickup-ask" className="text-xl font-bold text-gray-900">{ask.picked ? '수령 처리할까요?' : '수령을 되돌릴까요?'}</DialogTitle>
            {ask.picked && ask.row.date !== today && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-base font-bold text-red-700">오늘 예약이 아니에요 · {ask.row.dayLabel}</p>}
            <div className="mt-4 rounded-xl bg-orange-50 p-4">
              <p className="text-2xl font-extrabold tabular-nums text-gray-900">뒷번호 {ask.row.phoneTail}</p>
              <p className="mt-1 text-base text-gray-600">{ask.row.when} · {ask.row.orderNumber}</p>
              <ul className="mt-3 space-y-1 border-t border-orange-200 pt-3">
                {ask.row.items.map((it, i) => (
                  <li key={i} className="flex justify-between gap-3 text-lg text-gray-900">
                    <span>{it.name}{it.options.length > 0 && <span className="text-base text-gray-500"> ({it.options.join(', ')})</span>}</span>
                    <b className="tabular-nums">{it.qty}개</b>
                  </li>
                ))}
              </ul>
              {ask.row.requests.length > 0 && <p className="mt-2 text-base text-orange-700">{ask.row.requests.join(' · ')}</p>}
            </div>
            {ask.picked && !!ask.row.due && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-lg font-bold text-red-700">받을 돈 {ask.row.due.toLocaleString('ko-KR')}원</p>}
            {ask.picked && ask.row.source === 'daangn' && <p className="mt-3 text-base text-gray-700">당근 앱에서도 「픽업 완료」를 눌러 주세요</p>}
            {saveError && <p role="alert" className="mt-3 text-base font-bold text-red-700">{saveError}</p>}
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button disabled={!!busy} onClick={close} className="h-14 rounded-xl border border-gray-300 bg-white text-lg font-bold text-gray-700 transition active:scale-[0.98] disabled:opacity-50">닫기</button>
              <button disabled={!!busy} onClick={save} className="h-14 rounded-xl bg-orange-600 text-lg font-bold text-white transition active:scale-[0.98] disabled:opacity-50">{busy ? '저장 중' : ask.picked ? '수령 완료' : '되돌리기'}</button>
            </div>
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={!!pay} onOpenChange={() => !busy && closePay()}>
        {pay && (
          <DialogContent role="dialog" aria-modal="true" aria-labelledby="paychange-ask" className="w-[min(92vw,26rem)] rounded-2xl">
            <DialogTitle id="paychange-ask" className="text-xl font-bold text-gray-900">{pay.step === 'ask' ? '매장 결제로 변경' : '매장 결제로 바꿨어요'}</DialogTitle>
            <div className="mt-4 rounded-xl bg-orange-50 p-4">
              <p className="text-2xl font-extrabold tabular-nums text-gray-900">뒷번호 {pay.row.phoneTail}</p>
              <p className="mt-1 text-base text-gray-600">{pay.row.when} · {pay.row.orderNumber}</p>
              <ul className="mt-3 space-y-1 border-t border-orange-200 pt-3">
                {pay.row.items.map((it, i) => (
                  <li key={i} className="flex justify-between gap-3 text-lg text-gray-900">
                    <span>{it.name}</span>
                    <b className="tabular-nums">{it.qty}개</b>
                  </li>
                ))}
              </ul>
            </div>
            {pay.step === 'ask' ? (
              <>
                <p className="mt-3 flex items-baseline justify-between gap-3 rounded-lg bg-gray-900 px-4 py-3 text-white">
                  <span className="text-base">포스에서 받을 돈</span>
                  <b className="text-2xl tabular-nums">{pay.row.total.toLocaleString('ko-KR')}원</b>
                </p>
                <p className="mt-3 text-base text-gray-700">바꾸면 {PAID_NAME[pay.row.source === 'naver' ? 'naver' : 'app']} {pay.row.total.toLocaleString('ko-KR')}원은 손님께 환불돼요</p>
                {pay.msg && <p role="alert" className="mt-3 text-base font-bold text-red-700">{pay.msg}</p>}
                <p className="mt-4 text-lg font-bold text-gray-900">포스에서 결제 받았나요?</p>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <button disabled={!!busy} onClick={closePay} className="h-14 rounded-xl border border-gray-300 bg-white text-lg font-bold text-gray-700 transition active:scale-[0.98] disabled:opacity-50">아직이에요</button>
                  <button disabled={!!busy || pay.check !== 'ok'} onClick={changePay} className="h-14 rounded-xl bg-orange-600 text-lg font-bold text-white transition active:scale-[0.98] disabled:opacity-50">
                    {busy ? '바꾸는 중' : pay.check === 'loading' ? '확인 중' : '받았어요 · 바꾸기'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="mt-3 rounded-lg bg-emerald-50 px-4 py-3 text-lg font-bold text-emerald-800">
                  {pay.state === 'requested' ? `네이버 결제 ${pay.row.total.toLocaleString('ko-KR')}원은 1분 뒤 환불돼요` : `앱 결제 ${pay.row.total.toLocaleString('ko-KR')}원 환불했어요`}
                </p>
                {pay.msg && <p role="alert" className="mt-3 text-base font-bold text-red-700">{pay.msg}</p>}
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <button disabled={!!busy} onClick={closePay} className="h-14 rounded-xl border border-gray-300 bg-white text-lg font-bold text-gray-700 transition active:scale-[0.98] disabled:opacity-50">닫기</button>
                  <button disabled={!!busy} onClick={pickAfterPay} className="h-14 rounded-xl bg-orange-600 text-lg font-bold text-white transition active:scale-[0.98] disabled:opacity-50">{busy ? '저장 중' : '수령 완료'}</button>
                </div>
              </>
            )}
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
