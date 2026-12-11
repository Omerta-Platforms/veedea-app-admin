import { useEffect, useState, type ComponentType } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { LayoutDashboard, Film, Star, Images, Newspaper, Building2, PartyPopper, CalendarClock, Receipt, Users, Ticket, Inbox, ScanLine, ShieldCheck, History, Settings, UserCog, Menu, LogOut, ExternalLink } from 'lucide-react';
import { useAuth, ROLE_LABELS } from './lib/auth';
import { configured, supabase, SITE_URL } from './lib/supabase';
import { Login } from './pages/Login';
import { Overview } from './pages/Overview';
import { Films, Journal, Cinemas, Events } from './pages/Content';
import { Featured } from './pages/Featured';
import { Media } from './pages/Media';
import { Screenings } from './pages/Screenings';
import { Orders } from './pages/Orders';
import { Customers, Activity, TicketDesign, SiteSettings, Account } from './pages/Misc';
import { Enquiries } from './pages/Enquiries';
import { Scanner } from './pages/Scanner';
import { Staff } from './pages/Staff';

interface Page { path: string; label: string; group: string; icon: ComponentType<{ size?: number }>; permission?: string; element: ComponentType }

export const PAGES: Page[] = [
  { path: '/', label: 'Overview', group: 'Home', icon: LayoutDashboard, permission: 'dashboard.view', element: Overview },
  { path: '/scanner', label: 'Scan tickets', group: 'Home', icon: ScanLine, permission: 'tickets.scan', element: Scanner },
  { path: '/films', label: 'Films', group: 'Content', icon: Film, permission: 'movies.manage', element: Films },
  { path: '/featured', label: 'Featured film', group: 'Content', icon: Star, permission: 'featured.manage', element: Featured },
  { path: '/images', label: 'Website images', group: 'Content', icon: Images, permission: 'media.manage', element: Media },
  { path: '/journal', label: 'Journal', group: 'Content', icon: Newspaper, permission: 'journal.manage', element: Journal },
  { path: '/cinemas', label: 'Partner cinemas', group: 'Screenings', icon: Building2, permission: 'cinemas.manage', element: Cinemas },
  { path: '/events', label: 'Veedea events', group: 'Screenings', icon: PartyPopper, permission: 'events.manage', element: Events },
  { path: '/screenings', label: 'Screenings', group: 'Screenings', icon: CalendarClock, permission: 'screenings.manage', element: Screenings },
  { path: '/orders', label: 'Orders & tickets', group: 'Sales', icon: Receipt, permission: 'orders.view', element: Orders },
  { path: '/customers', label: 'Customers', group: 'Sales', icon: Users, permission: 'customers.view', element: Customers },
  { path: '/ticket-design', label: 'Ticket design', group: 'Sales', icon: Ticket, permission: 'ticket_design.manage', element: TicketDesign },
  { path: '/enquiries', label: 'Enquiries', group: 'Sales', icon: Inbox, permission: 'enquiries.manage', element: Enquiries },
  { path: '/staff', label: 'Staff & roles', group: 'Admin', icon: ShieldCheck, permission: 'staff.manage', element: Staff },
  { path: '/activity', label: 'Activity log', group: 'Admin', icon: History, permission: 'logs.view', element: Activity },
  { path: '/settings', label: 'Contact & social', group: 'Admin', icon: Settings, permission: 'settings.manage', element: SiteSettings },
  { path: '/account', label: 'My account', group: 'Admin', icon: UserCog, element: Account },
];

export function App() {
  const { loading, session, staff, error, can } = useAuth();
  if (!configured) return <Message title="Setup needed" text="Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to this project's environment variables, then redeploy." />;
  if (loading) return <div className="login" aria-busy="true"><img src="/logo.webp" alt="Veedea" width={170} /></div>;
  if (!session) return <Login />;
  if (error) return <Message title="Could not load your account" text={error} signOut />;
  if (!staff) return <Message title="No dashboard access" text="This account has no staff role, or it has been disabled. Ask the owner for access." signOut />;
  const allowed = PAGES.filter((p) => !p.permission || can(p.permission));
  return <Shell pages={allowed} />;
}

function Message({ title, text, signOut }: { title: string; text: string; signOut?: boolean }) {
  return (
    <div className="login"><div className="card" style={{ maxWidth: 420, display: 'grid', gap: 14 }}>
      <h2>{title}</h2><p>{text}</p>
      {signOut && <button className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button>}
    </div></div>
  );
}

function Shell({ pages }: { pages: Page[] }) {
  const { staff, session, can } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);

  const badges = useQuery({
    queryKey: ['badges', staff?.role],
    refetchInterval: 60_000,
    queryFn: async () => {
      const count = async (table: string, status: string) =>
        (await supabase.from(table).select('id', { count: 'exact', head: true }).eq('status', status)).count ?? 0;
      return {
        '/enquiries': can('enquiries.manage') ? (await count('location_enquiries', 'new')) + (await count('company_enquiries', 'new')) : 0,
        '/orders': can('orders.view') ? await count('ticket_orders', 'refund_required') : 0,
      } as Record<string, number>;
    },
  });
  const groups = [...new Set(pages.map((p) => p.group))];
  const home = pages[0]?.path ?? '/account';

  return (
    <div className="shell">
      <header className="topbar"><img src="/logo.webp" alt="Veedea" /><button className="btn ghost" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}><Menu size={20} /></button></header>
      <aside className={`sidebar ${open ? 'open' : ''}`} onClick={(e) => { if (e.target === e.currentTarget || (e.target as Element).closest('a')) setOpen(false); }}>
        <img className="logo" src="/logo.webp" alt="Veedea" />
        <nav aria-label="Dashboard">
          {groups.map((g) => (
            <div key={g}>
              <div className="nav-group">{g}</div>
              {pages.filter((p) => p.group === g).map((p) => (
                <NavLink key={p.path} to={p.path} end className="nav-link">
                  <p.icon size={16} /> {p.label}
                  {badges.data?.[p.path] ? <span className="count">{badges.data[p.path]}</span> : null}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div style={{ padding: '0 10px 10px' }}><strong>{ROLE_LABELS[staff!.role]}</strong><div className="muted" style={{ overflowWrap: 'anywhere' }}>{session!.user.email}</div></div>
          {SITE_URL && <a className="nav-link" href={SITE_URL} target="_blank" rel="noreferrer"><ExternalLink size={16} /> View website</a>}
          <button className="nav-link btn ghost" style={{ border: 0, justifyContent: 'flex-start', width: '100%' }} onClick={() => supabase.auth.signOut()}><LogOut size={16} /> Sign out</button>
        </div>
      </aside>
      <main className="main" onClick={() => open && setOpen(false)}>
        <Routes>
          {pages.map((p) => <Route key={p.path} path={p.path} element={<p.element />} />)}
          <Route path="*" element={<Navigate to={home} replace />} />
        </Routes>
      </main>
    </div>
  );
}
