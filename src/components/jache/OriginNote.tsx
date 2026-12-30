import { STORE_INFO } from '@/lib/constants';

/** 원산지 표시 (쇠고기 등은 법으로 표시해야 한다). 메뉴판·예약 화면 맨 아래 */
export function OriginNote() {
  return <p className="mt-10 break-keep text-xs leading-relaxed text-zinc-500">원산지: {STORE_INFO.origin}</p>;
}
