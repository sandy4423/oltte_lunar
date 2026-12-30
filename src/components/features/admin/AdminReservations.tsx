'use client';

import { useCallback, useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { getAdminPassword } from '@/lib/adminAuth';
import type { ReservationRow } from '@/lib/jache/reservePickup.server';

/**
 * 예약(자체앱 떡국용·전골, 네이버 예약, 당근 공동구매 — 사장님 2026-12-30 「앱 예약이던 뭐든 다 저 형식으로」) — 받는 날짜별 목록 + 「수령 완료」. 만두 수령 화면 맨 위 (사장님 2026-12-26).
 * 「수령 완료」를 누르면 확인창을 한 번 띄운다(사장님 2026-12-30). 주문 번호는 날마다 001 부터라 겹치니 뒷번호를 크게 보여 준다. 매장 컴퓨터에 종일 띄워 두는 화면이라 1분마다 새로 읽는다.
 */
const kstToday = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const hhmm = (iso: string) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));

export function AdminReservations() {
  const [rows, setRows] = useState<ReservationRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ row: ReservationRow; picked: boolean } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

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

  const save = async () => {
    if (!ask || busy) return;
    const { row, picked } = ask;
    setBusy(row.id);
    setSaveError(null);
    let error: string | null = null;
    try {
      const r = await fetch('/api/admin/reservations', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-password': getAdminPassword() }, body: JSON.stringify({ id: row.id, picked }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) error = d?.error ?? '저장하지 못했어요. 다시 눌러 주세요';
    } catch {
      error = '저장하지 못했어요. 다시 눌러 주세요';
    }
    await load();
    setBusy(null);
    if (error) setSaveError(error);
    else setAsk(null);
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
                  </div>
                  {r.pickedAt ? (
                    <button disabled={busy === r.id} onClick={() => open(r, false)} className="h-12 shrink-0 rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-600">
                      {hhmm(r.pickedAt)} 수령<br />되돌리기
                    </button>
                  ) : (
                    <button disabled={busy === r.id} onClick={() => open(r, true)} className="h-12 shrink-0 rounded-lg bg-orange-600 px-4 text-base font-bold text-white disabled:opacity-50">수령 완료</button>
                  )}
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
    </section>
  );
}
