import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { supabase, must, friendly } from '../lib/supabase';
import { Badge, Modal, PageHead, State, useUi } from '../lib/ui';
import { ROLE_LABELS } from '../lib/auth';
import type { Row } from '../lib/util';

const ASSIGNABLE = Object.keys(ROLE_LABELS).filter((r) => r !== 'owner');
const PERMISSIONS: [string, string][] = [
  ['dashboard.view', 'See overview'], ['movies.manage', 'Films'], ['featured.manage', 'Featured film'], ['media.manage', 'Website images'], ['journal.manage', 'Journal'],
  ['cinemas.manage', 'Partner cinemas'], ['events.manage', 'Veedea events'], ['screenings.manage', 'Screenings'], ['orders.view', 'See orders and money'],
  ['orders.export', 'Export sales'], ['tickets.manage', 'Refunds and resending'], ['tickets.scan', 'Scan tickets'], ['ticket_design.manage', 'Ticket design'],
  ['enquiries.manage', 'Enquiries'], ['customers.view', 'Customers'], ['settings.manage', 'Contact and social'], ['logs.view', 'Activity log'],
];

async function staffApi(body: Row) {
  const { data } = await supabase.auth.getSession();
  const res = await fetch('/api/staff', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token}` }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok || !json) throw new Error(json?.error ?? 'The staff service is not available. Check the server environment variables.');
}

export function Staff() {
  const { toast, confirm } = useUi();
  const client = useQueryClient();
  const [tab, setTab] = useState<'people' | 'roles'>('people');
  const [adding, setAdding] = useState(false);
  const [resetting, setResetting] = useState<Row | null>(null);
  const people = useQuery({ queryKey: ['staff'], queryFn: async () => must(await supabase.rpc('staff_list')) as Row[] });
  const grants = useQuery({ queryKey: ['role_permissions'], queryFn: async () => must(await supabase.from('role_permissions').select('role,permission')) as Row[] });

  const done = (error: { message: string; code?: string } | null, ok: string) => {
    if (error) toast(friendly(error), true); else toast(ok);
    client.invalidateQueries();
  };
  const update = async (p: Row, patch: Row, ok: string) => done((await supabase.from('user_roles').update(patch).eq('user_id', p.user_id)).error, ok);
  const toggle = async (p: Row) => {
    if (p.is_active && !(await confirm('Disable this account?', `${p.email} loses all dashboard access immediately.`, 'Disable'))) return;
    await update(p, { is_active: !p.is_active }, p.is_active ? 'Account disabled.' : 'Account enabled.');
  };
  const remove = async (p: Row) => {
    if (await confirm('Remove from staff?', `${p.email} will no longer be a staff member.`, 'Remove'))
      done((await supabase.from('user_roles').delete().eq('user_id', p.user_id)).error, 'Staff member removed.');
  };
  const grant = async (role: string, permission: string, on: boolean) =>
    done((on ? await supabase.from('role_permissions').insert({ role, permission }) : await supabase.from('role_permissions').delete().eq('role', role).eq('permission', permission)).error, 'Permission updated.');
  const has = (role: string, permission: string) => grants.data?.some((g) => g.role === role && g.permission === permission) ?? false;

  return (
    <>
      <PageHead eyebrow="Admin" title="Staff & roles" sub="Only the owner can see this page. The owner account cannot be changed or removed.">
        <button className="btn primary" onClick={() => setAdding(true)}><Plus size={16} /> Add staff</button>
      </PageHead>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'people'} onClick={() => setTab('people')}>People</button>
        <button role="tab" aria-selected={tab === 'roles'} onClick={() => setTab('roles')}>What each role can do</button>
      </div>
      {tab === 'people' ? (
        <State query={people}>
          <div className="table-wrap"><table>
            <thead><tr><th>Person</th><th>Role</th><th>Status</th><th /></tr></thead>
            <tbody>{people.data?.map((p) => (
              <tr key={p.user_id}>
                <td><div className="title-cell">{p.full_name || p.email}</div><div className="muted">{p.email}</div></td>
                <td>{p.role === 'owner' ? 'Owner' : <select aria-label={`Role for ${p.email}`} value={p.role} onChange={(e) => update(p, { role: e.target.value }, 'Role changed.')}>{ASSIGNABLE.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select>}</td>
                <td><Badge tone={p.is_active ? 'good' : 'bad'}>{p.is_active ? 'Active' : 'Disabled'}</Badge></td>
                <td>{p.role !== 'owner' && <div className="row">
                  <button className="btn small" onClick={() => setResetting(p)}>Set password</button>
                  <button className="btn small" onClick={() => toggle(p)}>{p.is_active ? 'Disable' : 'Enable'}</button>
                  <button className="btn small danger" onClick={() => remove(p)}>Remove</button>
                </div>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </State>
      ) : (
        <State query={grants}>
          <div className="table-wrap"><table>
            <thead><tr><th>Permission</th>{ASSIGNABLE.map((r) => <th key={r}>{ROLE_LABELS[r]}</th>)}</tr></thead>
            <tbody>{PERMISSIONS.map(([key, name]) => (
              <tr key={key}><td>{name}</td>{ASSIGNABLE.map((r) => <td key={r}><input type="checkbox" aria-label={`${ROLE_LABELS[r]}: ${name}`} checked={has(r, key)} onChange={(e) => grant(r, key, e.target.checked)} /></td>)}</tr>
            ))}</tbody>
          </table></div>
        </State>
      )}
      {adding && <AccountForm onClose={() => setAdding(false)} onDone={(m) => { setAdding(false); toast(m); client.invalidateQueries(); }} />}
      {resetting && <AccountForm person={resetting} onClose={() => setResetting(null)} onDone={(m) => { setResetting(null); toast(m); }} />}
    </>
  );
}

function AccountForm({ person, onClose, onDone }: { person?: Row; onClose: () => void; onDone: (message: string) => void }) {
  const { toast } = useUi();
  const [v, setV] = useState({ fullName: '', email: '', password: '', role: 'gate_staff' });
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await staffApi(person ? { action: 'password', userId: person.user_id, password: v.password } : { action: 'create', ...v });
      onDone(person ? 'Password set.' : 'Staff account created. Send them the dashboard address, their email and password.');
    } catch (err) { toast((err as Error).message, true); setBusy(false); }
  };
  const input = (key: keyof typeof v, label: string, type: string, extra: object = {}) => (
    <div className="field full"><label htmlFor={key}>{label}</label><input id={key} type={type} required value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} {...extra} /></div>
  );
  return (
    <Modal title={person ? `New password: ${person.email}` : 'Add staff'} narrow onClose={onClose}>
      <form className="form" onSubmit={submit}>
        {!person && <>{input('fullName', 'Full name', 'text')}{input('email', 'Email', 'email', { autoComplete: 'off' })}</>}
        {input('password', person ? 'New password' : 'Temporary password', 'text', { minLength: 10, autoComplete: 'off' })}
        {!person && <div className="field full"><label htmlFor="role">Role</label><select id="role" value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })}>{ASSIGNABLE.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select></div>}
        <div className="field full"><button className="btn primary" disabled={busy}>{busy ? 'Working…' : person ? 'Set password' : 'Create account'}</button></div>
      </form>
    </Modal>
  );
}
