'use client';

import { useEffect, useState } from 'react';
import { Phone, UserPlus } from 'lucide-react';

/** Scroll reveal. Content stays visible without JS: the hiding rule only applies once `.oc-js` is set here. */
export function CardReveal() {
  useEffect(() => {
    const root = document.querySelector('.oc');
    if (!root) return;
    root.classList.add('oc-js');
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('is-in');
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.06 }
    );
    root.querySelectorAll('[data-reveal]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return null;
}

/** Phone-only dock: shows after the hero button scrolls away, hides again at the contact section. */
export function CardDock({ vcf, tel }: { vcf: string; tel: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const hero = document.getElementById('oc-hero-cta');
    const contact = document.getElementById('contact');
    if (!hero || !contact) return;
    const seen = { hero: true, contact: false };
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.target === hero) seen.hero = e.isIntersecting;
        if (e.target === contact) seen.contact = e.isIntersecting;
      }
      setShow(!seen.hero && !seen.contact);
    });
    io.observe(hero);
    io.observe(contact);
    return () => io.disconnect();
  }, []);

  return (
    <div
      aria-hidden={!show}
      className={
        'fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 lg:hidden transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ' +
        (show ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-6 opacity-0')
      }
    >
      <div className="flex items-center gap-1.5 rounded-full bg-[#171512] p-1.5 shadow-[0_18px_40px_-18px_rgba(40,28,10,0.7)]">
        <a
          href={vcf}
          download
          tabIndex={show ? 0 : -1}
          className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-[#ece6dc] text-[15px] font-semibold text-[#171512] active:scale-[0.98]"
        >
          <UserPlus className="h-[18px] w-[18px]" strokeWidth={2} />
          연락처 저장
        </a>
        <a
          href={`tel:${tel}`}
          tabIndex={show ? 0 : -1}
          aria-label="채승우에게 전화"
          className="flex h-11 w-14 items-center justify-center rounded-full text-[#ece6dc] active:scale-[0.96]"
        >
          <Phone className="h-[18px] w-[18px]" strokeWidth={2} />
        </a>
      </div>
    </div>
  );
}
