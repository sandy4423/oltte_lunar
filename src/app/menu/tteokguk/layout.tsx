import type { Metadata } from 'next';
import { RESERVE_EVENTS } from '@/lib/jache/reserve';

// 카톡 미리보기 — 그림(public/og-tteokguk-1230.png)에 값·날짜가 박혀 있다. 날짜·값을 바꾸면 그림도 새 파일 이름으로 바꾼다
const TITLE = '올때만두 새해 떡국용 만두 예약';
const DESC = `${RESERVE_EVENTS.tteokguk.days.map((d) => d.label).join('·')} 수령`;
const IMG = 'https://www.olttefood.com/og-tteokguk-1230.png';
export const metadata: Metadata = {
  title: TITLE,
  description: DESC,
  robots: { index: false, follow: false },
  openGraph: { title: TITLE, description: DESC, url: 'https://www.olttefood.com/menu/tteokguk', siteName: '올때만두', locale: 'ko_KR', type: 'website', images: [{ url: IMG, width: 1200, height: 600, alt: '떡국용 만두' }] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESC, images: [IMG] },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
