/**
 * 자체앱 주문 만들기 (결제 전) — POST /api/menu/order
 * Body: { lines: [{itemId, qty, choices:[{optionId, choiceId, qty}]}], pickup: 'm0'|'m10'|'m15'|'m20'|'HH:MM'|'R2026-12-25T18'(전골 예약), requests: string[], agree: true, after?: 출처 주문 id(떡국 예약 특가) }
 * 휴대폰은 인증 쿠키에서만 읽는다. 금액은 서버가 지금 메뉴판 + 할인 규칙으로 다시 계산한다.
 * 응답: { orderId, token, amount, orderName, clientKey, simulate }
 */
import { choiceFreeUsedToday } from '@/lib/jache/choiceFree.server';
import { CHOICE_FREE_RULES } from '@/lib/jache/discounts';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionPhone } from '@/lib/orderAccess.server';
import { setRemember } from '@/lib/jache/remember.server';
import { clearKakaoPending, getKakaoPending, saveKakaoLink } from '@/lib/jache/kakao.server';
import { getClientIp, rateLimitHit, failClosed503, TRY_LATER_MESSAGE } from '@/lib/rateLimit.server';
import { fetchCatalogFresh, fetchReserveItems } from '@/lib/tossplace';
import { parseReserve, reserveAcceptNow, reserveDays, reserveHours, reserveLabel } from '@/lib/jache/reserve';
import { reserveLeft } from '@/lib/jache/reserve.server';
import { priceCart, orderName } from '@/lib/jache/pricing';
import { REQUESTS, cleanOrderMessage, ORDER_MESSAGE_PREFIX, hhmm, kstNow, pickupState } from '@/lib/jache/cart';
import { isTestMode, paymentsEnabled, tossKeys } from '@/lib/jache/config.server';
import { secondOrderForPhone, thirdGiftForPhone } from '@/lib/jache/secondOrder.server';
import { orderStore, orderToken } from '@/lib/jache/orderStore.server';
import { validDealSource } from '@/lib/jache/tteokgukDeal.server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const bad = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(req: NextRequest) {
  if (!paymentsEnabled()) return bad('결제는 준비 중이에요', 503);
  const keys = tossKeys();
  if (!keys) return bad('결제는 준비 중이에요', 503);

  const phone = getSessionPhone(req);
  if (!phone) return bad('휴대폰 인증을 다시 해 주세요', 401);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return bad('요청 형식이 올바르지 않아요');
  }
  if (body?.agree !== true) return bad('약관에 동의해 주세요');

  // 픽업 시간: 지금 영업 상태로 다시 확인
  const st = pickupState(kstNow());
  const reserve = parseReserve(body?.pickup);
  // 밤·쉬는 날에도 받는 예약(떡국용)은 영업 상태를 보지 않는다 — 포스 주문서는 가게가 열리면 나간다
  if (st.state !== 'open' && !reserve?.event.anytime) return bad(st.state === 'closedDay' ? '오늘은 쉬는 날이에요' : '오늘 주문이 끝났어요');
  let pickup: string;
  let pickupLabel: string;
  const afterMin = typeof body?.pickup === 'string' ? /^m(0|5|10|15|20)$/.exec(body.pickup) : null;
  if (reserve) {
    if (!reserveAcceptNow(reserve.event, kstNow())) return bad('예약은 오전 9시 ~ 밤 9시에 받아요');
    if (!reserveDays(reserve.event).some((d) => d.date === reserve.day.date) || !reserveHours(reserve.event, reserve.day.date).includes(reserve.hour)) return bad('받는 시간을 다시 골라 주세요');
    pickup = body.pickup;
    pickupLabel = reserveLabel(reserve.day, reserve.hour);
  } else if (st.state !== 'open') {
    return bad('오늘 주문이 끝났어요'); // 위에서 이미 걸러짐 (타입 좁히기용)
  } else if (afterMin) {
    // m0 = 바로 픽업(기본), m10·15·20 = 나중에 픽업 (사장님 11-20). m5 는 이미 열린 화면 호환용으로 받아 줌
    if (!st.canNow) return bad('픽업 시간을 다시 골라 주세요');
    const m = Number(afterMin[1]);
    if (kstNow().minutes + m >= 21 * 60) return bad('마감 전에 받을 수 있는 시간으로 골라 주세요'); // 21시 마감 넘김 방지(11-19 점검)
    pickup = `m${m}`;
    pickupLabel = m === 0 ? '바로' : `${hhmm(kstNow().minutes + m)}쯤 (${m}분 뒤)`;
  } else if (typeof body?.pickup === 'string' && /^\d{2}:\d{2}$/.test(body.pickup) && st.slots.map(hhmm).includes(body.pickup)) {
    pickup = body.pickup;
    pickupLabel = `오늘 ${body.pickup}`;
  } else {
    return bad('픽업 시간을 다시 골라 주세요');
  }

  const requests: string[] = Array.isArray(body?.requests) ? body.requests.filter((r: unknown) => (REQUESTS as readonly unknown[]).includes(r)) : [];
  // 손님이 직접 쓴 주문 메시지 (사장님 12-19) — 정리해서 맨 뒤에 한 줄
  const message = cleanOrderMessage(body?.message);
  if (message) requests.push(`${ORDER_MESSAGE_PREFIX}${message}`);

  let catalog: Pick<Awaited<ReturnType<typeof fetchCatalogFresh>>, 'menu' | 'gift'>;
  try {
    // 예약은 그 예약 상품만, 포스 품절과 상관없이 (다른 메뉴는 담을 수 없다. 증정 줄도 붙이지 않는다)
    catalog = reserve ? { menu: [{ id: 'reserve', title: reserve.event.title, items: await fetchReserveItems(reserve.event) }], gift: null } : await fetchCatalogFresh();
  } catch {
    return bad('메뉴를 불러오지 못했어요. 잠시 후 다시 해 주세요', 502);
  }
  const promo = typeof body?.promo === 'string' && /^[a-z0-9]{2,20}$/.test(body.promo) ? body.promo : null;
  // 2번째 주문 할인: 자격은 서버가 DB 에서 다시 판정 (브라우저 값은 받지 않음)
  const second = await secondOrderForPhone(phone, isTestMode());
  const third = await thirdGiftForPhone(phone, isTestMode());
  // 한정 행사(전골 칼국수 20그릇 등): 오늘 이미 나간 개수. 조회 실패면 한정 수량을 다 쓴 것으로 본다
  const used = (await choiceFreeUsedToday()) ?? Object.fromEntries(CHOICE_FREE_RULES.map((r) => [r.id, r.limitUnits ?? 0]));
  // 떡국 예약 특가: 주문 완료 팝업 링크(?a=출처 주문 id)로 들어온 떡국 예약만. 출처는 서버가 DB 로 다시 판정 (안 되면 특가 없이 그대로)
  const dealSource = reserve?.event.key === 'tteokguk' && body?.after ? await validDealSource(body.after, isTestMode()) : null;
  const priced = priceCart(body?.lines, catalog.menu, promo, catalog.gift, undefined, second, used, third, dealSource);
  if (!priced.ok) return bad(priced.error, 409);
  if (reserve) {
    const left = await reserveLeft(reserve.event);
    const dayLeft = left.days[reserve.day.date];
    const want = priced.value.lines.reduce((s, l) => s + l.qty, 0);
    if (dayLeft != null && want > dayLeft) return bad(dayLeft > 0 ? `${reserve.day.label} 예약은 ${dayLeft}개 남았어요. 수량을 줄여 주세요` : `${reserve.day.label} 예약이 다 찼어요`, 409);
    for (const c of reserve.event.items) {
      const n = left.items[c.id];
      const q = priced.value.lines.filter((l) => l.itemId === c.id).reduce((s, l) => s + l.qty, 0);
      if (n != null && q > n) return bad(n > 0 ? `${c.name} 예약은 ${n}개 남았어요. 수량을 줄여 주세요` : `${c.name} 예약이 다 찼어요`, 409);
    }
  }
  // 한정 수량 상품(비 올때 만두 전골 세트 오늘 10세트 등): 장바구니 수량이 남은 개수를 넘으면 막는다
  {
    const { jacheLimitLeft } = await import('@/lib/jache/limit.server');
    const left = await jacheLimitLeft();
    for (const [title, n] of Array.from(left)) {
      const want = priced.value.lines.filter((l) => l.title === title).reduce((s, l) => s + l.qty, 0);
      if (want > n) return bad(n > 0 ? `${title}는 오늘 ${n}세트 남았어요. 수량을 줄여 주세요` : `${title}는 오늘 준비한 수량이 다 나갔어요`, 409);
    }
  }

  // 주문 만들기 횟수 제한 (시험 모드는 운영 DB 를 쓰지 않으므로 건너뜀)
  if (!isTestMode()) {
    try {
      const okIp = await rateLimitHit(`jache-order-ip:${getClientIp(req)}`, 20, 3600);
      const ok = okIp && (await rateLimitHit(`jache-order-phone:${phone}`, 10, 3600));
      if (!ok) return bad(TRY_LATER_MESSAGE, 429);
    } catch (e) {
      return failClosed503('자체앱 주문 만들기', e instanceof Error ? e.message : String(e));
    }
  }

  const order = await orderStore().create({
    test: isTestMode(),
    phone,
    lines: priced.value.lines,
    listPrice: priced.value.listPrice,
    discountAmount: priced.value.discountAmount,
    totalAmount: priced.value.total,
    pickup,
    pickupLabel,
    requests: Array.from(new Set(requests)),
  });

  const okRes = NextResponse.json(
    {
      success: true,
      orderId: order.id,
      token: orderToken(order.id),
      amount: order.totalAmount,
      orderName: orderName(order.lines),
      clientKey: keys.clientKey,
      simulate: keys.simulate,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
  // 인증된 번호로 주문을 만들면 이 폰에 번호를 기억 (180일, 다음 주문엔 인증 없이)
  setRemember(okRes, phone);
  // 카카오로 들어왔는데 번호를 몰랐던 손님: 문자 인증한 이 번호를 카카오 계정에 묶는다(다음부터 카카오만으로)
  const kakaoId = getKakaoPending(req);
  if (kakaoId) {
    await saveKakaoLink(kakaoId, phone);
    clearKakaoPending(okRes);
  }
  return okRes;
}
