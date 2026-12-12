import type { CSSProperties, ReactNode } from 'react';
import type { Metadata } from 'next';
import Image from 'next/image';
import { Archivo, Noto_Sans_KR } from 'next/font/google';
import { ArrowDown, ArrowUpRight, Mail, MessageSquare, Phone, UserPlus } from 'lucide-react';
import { CardDock, CardReveal } from './CardMotion';
import './card.css';

// Business-card QR target (https://olttefood.com/card). Static; src/middleware.ts does not match this path.
// Plan: plans/2026-12-12-명함-QR-회사소개-페이지.md
// Copy rules (owner): 만두 is takeout/delivery only, never "made the filling ourselves", no "컴포즈 옆".

const display = Archivo({
  subsets: ['latin'],
  weight: 'variable',
  axes: ['wdth'],
  display: 'swap',
  variable: '--font-oc-display',
});
const sans = Noto_Sans_KR({ subsets: ['latin'], weight: 'variable', display: 'swap' });

const TITLE = 'OLTTE F&B | 올때만두, 올때빙수';
const DESC = '송도 8공구의 만두집과 빙수 카페. 네이버 플레이스, 주문, 오시는 길, 연락처.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESC,
  alternates: { canonical: 'https://www.olttefood.com/card' },
  openGraph: {
    title: TITLE,
    description: DESC,
    url: 'https://www.olttefood.com/card',
    siteName: 'OLTTE F&B',
    images: [{ url: '/card/og.png', width: 1200, height: 630, alt: 'OLTTE F&B 올때만두 올때빙수' }],
    locale: 'ko_KR',
    type: 'website',
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESC, images: ['/card/og.png'] },
};

const OWNER = {
  name: '채승우',
  role: 'CEO',
  mobile: '010-3580-4423',
  email: 'oltte4423@gmail.com',
  address: '인천광역시 연수구 랜드마크로 113 후문상가 109호',
  vcf: '/card/oltte-ceo.vcf',
};
const TEL = OWNER.mobile.replace(/-/g, '');

const MANDU = {
  place: 'https://m.place.naver.com/restaurant/2031106531',
  map: 'https://map.naver.com/p/entry/place/2031106531',
  order: 'https://toss.place/_p/bGynOJ0Bc',
  instagram: 'https://www.instagram.com/olttae_/',
  kakao: 'https://pf.kakao.com/_xmKULn',
  phone: '0507-1477-4425',
};
const BINGSU = {
  place: 'https://m.place.naver.com/restaurant/2089013118',
  map: 'https://map.naver.com/p/entry/place/2089013118',
  order: 'https://store.payhere.in/olttebs1',
  fruit: 'https://fresh.olttefood.com',
  instagram: 'https://www.instagram.com/cafe.olttae/',
  kakao: 'https://pf.kakao.com/_zkxcBX',
  phone: '0507-1326-4424',
};

const MANDU_MENU = [
  { src: '/card/mandu-wang-kimchi.jpg', name: '왕 김치만두' },
  { src: '/card/mandu-hotpot-cool.jpg', name: '시원 만두전골' },
  { src: '/card/mandu-hotpot-spicy.jpg', name: '얼큰 만두전골' },
  { src: '/card/mandu-buljjol.jpg', name: '송도 불쫄면' },
];

const i = (n: number) => ({ '--i': n }) as CSSProperties;

const btnPrimary =
  'inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#171512] px-6 text-[15px] font-semibold text-[#f1ece3] transition duration-300 hover:bg-[#35302a] active:scale-[0.98]';
const btnGhost =
  'inline-flex h-12 items-center justify-center gap-2 rounded-full border border-[#171512]/25 px-6 text-[15px] font-semibold transition duration-300 hover:border-[#171512] active:scale-[0.98]';

function Out({ href, children, className }: { href: string; children: ReactNode; className: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  );
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[4.25rem_1fr] gap-y-2 border-t border-[color:var(--line)] pt-5 text-[15px] leading-relaxed">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-[color:var(--ink-2)]">{k}</dt>
          <dd className="font-medium tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Plate({
  src,
  alt,
  caption,
  sizes,
  stretch,
  bleed,
}: {
  src: string;
  alt: string;
  caption: string;
  sizes: string;
  /** desktop: grow to the height of the neighbouring plate */
  stretch?: boolean;
  /** phone: the photo runs edge to edge, so the caption needs its own side padding */
  bleed?: boolean;
}) {
  return (
    <figure className={stretch ? 'flex h-full flex-col' : undefined}>
      <div className={`oc-zoom relative aspect-[4/3] overflow-hidden bg-[#d6cebf] ${stretch ? 'lg:aspect-auto lg:flex-1' : ''}`}>
        <Image src={src} alt={alt} fill sizes={sizes} className="object-cover" />
      </div>
      <figcaption className={`mt-2.5 text-[14px] font-medium ${bleed ? 'px-5 sm:px-0' : ''}`}>{caption}</figcaption>
    </figure>
  );
}

export default function CardPage() {
  return (
    <div className={`oc ${sans.className} ${display.variable}`}>
      <CardReveal />

      {/* Front of the card */}
      <header className="mx-auto flex min-h-[100dvh] max-w-[1400px] flex-col px-5 pb-8 pt-7 sm:px-8 lg:px-12 lg:pb-12 lg:pt-7">
        <nav aria-label="바로가기" className="oc-fade hidden items-center justify-end gap-9 text-[15px] font-medium lg:flex" style={i(5)}>
          <a href="#mandu" className="transition-colors duration-300 hover:text-[color:var(--accent)]">올때만두</a>
          <a href="#bingsu" className="transition-colors duration-300 hover:text-[color:var(--accent)]">올때빙수</a>
          <a href="#map" className="transition-colors duration-300 hover:text-[color:var(--accent)]">오시는 길</a>
          <a href="#contact" className="transition-colors duration-300 hover:text-[color:var(--accent)]">연락처</a>
        </nav>

        <h1 aria-label="OLTTE F&B" className="oc-display oc-wordmark text-[21.4vw] lg:mt-5 lg:flex lg:gap-[0.26em] lg:text-[min(12.8vw,182px)]">
          <span className="oc-rise block" style={i(0)}>
            <span>OLTTE</span>
          </span>
          <span className="oc-rise block" style={i(1)}>
            <span>F&amp;B</span>
          </span>
        </h1>

        <div className="mt-6 flex flex-1 flex-col gap-8 lg:mt-10 lg:grid lg:grid-cols-12 lg:gap-8">
          <div className="mt-auto lg:col-span-4 lg:mt-0 lg:flex lg:flex-col lg:justify-end">
            <p className="oc-fade max-w-[23em] text-[17px] leading-[1.7] text-[color:var(--ink-2)] lg:text-[19px]" style={i(3)}>
              송도 8공구에서 만두집과 빙수 카페를 합니다. 만두는 가게에서 직접 빚고, 과일은 경매에서 직접 받아 옵니다.
            </p>
            <div id="oc-hero-cta" className="oc-fade mt-6 flex items-center gap-6" style={i(4)}>
              <a href={OWNER.vcf} download className={btnPrimary}>
                <UserPlus className="h-[18px] w-[18px]" strokeWidth={2} />
                연락처 저장
              </a>
              <a href="#map" className="oc-link text-[15px] font-semibold">
                오시는 길
              </a>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 lg:col-span-7 lg:col-start-6 lg:mt-0 lg:gap-4 lg:self-end">
            <a href="#mandu" className="group block">
              <div className="oc-unveil oc-zoom relative aspect-[3/4] overflow-hidden lg:aspect-[4/5] bg-[#55524e]" style={i(2)}>
                <Image src="/card/mandu-wang.jpg" alt="대나무 찜기에 담긴 올때만두 왕 고기만두" fill priority sizes="(min-width:1024px) 400px, 50vw" className="object-cover object-[46%_50%]" />
              </div>
              <span className="oc-fade mt-3 flex items-center justify-between" style={i(5)}>
                <Image src="/images/logo.png" alt="올때만두" width={1000} height={230} className="h-[26px] w-auto lg:h-9" />
                <ArrowDown className="h-4 w-4 transition-transform duration-500 group-hover:translate-y-1" strokeWidth={2} />
              </span>
            </a>
            <a href="#bingsu" className="group block">
              <div className="oc-unveil oc-zoom relative aspect-[3/4] overflow-hidden lg:aspect-[4/5] bg-[#eadfce]" style={i(3)}>
                <Image src="/card/bingsu-melon.jpg" alt="놋그릇에 담긴 올때빙수 프리미엄 메론빙수" fill priority sizes="(min-width:1024px) 400px, 50vw" className="object-cover object-[40%_50%]" />
              </div>
              <span className="oc-fade mt-3 flex items-center justify-between" style={i(6)}>
                <Image src="/card/bingsu-logo-dark.png" alt="올때빙수" width={531} height={141} className="h-[24px] w-auto lg:h-[34px]" />
                <ArrowDown className="h-4 w-4 transition-transform duration-500 group-hover:translate-y-1" strokeWidth={2} />
              </span>
            </a>
          </div>
        </div>
      </header>

      <main>
        {/* 올때만두: big plate first, text stays put on desktop while the menu scrolls */}
        <section id="mandu" className="mx-auto max-w-[1400px] px-5 pb-24 pt-16 sm:px-8 lg:px-12 lg:pb-40 lg:pt-32">
          <div className="grid gap-y-10 lg:grid-cols-12 lg:gap-x-8 lg:gap-y-14">
            <div data-reveal className="-mx-5 sm:mx-0 lg:col-span-7 lg:col-start-6 lg:row-start-1 lg:self-start">
              <Plate src="/card/mandu-wang.jpg" alt="반으로 가른 왕 고기만두" caption="왕 고기만두" sizes="(min-width:1024px) 760px, 100vw" bleed />
            </div>

            <div data-reveal className="lg:sticky lg:top-12 lg:col-span-4 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:self-start">
              <Image src="/images/logo.png" alt="올때만두" width={1000} height={230} className="h-11 w-auto lg:h-12" />
              <h2 className="mt-7 text-balance text-[30px] font-extrabold leading-[1.22] tracking-[-0.035em] lg:text-[42px]">
                만두와 쫄면의 환상적인 조합
              </h2>
              <p className="mt-5 max-w-[26em] text-[16px] leading-[1.8] text-[color:var(--ink-2)] lg:text-[17px]">
                만두는 전부 가게에서 직접 빚습니다. 왕만두는 반죽부터 직접 합니다. 같은 고기만두라도 왕만두와 교자는 속이 달라서, 둘 다 드셔 보시길 권합니다.
              </p>
              <div className="mt-8">
                <Facts
                  rows={[
                    ['영업', '09:00 ~ 21:00'],
                    ['휴무', '매주 화요일'],
                    ['이용', '포장, 배달 전문'],
                    ['전화', <a key="t" href={`tel:${MANDU.phone.replace(/-/g, '')}`} className="oc-link">{MANDU.phone}</a>],
                  ]}
                />
              </div>
              <div className="mt-8 flex flex-wrap gap-2.5">
                <Out href={MANDU.place} className={btnPrimary}>
                  네이버 플레이스 <ArrowUpRight className="h-4 w-4" strokeWidth={2} />
                </Out>
                <Out href={MANDU.order} className={btnGhost}>
                  미리 주문
                </Out>
              </div>
              <div className="mt-6 flex gap-6 text-[14px] font-medium">
                <Out href={MANDU.instagram} className="oc-link">인스타그램</Out>
                <Out href={MANDU.kakao} className="oc-link">카카오톡 채널</Out>
              </div>
            </div>

            <div data-reveal className="oc-strip -mx-5 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 sm:-mx-8 sm:scroll-px-8 sm:px-8 lg:col-span-7 lg:col-start-6 lg:row-start-2 lg:mx-0 lg:grid lg:grid-cols-2 lg:gap-x-4 lg:gap-y-10 lg:overflow-visible lg:px-0">
              {MANDU_MENU.map((m) => (
                <div key={m.src} className="w-[74%] shrink-0 snap-start sm:w-[44%] lg:w-auto">
                  <Plate src={m.src} alt={m.name} caption={m.name} sizes="(min-width:1024px) 380px, 74vw" />
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 올때빙수: words first, then one large plate with two beside it */}
        <section id="bingsu" className="mx-auto max-w-[1400px] px-5 pb-24 sm:px-8 lg:px-12 lg:pb-40">
          <div data-reveal className="max-w-[40rem]">
            <Image src="/card/bingsu-logo-dark.png" alt="올때빙수" width={531} height={141} className="h-10 w-auto lg:h-11" />
            <h2 className="mt-7 text-balance text-[30px] font-extrabold leading-[1.22] tracking-[-0.035em] lg:text-[42px]">
              계절이 올 때, 올때빙수
            </h2>
            <p className="mt-5 max-w-[27em] text-[16px] leading-[1.8] text-[color:var(--ink-2)] lg:text-[17px]">
              과일은 경매에서 직접 받아 옵니다. 그 과일로 빙수를 올리고 주스를 갑니다. 팥죽과 커피, 빵도 있습니다.
            </p>
          </div>

          <div className="mt-10 grid gap-3 lg:mt-14 lg:grid-cols-12 lg:gap-4">
            <div data-reveal className="-mx-5 sm:mx-0 lg:col-span-8">
              <Plate src="/card/bingsu-melon.jpg" alt="프리미엄 메론빙수" caption="프리미엄 메론빙수" sizes="(min-width:1024px) 860px, 100vw" bleed />
            </div>
            <div className="grid grid-cols-2 gap-3 lg:col-span-4 lg:grid-cols-1 lg:grid-rows-2 lg:gap-4">
              <div data-reveal style={i(1)}>
                <Plate src="/card/bingsu-milk.jpg" alt="시그니처 우유빙수" caption="시그니처 우유빙수" sizes="(min-width:1024px) 420px, 50vw" stretch />
              </div>
              <div data-reveal style={i(2)}>
                <Plate src="/card/bingsu-injeolmi.jpg" alt="눈꽃 인절미빙수" caption="눈꽃 인절미빙수" sizes="(min-width:1024px) 420px, 50vw" stretch />
              </div>
            </div>
          </div>

          <div data-reveal className="mt-12 grid gap-8 lg:mt-16 lg:grid-cols-12 lg:items-end lg:gap-8">
            <div className="lg:col-span-5">
              <Facts
                rows={[
                  ['영업', '평일 07:00, 주말 08:00 ~ 22:00'],
                  ['휴무', '매주 화요일'],
                  ['이용', '매장, 포장, 배달'],
                  ['전화', <a key="t" href={`tel:${BINGSU.phone.replace(/-/g, '')}`} className="oc-link">{BINGSU.phone}</a>],
                ]}
              />
            </div>
            <div className="lg:col-span-6 lg:col-start-7">
              <div className="flex flex-wrap gap-2.5">
                <Out href={BINGSU.place} className={btnPrimary}>
                  네이버 플레이스 <ArrowUpRight className="h-4 w-4" strokeWidth={2} />
                </Out>
                <Out href={BINGSU.order} className={btnGhost}>
                  주문하기
                </Out>
                <Out href={BINGSU.fruit} className={btnGhost}>
                  제철 과일 주문
                </Out>
              </div>
              <div className="mt-6 flex gap-6 text-[14px] font-medium">
                <Out href={BINGSU.instagram} className="oc-link">인스타그램</Out>
                <Out href={BINGSU.kakao} className="oc-link">카카오톡 채널</Out>
              </div>
            </div>
          </div>
        </section>

        {/* 오시는 길 */}
        <section id="map" className="mx-auto max-w-[1400px] px-5 sm:px-8 lg:px-12">
          <div className="border-t border-[color:var(--line)] py-20 lg:grid lg:grid-cols-12 lg:gap-8 lg:py-32">
            <div data-reveal className="lg:col-span-6">
              <p className="text-[15px] font-medium text-[color:var(--ink-2)]">오시는 길</p>
              <h2 className="mt-4 text-[32px] font-extrabold leading-[1.2] tracking-[-0.035em] lg:text-[52px]">
                인천 연수구
                <br />
                랜드마크로 113
              </h2>
              <p className="mt-4 text-pretty text-[16px] leading-[1.8] text-[color:var(--ink-2)] lg:text-[17px]">
                e편한세상송도 후문상가. 두 가게가 같은 상가에 있습니다.
              </p>
            </div>
            <div className="mt-12 grid gap-10 sm:grid-cols-2 lg:col-span-5 lg:col-start-8 lg:mt-0 lg:grid-cols-1 lg:content-end lg:gap-10">
              <div data-reveal style={i(1)}>
                <h3 className="text-[19px] font-bold tracking-[-0.02em]">올때만두</h3>
                <p className="mt-2 text-[15px] leading-[1.75] text-[color:var(--ink-2)]">
                  사거리 모서리. 송도달빛지구대(파출소) 대각선 맞은편입니다.
                </p>
                <Out href={MANDU.map} className="oc-link mt-4 inline-flex items-center gap-1 text-[15px] font-semibold">
                  네이버 지도 <ArrowUpRight className="h-4 w-4" strokeWidth={2} />
                </Out>
              </div>
              <div data-reveal style={i(2)}>
                <h3 className="text-[19px] font-bold tracking-[-0.02em]">올때빙수</h3>
                <p className="mt-2 text-[15px] leading-[1.75] text-[color:var(--ink-2)]">
                  GS프레시 오른쪽, 간판 없는 가게입니다.
                </p>
                <Out href={BINGSU.map} className="oc-link mt-4 inline-flex items-center gap-1 text-[15px] font-semibold">
                  네이버 지도 <ArrowUpRight className="h-4 w-4" strokeWidth={2} />
                </Out>
              </div>
            </div>
          </div>
        </section>

        {/* Back of the card */}
        <section id="contact" className="bg-[color:var(--paper-2)]">
          <div className="mx-auto grid max-w-[1400px] gap-12 px-5 py-20 sm:px-8 lg:grid-cols-12 lg:items-center lg:gap-8 lg:px-12 lg:py-32">
            <div data-reveal className="lg:col-span-6">
              <div className="oc-bizcard relative mx-auto w-full max-w-[560px]">
                <p className="oc-display absolute right-[6.5%] top-[9%] text-[clamp(11px,2.6vw,15px)] font-black tracking-[-0.02em]">OLTTE F&amp;B</p>
                <div className="absolute bottom-[11%] left-[6.5%] right-[6.5%] border-l-[3px] border-[color:var(--accent)] pl-[4.5%]">
                  <p className="text-[clamp(20px,5.6vw,30px)] font-bold leading-none tracking-[0.18em]">
                    {OWNER.name}
                    <span className="ml-2 text-[0.5em] font-normal tracking-normal">{OWNER.role}</span>
                  </p>
                  <dl className="mt-[5%] grid grid-cols-[1.4em_1fr] gap-y-[0.45em] text-[clamp(11px,3vw,15.5px)] leading-snug">
                    <dt className="font-bold">M</dt>
                    <dd className="tabular-nums">{OWNER.mobile}</dd>
                    <dt className="font-bold">E</dt>
                    <dd>{OWNER.email}</dd>
                    <dt className="font-bold">A</dt>
                    <dd>{OWNER.address}</dd>
                  </dl>
                </div>
              </div>
            </div>

            <div data-reveal style={i(1)} className="lg:col-span-5 lg:col-start-8">
              <h2 className="text-[30px] font-extrabold leading-[1.22] tracking-[-0.035em] lg:text-[42px]">편하게 연락 주세요</h2>
              <p className="mt-4 text-[16px] leading-[1.8] text-[color:var(--ink-2)] lg:text-[17px]">
                {OWNER.name}, OLTTE F&amp;B 대표
              </p>
              <div className="mt-8 grid max-w-[26rem] grid-cols-3 gap-2.5">
                <a href={OWNER.vcf} download className={`${btnPrimary} col-span-3`}>
                  <UserPlus className="h-[18px] w-[18px]" strokeWidth={2} />
                  연락처 저장
                </a>
                <a href={`tel:${TEL}`} className={`${btnGhost} !px-0`}>
                  <Phone className="h-[17px] w-[17px]" strokeWidth={2} />
                  전화
                </a>
                <a href={`sms:${TEL}`} className={`${btnGhost} !px-0`}>
                  <MessageSquare className="h-[17px] w-[17px]" strokeWidth={2} />
                  문자
                </a>
                <a href={`mailto:${OWNER.email}`} className={`${btnGhost} !px-0`}>
                  <Mail className="h-[17px] w-[17px]" strokeWidth={2} />
                  메일
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[color:var(--paper-2)]">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between border-t border-[color:var(--line)] px-5 pb-28 pt-6 text-[13px] text-[color:var(--ink-2)] sm:px-8 lg:px-12 lg:pb-8">
          <span className="oc-display font-black tracking-[-0.01em] text-[color:var(--ink)]">OLTTE F&amp;B</span>
          <span>올때만두, 올때빙수</span>
        </div>
      </footer>

      <CardDock vcf={OWNER.vcf} tel={TEL} />
    </div>
  );
}
