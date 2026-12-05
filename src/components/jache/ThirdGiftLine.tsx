import { Gift } from 'lucide-react';
import { GIFT_NAME, THIRD_GIFT_UNTIL_LABEL } from '@/lib/jache/gift';

/** 3번째 주문 제로식혜 증정 한 줄 (메뉴 화면: 이번 주문 / 완료 화면: 다음 주문). 대상이 아니면 부르는 쪽이 안 그린다 */
export function ThirdGiftLine({ next = false, className = '' }: { next?: boolean; className?: string }) {
  return (
    <p className={`flex items-center gap-1.5 text-[13px] font-semibold text-brand-dark ${className}`}>
      <Gift className="h-4 w-4 shrink-0" strokeWidth={2.25} />
      {next ? '3번째 주문엔' : '이번 3번째 주문'} {GIFT_NAME} 1개 증정 · {THIRD_GIFT_UNTIL_LABEL}
    </p>
  );
}
