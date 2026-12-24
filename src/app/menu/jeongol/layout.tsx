import type { Metadata } from 'next';
import { RESERVE_EVENTS } from '@/lib/jache/reserve';

// 카톡 미리보기 — 그림(public/og-jeongol-1227.png)에 값·날짜가 박혀 있다. 날짜를 바꾸면 그림도 새 파일 이름으로 바꾼다
const TITLE = '올때만두 만두전골 예약';
// 지난 날(12/24)은 빼고 「12/25(금)~12/27(일)」처럼 보여 준다
const DAYS = RESERVE_EVENTS.jeongol.days.filter((d) => d.date >= '2026-12-25');
const DESC = `${DAYS[0].label}~${DAYS[DAYS.length - 1].label} 오후 3시~밤 9시 수령`;
const IMG = 'https://www.olttefood.com/og-jeongol-1227.png';
export const metadata: Metadata = {
  title: TITLE,
  description: DESC,
  robots: { index: false, follow: false },
  openGraph: { title: TITLE, description: DESC, url: 'https://www.olttefood.com/menu/jeongol', siteName: '올때만두', locale: 'ko_KR', type: 'website', images: [{ url: IMG, width: 1200, height: 600, alt: '만두전골' }] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESC, images: [IMG] },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
