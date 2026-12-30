/**
 * 수령 화면 「매장 결제로 변경」 — 서버 전용. 규칙·기록 모양은 payChange.ts 머리말.
 *  - 앱 예약: 직원이 확인을 누르면 여기서 바로 토스페이먼츠 전액 취소(refundOrder — 주문 CANCELLED + 취소 알림톡 사유 「매장 결제로 변경」)
 *  - 네이버 예약: requested 만 적는다. 실제 업체 취소·전액 환불은 맥미니가 한다. 1분 안에는 되돌릴 수 있다
 *  - 직원 로그인(verifyAdminAuth)을 통과한 요청만 여기로 온다. 누가 눌렀든 한 예약에 한 번만 돈이 움직인다(기록 한 줄 + 토스 멱등키)
 */
import { createServerSupabaseClient } from '@/lib/supabase';
import { orderStore } from './orderStore.server';
import { lookupTossPayment, refundOrder, REFUNDABLE, slackSafe } from './refund.server';
import { listReservations, NAVER_ID_RE, type ReservationRow } from './reservePickup.server';
import { PAYCHANGE_SOURCE, PAYCHANGE_UNDO_MS, payChangeBlock, payChangeKey, type PayChangePayload } from './payChange';

export const PAYCHANGE_REASON = '매장 결제로 변경';
type Fail = { ok: false; error: string };
const kstDate = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;

async function readRow(sb: any, id: string): Promise<PayChangePayload | null> {
  const { data, error } = await sb.from('webhook_events').select('payload').eq('source', PAYCHANGE_SOURCE).eq('idempotency_key', payChangeKey(id)).maybeSingle();
  if (error) throw new Error(`결제 변경 기록 조회 실패: ${error.message}`);
  return (data?.payload as PayChangePayload) ?? null;
}

/** 지금 상태가 from 중 하나일 때만 바꾼다 (두 번 누름·맥미니와 겹침 방지). 바뀌었으면 true */
async function moveRow(sb: any, id: string, from: string[], payload: PayChangePayload): Promise<boolean> {
  const { data, error } = await sb
    .from('webhook_events')
    .update({ payload, processed_at: new Date().toISOString() })
    .eq('source', PAYCHANGE_SOURCE)
    .eq('idempotency_key', payChangeKey(id))
    .in('payload->>state', from)
    .select('idempotency_key');
  if (error) throw new Error(`결제 변경 기록 실패: ${error.message}`);
  return (data ?? []).length > 0;
}

/** 새 기록. 이미 있으면(같은 순간 두 번 누름) false */
async function insertRow(sb: any, id: string, payload: PayChangePayload): Promise<boolean> {
  const { error } = await sb.from('webhook_events').insert({ idempotency_key: payChangeKey(id), source: PAYCHANGE_SOURCE, payload, processed_at: new Date().toISOString() });
  if (!error) return true;
  if (String(error.code) === '23505') return false;
  throw new Error(`결제 변경 기록 실패: ${error.message}`);
}

async function findRow(id: string, now: number): Promise<{ row: ReservationRow } | Fail> {
  const row = (await listReservations(now)).find((r) => r.id === id);
  if (!row) return { ok: false, error: '예약을 찾을 수 없어요' };
  const hasChange = !!row.payChange && !(row.source === 'app' && row.payChange.state === 'failed');
  const block = payChangeBlock({ source: row.source, date: row.date, total: row.total, pickedAt: row.pickedAt, hasChange }, kstDate(now));
  return block ? { ok: false, error: block } : { row };
}

/** 확인창을 열 때: 바꿀 수 있는 예약인지 + (앱) 토스에 환불할 돈이 그대로 있는지. 읽기만 */
export async function previewPayChange(id: string, now = Date.now()): Promise<{ ok: true; amount: number; channel: 'app' | 'naver' } | Fail> {
  const f = await findRow(id, now);
  if ('error' in f) return f;
  const { row } = f;
  if (row.source === 'naver') return { ok: true, amount: row.total, channel: 'naver' };
  const o = await orderStore().get(id);
  if (!o || !REFUNDABLE.includes(o.status) || !o.tossPaymentKey) return { ok: false, error: '앱에서 결제한 예약이 아니에요' };
  if (o.tossPaymentKey.startsWith('SIM_')) return { ok: true, amount: o.totalAmount, channel: 'app' };
  const pay = await lookupTossPayment(o.tossPaymentKey);
  if (!pay.ok) {
    console.error('[paychange] 토스 조회 실패', id, pay.error);
    return { ok: false, error: '앱 결제를 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요' };
  }
  if (pay.status !== 'DONE' || pay.balance !== o.totalAmount) return { ok: false, error: '앱 결제가 이미 취소됐거나 금액이 달라요. 사장님께 알려 주세요' };
  return { ok: true, amount: o.totalAmount, channel: 'app' };
}

/** 「받았어요 · 바꾸기」 — 앱은 바로 환불, 네이버는 요청만 적는다 */
export async function requestPayChange(id: string, now = Date.now()): Promise<{ ok: true; state: 'done' | 'requested' } | Fail> {
  const f = await findRow(id, now);
  if ('error' in f) return f;
  const { row } = f;
  const sb: any = createServerSupabaseClient();
  const requestedAt = new Date(now).toISOString();

  if (row.source === 'naver') {
    if (!NAVER_ID_RE.test(id)) return { ok: false, error: '예약을 찾을 수 없어요' };
    const payload: PayChangePayload = { channel: 'naver', state: 'requested', id, bookingId: id.slice(2), amount: row.total, requestedAt };
    const made = (await insertRow(sb, id, payload)) || (await moveRow(sb, id, ['undone'], payload));
    if (!made) return { ok: false, error: '이미 매장 결제로 바꾼 예약이에요' };
    await slackSafe(`🔁 네이버 예약 「매장 결제로 변경」 요청 — ${row.orderNumber} · ${won(row.total)}\n1분 뒤 맥미니가 네이버에서 취소·전액 환불합니다`);
    return { ok: true, state: 'requested' };
  }

  // 앱: 기록을 먼저 잡고(처리 중) 환불한다 — 같은 예약을 둘이 눌러도 한 번만 들어간다
  const payload: PayChangePayload = { channel: 'app', state: 'processing', id, amount: row.total, requestedAt };
  const took = (await insertRow(sb, id, payload)) || (await moveRow(sb, id, ['failed', 'undone'], payload));
  if (!took) {
    const cur = await readRow(sb, id);
    return cur?.state === 'done' ? { ok: true, state: 'done' } : { ok: false, error: '처리 중이에요. 잠시 뒤 화면을 확인해 주세요' };
  }
  const r = await refundOrder(id, PAYCHANGE_REASON, 'paychange'); // 던지지 않는다. 실패하면 슬랙·보류 표시까지 한다
  if (r.ok) {
    await moveRow(sb, id, ['processing'], { ...payload, state: 'done', doneAt: new Date().toISOString() }).catch((e) => console.error('[paychange] 완료 기록 실패', id, e instanceof Error ? e.message : e));
    return { ok: true, state: 'done' };
  }
  const why = r.error ?? r.skipped ?? '알 수 없음';
  await moveRow(sb, id, ['processing'], { ...payload, state: 'failed', error: String(why).slice(0, 300) }).catch((e) => console.error('[paychange] 실패 기록 실패', id, e instanceof Error ? e.message : e));
  return { ok: false, error: '앱 결제 환불이 안 됐어요. 사장님께 알림이 갔어요' };
}

/** 되돌리기 — 네이버 요청만, 1분 안에만. 맥미니가 이미 집었으면(processing) 못 되돌린다 */
export async function undoPayChange(id: string, now = Date.now()): Promise<{ ok: true } | Fail> {
  if (!NAVER_ID_RE.test(id)) return { ok: false, error: '되돌릴 수 없는 예약이에요' };
  const sb: any = createServerSupabaseClient();
  const cur = await readRow(sb, id);
  if (!cur || cur.state !== 'requested') return { ok: false, error: '이미 처리가 시작돼 되돌릴 수 없어요' };
  if (now - Date.parse(cur.requestedAt) > PAYCHANGE_UNDO_MS) return { ok: false, error: '1분이 지나 되돌릴 수 없어요' };
  const ok = await moveRow(sb, id, ['requested'], { ...cur, state: 'undone' });
  return ok ? { ok: true } : { ok: false, error: '이미 처리가 시작돼 되돌릴 수 없어요' };
}
