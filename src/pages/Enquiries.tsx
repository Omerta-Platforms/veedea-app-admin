import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendly } from '../lib/supabase';
import { Badge, Modal, PageHead, State, useUi } from '../lib/ui';
import { useAuth } from '../lib/auth';
import { dateTime, matches, type Row } from '../lib/util';

const STATUSES = [['new', 'New'], ['reviewing', 'Reviewing'], ['interested', 'Interested'], ['screening_planned', 'Screening Planned'], ['resolved', 'Resolved']] as const;
const statusLabel = (s: string) => STATUSES.find(([v]) => v === s)?.[1] ?? s;

export function Enquiries() {
  const [tab, setTab] = useState<'requests' | 'demand' | 'messages'>('requests');
  return (
    <>
      <PageHead eyebrow="Sales" title="Enquiries" sub="Interest and messages from the website. An enquiry is never a ticket purchase." />
      <div className="tabs" role="tablist">
        {([['requests', 'Location requests'], ['demand', 'Demand by city'], ['messages', 'Contact messages']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'requests' ? <Requests /> : tab === 'demand' ? <Demand /> : <Messages />}
    </>
  );
}

function Requests() {
  const query = useQuery({ queryKey: ['location_enquiries'], queryFn: async () => must(await supabase.from('location_enquiries').select('*').order('created_at', { ascending: false }).limit(1000)) as Row[] });
  const [search, setSearch] = useState('');
  const [f, setF] = useState({ state: '', city: '', film_title: '', status: '' });
  const [open, setOpen] = useState<string | null>(null);
  const all = query.data ?? [];
  const rows = all.filter((r) => matches(r, search, ['full_name', 'email', 'phone', 'city']) && Object.entries(f).every(([k, v]) => !v || r[k] === v));
  const pick = (key: keyof typeof f, name: string) => (
    <select aria-label={name} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })}>
      <option value="">{name}: all</option>{[...new Set(all.map((r) => r[key] as string).filter(Boolean))].sort().map((v) => <option key={v} value={v}>{key === 'status' ? statusLabel(v) : v}</option>)}
    </select>
  );
  const selected = all.find((r) => r.id === open);
  return (
    <>
      <div className="toolbar">
        <input type="search" placeholder="Search name, email, phone or city…" aria-label="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
        {pick('state', 'State')}{pick('city', 'City')}{pick('film_title', 'Film')}{pick('status', 'Status')}
      </div>
      <State query={query} empty={!rows.length && (all.length ? 'Nothing matches these filters.' : 'No location requests yet.')}>
        <div className="table-wrap"><table>
          <thead><tr><th>Person</th><th>Location</th><th>Film</th><th>Tickets</th><th>Status</th><th /></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}>
              <td><div className="title-cell">{r.full_name}</div><div className="muted">{dateTime(r.created_at)}</div></td>
              <td>{r.city}, {r.state}</td><td>{r.film_title || 'Any film'}</td><td>{r.tickets_interested}</td>
              <td><Badge tone={r.status === 'new' ? 'bad' : r.status === 'resolved' ? 'good' : 'warn'}>{statusLabel(r.status)}</Badge></td>
              <td><div className="row"><button className="btn small" onClick={() => setOpen(r.id)}>Open</button></div></td>
            </tr>
          ))}</tbody>
        </table></div>
      </State>
      {selected && <Detail enquiry={selected} onClose={() => setOpen(null)} />}
    </>
  );
}

function Detail({ enquiry: e, onClose }: { enquiry: Row; onClose: () => void }) {
  const { session } = useAuth();
  const { toast } = useUi();
  const client = useQueryClient();
  const [note, setNote] = useState('');
  const notes = useQuery({ queryKey: ['notes', e.id], queryFn: async () => must(await supabase.from('enquiry_notes').select('*').eq('enquiry_id', e.id).order('created_at')) as Row[] });
  const setStatus = async (status: string) => {
    const { data, error } = await supabase.from('location_enquiries').update({ status }).eq('id', e.id).select('id');
    if (error || !data?.length) return toast(error ? friendly(error) : 'Your role does not allow this.', true);
    toast('Status updated.');
    client.invalidateQueries();
  };
  const addNote = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const { error } = await supabase.from('enquiry_notes').insert({ enquiry_id: e.id, author_id: session!.user.id, note: note.trim() });
    if (error) return toast(friendly(error), true);
    setNote('');
    notes.refetch();
  };
  return (
    <Modal title={e.full_name} onClose={onClose}>
      <div className="list-row"><span className="muted">Email</span><a href={`mailto:${e.email}`}>{e.email}</a></div>
      <div className="list-row"><span className="muted">Phone</span><span>{e.phone || '—'}</span></div>
      <div className="list-row"><span className="muted">Location</span><span>{e.city}, {e.state}</span></div>
      <div className="list-row"><span className="muted">Wants</span><span>{e.tickets_interested} ticket(s) · {e.film_title || 'any film'}</span></div>
      <div className="list-row"><span className="muted">Updates by email</span><span>{e.marketing_consent ? 'Agreed' : 'Not agreed — do not send marketing'}</span></div>
      <div className="field" style={{ margin: '16px 0' }}><label htmlFor="st">Status</label><select id="st" value={e.status} onChange={(ev) => setStatus(ev.target.value)}>{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
      <h2 style={{ marginBottom: 6 }}>Internal notes</h2>
      {notes.data?.map((n) => <div className="list-row" key={n.id}><span style={{ whiteSpace: 'pre-wrap' }}>{n.note}</span><span className="muted">{dateTime(n.created_at)}</span></div>)}
      <form onSubmit={addNote} className="field" style={{ marginTop: 10 }}>
        <textarea aria-label="New note" rows={2} required maxLength={2000} value={note} onChange={(ev) => setNote(ev.target.value)} />
        <button className="btn small" disabled={!note.trim()}>Add note</button>
      </form>
    </Modal>
  );
}

function Demand() {
  const query = useQuery({ queryKey: ['demand'], queryFn: async () => must(await supabase.rpc('enquiry_demand')) as Row[] });
  const [target, setTarget] = useState<Row | null>(null);
  const top = Math.max(1, ...(query.data ?? []).map((d) => Number(d.tickets_wanted)));
  return (
    <>
      <State query={query} empty={!query.data?.length && 'No demand to show yet.'}>
        <div className="table-wrap"><table>
          <thead><tr><th>City</th><th>Requests</th><th>Tickets wanted</th><th>Agreed to updates</th><th /></tr></thead>
          <tbody>{query.data?.map((d) => (
            <tr key={`${d.state}-${d.city}`}>
              <td><div className="title-cell">{d.city}</div><div className="muted">{d.state}</div></td>
              <td>{d.enquiries}</td>
              <td>{d.tickets_wanted}<div style={{ height: 5, width: `${(Number(d.tickets_wanted) / top) * 140}px`, background: 'var(--red)', borderRadius: 3 }} /></td>
              <td>{d.consenting}</td>
              <td><div className="row"><button className="btn small primary" disabled={!Number(d.consenting)} onClick={() => setTarget(d)}>Notify them</button></div></td>
            </tr>
          ))}</tbody>
        </table></div>
      </State>
      {target && <Announce place={target} onClose={() => setTarget(null)} />}
    </>
  );
}

function Announce({ place, onClose }: { place: Row; onClose: () => void }) {
  const { toast, confirm } = useUi();
  const [subject, setSubject] = useState(`Veedea is coming to ${place.city}`);
  const [body, setBody] = useState('');
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(await confirm('Queue this email?', `It goes only to people in ${place.city} who agreed to updates.`, 'Queue email'))) return;
    const { data, error } = await supabase.rpc('notify_enquiry_audience', { p_state: place.state, p_city: place.city, p_film_id: null, p_campaign: subject.trim(), p_subject: subject.trim(), p_body: body.trim() });
    if (error) return toast(friendly(error), true);
    toast(data ? `${data} email(s) queued.` : 'Everyone there has already received this subject.');
    onClose();
  };
  return (
    <Modal title={`Notify ${place.city}`} onClose={onClose}>
      <form className="form" onSubmit={send}>
        <div className="notice field full">Queued emails are sent by the website once email (Resend) is set up. The same subject is never sent to a person twice.</div>
        <div className="field full"><label htmlFor="sub">Subject</label><input id="sub" required maxLength={160} value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
        <div className="field full"><label htmlFor="msg">Message</label><textarea id="msg" rows={6} required maxLength={3000} value={body} onChange={(e) => setBody(e.target.value)} /></div>
        <div className="field full"><button className="btn primary">Queue email</button></div>
      </form>
    </Modal>
  );
}

function Messages() {
  const { toast } = useUi();
  const query = useQuery({ queryKey: ['company_enquiries'], queryFn: async () => must(await supabase.from('company_enquiries').select('*').order('created_at', { ascending: false }).limit(500)) as Row[] });
  const client = useQueryClient();
  const setStatus = async (id: string, status: string) => {
    const { error } = await supabase.from('company_enquiries').update({ status }).eq('id', id);
    if (error) return toast(friendly(error), true);
    client.invalidateQueries();
  };
  return (
    <State query={query} empty={!query.data?.length && 'No messages yet.'}>
      <div style={{ display: 'grid', gap: 12 }}>
        {query.data?.map((m) => (
          <article className="card" key={m.id}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div><strong>{m.subject || 'No subject'}</strong><div className="muted">{m.name} · <a href={`mailto:${m.email}`}>{m.email}</a> · {dateTime(m.created_at)}</div></div>
              <select aria-label={`Status of message from ${m.name}`} value={m.status} onChange={(e) => setStatus(m.id, e.target.value)}>
                {['new', 'reviewing', 'replied', 'closed'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <p style={{ marginTop: 12, whiteSpace: 'pre-wrap' }}>{m.message}</p>
          </article>
        ))}
      </div>
    </State>
  );
}
