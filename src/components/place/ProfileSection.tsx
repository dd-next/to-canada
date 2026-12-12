import { useEffect, useState, type ReactNode } from 'react';

export interface ProfileSectionProps {
  id: string;
  /** Running section number, e.g. "03". */
  num: string;
  title: string;
  dek?: ReactNode;
  /** Right-aligned controls in the header (e.g. a profession picker). */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** A numbered profile section: kicker number, heavy title, serif dek, strong rule. */
export function ProfileSection({ id, num, title, dek, aside, children, className }: ProfileSectionProps) {
  return (
    <section id={id} className={['psec', className].filter(Boolean).join(' ')} aria-labelledby={`${id}-h`}>
      <header className="psec__head">
        <div className="psec__titles">
          <p className="psec__num mono" aria-hidden="true">
            {num}
          </p>
          <h2 id={`${id}-h`} className="psec__title">
            {title}
          </h2>
          {dek && <p className="psec__dek">{dek}</p>}
        </div>
        {aside && <div className="psec__aside">{aside}</div>}
      </header>
      {children}
    </section>
  );
}

/** Keep local evidence linkable within a numbered section. */
export function ProfileSubsection({ id, title, dek, children, className }: Omit<ProfileSectionProps, 'num' | 'aside'>) {
  return (
    <section id={id} className={['psubsection', className].filter(Boolean).join(' ')} aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`} className="h3">{title}</h3>
      {dek && <p className="ppanel__text">{dek}</p>}
      {children}
    </section>
  );
}

export interface NavItem {
  id: string;
  label: string;
}

/** Sticky mini-nav of the profile's sections with scroll-spy (aria-current on the section in view). */
export function SectionNav({ items, label }: { items: NavItem[]; label: string }) {
  const [current, setCurrent] = useState<string | null>(items[0]?.id ?? null);
  const key = items.map((i) => i.id).join('|');
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const els = key
      .split('|')
      .map((id) => document.getElementById(id))
      .filter((e): e is HTMLElement => !!e);
    // Vertical percentage margins resolve against viewport width. Use a narrow
    // band near the top third of the viewport, even on wide screens.
    let io: IntersectionObserver;
    const observe = () => {
      io?.disconnect();
      const bottom = Math.max(0, window.innerHeight - Math.max(150, Math.round(window.innerHeight * 0.35)));
      const visible = new Set<Element>();
      io = new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.add(e.target);
          else visible.delete(e.target);
        }
        const active = els.filter((el) => visible.has(el)).at(-1);
        if (active) setCurrent(active.id);
      }, { rootMargin: `-100px 0px -${bottom}px 0px`, threshold: 0 });
      els.forEach((el) => io.observe(el));
    };
    observe();
    window.addEventListener('resize', observe);
    return () => {
      window.removeEventListener('resize', observe);
      io.disconnect();
    };
  }, [key]);

  useEffect(() => {
    // keep the current item visible in the horizontally scrolling bar (mobile)
    const link = document.querySelector<HTMLElement>(`.pnav a[href="#${current}"]`);
    const bar = link?.closest('.pnav__list');
    if (!link || !bar) return;
    const l = link.offsetLeft;
    const r = l + link.offsetWidth;
    if (l < bar.scrollLeft || r > bar.scrollLeft + bar.clientWidth) bar.scrollTo({ left: Math.max(0, l - 24), behavior: 'auto' });
  }, [current]);

  return (
    <nav className="pnav" aria-label={label}>
      <ul className="pnav__list">
        {items.map((i) => (
          <li key={i.id}>
            <a href={`#${i.id}`} aria-current={current === i.id ? 'true' : undefined} onClick={() => setCurrent(i.id)}>
              {i.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
