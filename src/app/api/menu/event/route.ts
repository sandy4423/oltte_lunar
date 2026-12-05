/** 한정 행사 남은 개수 — GET /api/menu/event → { left: {규칙id: 남은 개수} }. 화면 표시용, 실제 금액은 주문 때 서버가 다시 자른다 */
import { NextResponse } from 'next/server';
import { choiceFreeLeft } from '@/lib/jache/choiceFree.server';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ left: await choiceFreeLeft() }, { headers: { 'Cache-Control': 'no-store' } });
}
