import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { supabase, must, friendly } from '../lib/supabase';
import { Badge, PageHead, State, useUi } from '../lib/ui';
import { naira, dateTime, matches, type Row } from '../lib/util';

export function Customers() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const query = useQuery({
    queryKey: ['customers', search, page],
    queryFn: async () => must(await supabase.rpc('admin_list_customers', { p_search: search.trim() || null, p_limit: 50, p_offset: page * 50 })) as Row[],
  });
  const orders = useQuery({
    queryKey: ['customer-history'],
    queryFn: async () => must(await supabase.from('ticket_orders').select('reference,customer_email,status,quantity,total_kobo,created_at').order('created_at', { ascending: false }).limit(1000)) as Row[],
    retry: false,
  });
  const [open, setOpen] = useState('');
  return (
    <>
      <PageHead eyebrow="Sales" title="Customers" sub="People who have started or completed a ticket order." />
      <div className="toolbar"><input type="search" placeholder="Search name or email…" aria-label="Search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} /></div>
      <State query={query} empty={!query.data?.length && (search || page ? 'No more matching customers.' : 'No customers yet.')}>
        <div className="table-wrap"><table>
          <thead><tr><th>Customer</th><th>Phone</th><th>Account</th><th>Paid orders</th><th>Tickets</th><th>Spent</th><th>Last order</th></tr></thead>
          <tbody>{query.data?.map((c) => {
            const history = (orders.data ?? []).filter((o) => o.customer_email.toLowerCase() === c.email);
            return [
              <tr key={c.email}>
                <td><div className="title-cell">{c.full_name}</div><div className="muted">{c.email}</div>
                  {history.length > 0 && <button className="btn small ghost" aria-expanded={open === c.email} onClick={() => setOpen(open === c.email ? '' : c.email)}>Booking history</button>}</td>
                <td>{c.phone}</td>
                <td><Badge tone={c.registered ? 'good' : undefined}>{c.registered ? 'Registered' : 'Guest'}</Badge></td>
                <td>{c.orders}</td><td>{c.tickets}</td><td>{naira(c.total_spent_kobo)}</td><td>{dateTime(c.last_order_at)}</td>
              </tr>,
              open === c.email && <tr key={`${c.email}-history`}><td colSpan={7}>{history.map((o) => <div className="list-row" key={o.reference}><span><strong>{o.reference}</strong> <span className="muted">{dateTime(o.created_at)}</span></span><span>{o.quantity} ticket(s) · {naira(o.total_kobo)} <Badge>{o.status.replace('_', ' ')}</Badge></span></div>)}</td></tr>,
            ];
          })}</tbody>
        </table></div>
      </State>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn small" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
        <button className="btn small" disabled={(query.data?.length ?? 0) < 50} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </>
  );
}

export function Activity() {
  const [search, setSearch] = useState('');
  const query = useQuery({ queryKey: ['activity'], queryFn: async () => must(await supabase.from('admin_activity_logs').select('*').order('created_at', { ascending: false }).limit(500)) as Row[] });
  const rows = (query.data ?? []).filter((r) => matches(r, search, ['actor_email', 'action', 'entity_type', 'details.label']));
  return (
    <>
      <PageHead eyebrow="Admin" title="Activity log" sub="The latest 500 changes: who did what, and when." />
      <div className="toolbar"><input type="search" placeholder="Search person, action or item…" aria-label="Search" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
      <State query={query} empty={!rows.length && 'No activity to show.'}>
        <div className="table-wrap"><table>
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Item</th><th>Changed</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><td>{dateTime(r.created_at)}</td><td>{r.actor_email ?? 'System'}</td><td><Badge>{r.action}</Badge></td><td><div>{r.details?.label}</div><div className="muted">{r.entity_type.replace(/_/g, ' ')}</div></td><td className="muted">{r.details?.changed?.join(', ')}</td></tr>)}</tbody>
        </table></div>
      </State>
    </>
  );
}

const THEMES: Record<string, { accent: string; bg: string; text: string }> = {
  'veedea-red': { accent: '#e1001e', bg: '#0b0b0b', text: '#f5f5f5' },
  'obsidian-gold': { accent: '#c9a24b', bg: '#0b0b0b', text: '#f5f1e6' },
};

export function TicketDesign() {
  const { toast } = useUi();
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['ticket_settings'], queryFn: async () => must(await supabase.from('ticket_settings').select('*').eq('id', 1).single()) as Row });
  const [values, setValues] = useState<Row | null>(null);
  const [qr, setQr] = useState('');
  useEffect(() => { QRCode.toDataURL('SAMPLE-NOT-A-TICKET', { width: 280, margin: 1 }).then(setQr); }, []);
  const v = values ?? query.data;
  const theme = THEMES[v?.theme] ?? THEMES['veedea-red']!;
  const set = (patch: Row) => setValues({ ...v!, ...patch });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const { data, error } = await supabase.from('ticket_settings').update({ theme: v!.theme, headline: v!.headline.trim(), venue_note: v!.venue_note.trim(), admission_rules: v!.admission_rules.trim() }).eq('id', 1).select('id');
    if (error || !data?.length) return toast(error ? friendly(error) : 'Your role does not allow this.', true);
    toast('Ticket design saved.');
    setValues(null);
    client.invalidateQueries({ queryKey: ['ticket_settings'] });
  };
  return (
    <>
      <PageHead eyebrow="Sales" title="Ticket design" sub="The preview uses sample details. Customers' tickets use their real film, venue and code." />
      <State query={query}>
        {v && <>
          <div style={{ background: theme.bg, color: theme.text, border: `1px solid ${theme.accent}`, borderTop: `4px solid ${theme.accent}`, display: 'flex', flexWrap: 'wrap', maxWidth: 820, marginBottom: 20 }}>
            <div style={{ padding: 20, display: 'grid', gap: 12, flex: '1 1 320px' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}><img src="/logo.webp" alt="Veedea" style={{ height: 26 }} /><span style={{ fontSize: 11, letterSpacing: 2, color: theme.accent }}>{String(v.headline).toUpperCase()}</span></div>
              <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start', gap: 16 }}>
                <div style={{ width: 96, height: 128, background: '#222', display: 'grid', placeItems: 'center', fontSize: 11, color: '#888', flexShrink: 0 }}>Poster</div>
                <div><h2>The Last Light</h2><div style={{ opacity: 0.8, fontSize: 13 }}>16+ · Sat, 12 Dec 2026 · 6:00 PM</div><strong>Sample Cinema</strong><div style={{ opacity: 0.8, fontSize: 13 }}>1 Sample Road, Ikeja, Lagos</div></div>
              </div>
              <div style={{ borderTop: '1px dashed #444', paddingTop: 10, fontSize: 13 }}>Name <strong>Ada Sample</strong> · Ticket 1 of 2 · Ref <strong>VT-SAMPLE00</strong></div>
              <div style={{ fontSize: 11, opacity: 0.65 }}>{[v.venue_note, v.admission_rules].filter(Boolean).join(' ')}</div>
            </div>
            <div style={{ borderLeft: '2px dashed #444', padding: 16, display: 'grid', placeItems: 'center', flex: '0 0 auto', margin: '0 auto' }}>{qr && <img src={qr} alt="Sample QR code" width={150} height={150} />}</div>
          </div>
          <form className="card form" onSubmit={save} style={{ maxWidth: 820 }}>
            <div className="field"><label htmlFor="theme">Colour theme</label><select id="theme" value={v.theme} onChange={(e) => set({ theme: e.target.value })}><option value="veedea-red">Veedea red</option><option value="obsidian-gold">Obsidian gold</option></select></div>
            <div className="field"><label htmlFor="headline">Headline</label><input id="headline" required minLength={3} maxLength={100} value={v.headline} onChange={(e) => set({ headline: e.target.value })} /></div>
            <div className="field full"><label htmlFor="note">Venue note</label><textarea id="note" rows={2} maxLength={300} value={v.venue_note} onChange={(e) => set({ venue_note: e.target.value })} /></div>
            <div className="field full"><label htmlFor="rules">Admission rules</label><textarea id="rules" rows={3} maxLength={600} value={v.admission_rules} onChange={(e) => set({ admission_rules: e.target.value })} /></div>
            <div className="field full"><button className="btn primary" disabled={!values}>Save design</button></div>
          </form>
        </>}
      </State>
    </>
  );
}

const CONTACT = [['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['address', 'Address', 'text'], ['hours', 'Opening hours', 'text']] as const;
const SOCIAL = [['instagram', 'Instagram'], ['facebook', 'Facebook'], ['x', 'X'], ['youtube', 'YouTube'], ['tiktok', 'TikTok']] as const;

export function SiteSettings() {
  const { toast } = useUi();
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['site_settings'], queryFn: async () => must(await supabase.from('site_settings').select('key,value').in('key', ['contact', 'social'])) as Row[] });
  const [edits, setEdits] = useState<{ contact: Row; social: Row } | null>(null);
  const stored = (key: string): Row => query.data?.find((r) => r.key === key)?.value ?? {};
  const v = edits ?? { contact: stored('contact'), social: stored('social') };
  const set = (group: 'contact' | 'social', key: string, value: string) => setEdits({ ...v, [group]: { ...v[group], [key]: value } });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const { data, error } = await supabase.from('site_settings').upsert([{ key: 'contact', value: v.contact }, { key: 'social', value: v.social }]).select('key');
    if (error || !data?.length) return toast(error ? friendly(error) : 'Your role does not allow this.', true);
    toast('Saved. Refresh the website to see it.');
    setEdits(null);
    client.invalidateQueries({ queryKey: ['site_settings'] });
  };
  return (
    <>
      <PageHead eyebrow="Admin" title="Contact & social" sub="Empty fields stay hidden on the website." />
      <State query={query}>
        <form className="card form" onSubmit={save} style={{ maxWidth: 820 }}>
          {CONTACT.map(([k, label, type]) => <div className="field" key={k}><label htmlFor={k}>{label}</label><input id={k} type={type} value={v.contact[k] ?? ''} onChange={(e) => set('contact', k, e.target.value)} /></div>)}
          {SOCIAL.map(([k, label]) => <div className="field" key={k}><label htmlFor={k}>{label} link</label><input id={k} type="url" placeholder="https://" value={v.social[k] ?? ''} onChange={(e) => set('social', k, e.target.value)} /></div>)}
          <div className="field full"><button className="btn primary" disabled={!edits}>Save</button></div>
        </form>
      </State>
    </>
  );
}

export function Account() {
  const { toast } = useUi();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== again) return toast('The two passwords do not match.', true);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return toast(error.message, true);
    setPassword(''); setAgain('');
    toast('Password changed.');
  };
  return (
    <>
      <PageHead eyebrow="Admin" title="My account" />
      <form className="card form" onSubmit={save} style={{ maxWidth: 520 }}>
        <div className="field full"><label htmlFor="p1">New password</label><input id="p1" type="password" autoComplete="new-password" minLength={10} required value={password} onChange={(e) => setPassword(e.target.value)} /><small>At least 10 characters.</small></div>
        <div className="field full"><label htmlFor="p2">Repeat it</label><input id="p2" type="password" autoComplete="new-password" minLength={10} required value={again} onChange={(e) => setAgain(e.target.value)} /></div>
        <div className="field full"><button className="btn primary">Change password</button></div>
      </form>
    </>
  );
}
