import { useEffect, useRef } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { IMMIGRATION_NAV, SERVICES_NAV, STUDY_NAV } from '../nav';
import '../styles/hub.css';

/** Compatibility links keep all public query/hash state without persisting answers. */
export function LegacyRedirect({ to }: { to: string }) {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: to, search, hash }} replace />;
}

const hubs = {
  immigration: { links: IMMIGRATION_NAV, label: 'Immigration sections' },
  services: { links: SERVICES_NAV, label: 'Services sections' },
  study: { links: STUDY_NAV, label: 'Study sections' },
};

export default function HubLayout({ section }: { section: keyof typeof hubs }) {
  const { pathname, hash } = useLocation();
  const { links, label } = hubs[section];
  const navList = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const list = navList.current;
    const active = list?.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!list || !active) return;
    const revealActive = () => {
      const left = active.getBoundingClientRect().left - list.getBoundingClientRect().left;
      const right = left + active.offsetWidth;
      const fade = section === 'study' && list.scrollWidth > list.clientWidth ? 24 : 0;
      if (left < 0 || right > list.clientWidth - fade) list.scrollTo({ left: Math.max(0, list.scrollLeft + left - 16) });
    };
    revealActive();
    if (section !== 'study') return;
    const updateFade = () => list.toggleAttribute('data-more', list.scrollLeft + list.clientWidth < list.scrollWidth - 1);
    const observer = new ResizeObserver(() => {
      revealActive();
      updateFade();
    });
    observer.observe(list);
    observer.observe(active);
    list.addEventListener('scroll', updateFade, { passive: true });
    return () => {
      observer.disconnect();
      list.removeEventListener('scroll', updateFade);
    };
  }, [pathname, section]);
  useEffect(() => {
    if (!hash) return;
    let id: string;
    try { id = decodeURIComponent(hash.slice(1)); } catch { return; }
    // Lazy pages and datasets may arrive after the browser's initial anchor scroll.
    const scroll = () => {
      const target = document.getElementById(id);
      if (!target) return false;
      target.scrollIntoView({ block: 'start' });
      return true;
    };
    const observer = new MutationObserver(() => { if (scroll()) observer.disconnect(); });
    const frame = requestAnimationFrame(() => {
      if (!scroll()) observer.observe(document.getElementById('main')!, { childList: true, subtree: true });
    });
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [pathname, hash]);
  return (
    <div className={`hub hub--${section}`}>
      <nav className="hub-nav" aria-label={label}>
        <ul ref={navList}>
          {links.map((link) => <li key={link.to}><NavLink end to={link.to}>{link.label}</NavLink></li>)}
        </ul>
      </nav>
      <Outlet />
    </div>
  );
}
