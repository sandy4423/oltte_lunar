'use client';

import { useCallback, useEffect, useState } from 'react';
import { getAdminPassword } from '@/lib/adminAuth';
import type { ReservationRow } from '@/lib/jache/reservePickup.server';

/**
 * 앱 예약(떡국용·전골) — 받는 날짜별 목록 + 「수령 완료」. 만두 수령 화면 맨 위 (사장님 2026-12-26).
 * 받는 날이 아닌데 누르면 한 번 더 묻는다. 매장 컴퓨터에 종일 띄워 두는 화면이라 1분마다 새로 읽는다.
 */
const kstToday = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const hhmm = (iso: string) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));

export function AdminReservations() {
  const [rows, setRows] = useState<ReservationRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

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

  const mark = async (row: ReservationRow, picked: boolean) => {
    if (picked && row.date !== kstToday() && !window.confirm(`${row.when}에 받을 예약이에요.\n지금 내줬나요?`)) return;
    if (!picked && !window.confirm('수령 완료를 되돌릴까요?')) return;
    setBusy(row.id);
    try {
      const r = await fetch('/api/admin/reservations', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-password': getAdminPassword() }, body: JSON.stringify({ id: row.id, picked }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) window.alert(d?.error ?? '저장하지 못했어요. 다시 눌러 주세요');
    } catch {
      window.alert('저장하지 못했어요. 다시 눌러 주세요');
    }
    await load();
    setBusy(null);
  };

  if (failed && !rows)
    return (
      <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4">
        <p className="font-bold text-red-700">앱 예약을 불러오지 못했어요</p>
        <button onClick={load} className="mt-2 h-11 rounded-lg bg-red-600 px-4 font-bold text-white">다시 불러오기</button>
      </div>
    );
  if (!rows || rows.length === 0) return null;

  const today = kstToday();
  const days = Array.from(new Set(rows.map((r) => r.date)));
  return (
    <section className="mb-6 rounded-xl border border-orange-200 bg-orange-50/60 p-4" aria-label="앱 예약">
      <h2 className="text-lg font-bold text-gray-900">앱 예약</h2>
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
                  </div>
                  {r.pickedAt ? (
                    <button disabled={busy === r.id} onClick={() => mark(r, false)} className="h-12 shrink-0 rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-600">
                      {hhmm(r.pickedAt)} 수령<br />되돌리기
                    </button>
                  ) : (
                    <button disabled={busy === r.id} onClick={() => mark(r, true)} className="h-12 shrink-0 rounded-lg bg-orange-600 px-4 text-base font-bold text-white disabled:opacity-50">수령 완료</button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
