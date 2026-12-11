import { useId, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { supabase, must, friendly } from './supabase';
import { Modal, PageHead, State, useUi } from './ui';
import { ImageField, removeImage } from './upload';
import { matches, slugify, type Row } from './util';

export interface Field {
  key: string;
  label: string;
  type?: 'text' | 'textarea' | 'number' | 'select' | 'checkbox' | 'date' | 'time' | 'datetime' | 'url' | 'email' | 'image' | 'tags' | 'cast';
  required?: boolean;
  full?: boolean;
  options?: { value: string; label: string }[];
  hint?: string;
  rows?: number;
  max?: number;
  /** image fields: the column holding the storage path */
  pathKey?: string;
  folder?: string;
  maxWidth?: number;
  show?: (values: Row) => boolean;
}

export interface ResourceConfig {
  table: string;
  eyebrow: string;
  title: string;
  sub?: string;
  noun: string;
  select?: string;
  order: { column: string; ascending?: boolean }[];
  searchKeys: string[];
  filters?: { label: string; value: string; test: (row: Row) => boolean }[];
  columns: { header: string; render: (row: Row) => ReactNode }[];
  fields: Field[];
  defaults: Row;
  /** column whose value seeds the web address (slug) of a new record */
  slugFrom?: string;
  /** adjust values just before saving, or throw to stop */
  prepare?: (values: Row) => Row;
  rowActions?: (row: Row, reload: () => void) => ReactNode;
  deleteWarning?: string;
}

/** List + search + create/edit/delete for one table. Permissions are enforced by the database. */
export function Resource(config: ResourceConfig) {
  const { toast, confirm } = useUi();
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState<Row | null>(null);

  const query = useQuery({
    queryKey: [config.table, config.select],
    queryFn: async () => {
      let q = supabase.from(config.table).select(config.select ?? '*');
      for (const o of config.order) q = q.order(o.column, { ascending: o.ascending ?? true });
      return must(await q.limit(1000)) as unknown as Row[];
    },
  });
  const reload = () => client.invalidateQueries();
  const test = config.filters?.find((f) => f.value === filter)?.test;
  const rows = (query.data ?? []).filter((r) => matches(r, search, config.searchKeys) && (!test || test(r)));

  const remove = async (row: Row) => {
    if (!(await confirm(`Delete ${config.noun}?`, config.deleteWarning ?? 'This cannot be undone.', 'Delete'))) return;
    const { data, error } = await supabase.from(config.table).delete().eq('id', row.id).select('id');
    if (error) return toast(friendly(error), true);
    if (!data?.length) return toast('Your role does not allow this.', true);
    for (const f of config.fields) if (f.type === 'image' && f.pathKey) await removeImage(row[f.pathKey]);
    toast(`${config.noun} deleted.`);
    reload();
  };

  return (
    <>
      <PageHead eyebrow={config.eyebrow} title={config.title} sub={config.sub}>
        <button className="btn primary" onClick={() => setEditing({ ...config.defaults })}><Plus size={16} /> New {config.noun}</button>
      </PageHead>
      <div className="toolbar">
        <input type="search" placeholder={`Search ${config.title.toLowerCase()}…`} aria-label="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
        {config.filters && (
          <select aria-label="Filter" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All</option>
            {config.filters.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        )}
      </div>
      <State query={query} empty={!rows.length && (query.data?.length ? 'Nothing matches your search.' : `No ${config.noun.toLowerCase()} yet.`)}>
        <div className="table-wrap">
          <table>
            <thead><tr>{config.columns.map((c) => <th key={c.header}>{c.header}</th>)}<th><span className="muted">Actions</span></th></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  {config.columns.map((c) => <td key={c.header}>{c.render(row)}</td>)}
                  <td><div className="row">
                    {config.rowActions?.(row, reload)}
                    <button className="btn small" onClick={() => setEditing(row)} aria-label="Edit"><Pencil size={14} /> Edit</button>
                    <button className="btn small danger" onClick={() => remove(row)} aria-label="Delete"><Trash2 size={14} /></button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </State>
      {editing && <Editor config={config} initial={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}

const castRows = (v: unknown): { name: string; role?: string }[] =>
  Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? { name: x } : x)) : [];

function toForm(config: ResourceConfig, row: Row): Row {
  const out: Row = {};
  for (const f of config.fields) {
    const v = row[f.key];
    if (f.type === 'tags') out[f.key] = Array.isArray(v) ? v.join(', ') : '';
    else if (f.type === 'cast') out[f.key] = castRows(v);
    else if (f.type === 'checkbox') out[f.key] = Boolean(v);
    else if (f.type === 'time') out[f.key] = String(v ?? '').slice(0, 5);
    // stored in UTC; edited as Nigerian time (UTC+1)
    else if (f.type === 'datetime') out[f.key] = v ? new Date(new Date(v).getTime() + 3_600_000).toISOString().slice(0, 16) : '';
    else out[f.key] = v ?? '';
    if (f.pathKey) out[f.pathKey] = row[f.pathKey] ?? null;
  }
  return out;
}

export function fromForm(fields: Field[], values: Row): Row {
  const out: Row = {};
  for (const f of fields) {
    const v = values[f.key];
    if (f.type === 'tags') out[f.key] = String(v).split(',').map((s) => s.trim()).filter(Boolean);
    else if (f.type === 'cast') out[f.key] = (v as { name: string; role?: string }[]).filter((c) => c.name.trim()).map((c) => ({ name: c.name.trim(), ...(c.role?.trim() ? { role: c.role.trim() } : {}) }));
    else if (f.type === 'checkbox') out[f.key] = Boolean(v);
    else if (f.type === 'number') out[f.key] = v === '' || v == null ? null : Number(v);
    else if (f.type === 'datetime') out[f.key] = v ? new Date(`${v}:00+01:00`).toISOString() : null;
    else if (f.type === 'date' || f.type === 'url' || f.type === 'email' || f.type === 'image') out[f.key] = String(v ?? '').trim() || null;
    else out[f.key] = typeof v === 'string' ? v.trim() : v;
    if (f.pathKey) out[f.pathKey] = values[f.pathKey] ?? null;
  }
  return out;
}

function Editor({ config, initial, onClose, onSaved }: { config: ResourceConfig; initial: Row; onClose: () => void; onSaved: () => void }) {
  const { toast } = useUi();
  const form = useId();
  const [values, setValues] = useState<Row>(() => toForm(config, initial));
  const [saving, setSaving] = useState(false);
  const [uploads, setUploads] = useState(0);
  const set = (patch: Row) => setValues((v) => ({ ...v, ...patch }));
  const isNew = !initial.id;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const visible = config.fields.filter((f) => !f.show || f.show(values));
      let payload = fromForm(visible, values);
      if (isNew && config.slugFrom) payload.slug = slugify(String(payload[config.slugFrom])) || crypto.randomUUID().slice(0, 8);
      if (config.prepare) payload = config.prepare(payload);
      const save = (p: Row) => isNew
        ? supabase.from(config.table).insert(p).select('id')
        : supabase.from(config.table).update(p).eq('id', initial.id).select('id');
      let result = await save(payload);
      if (result.error?.code === '23505' && payload.slug && /slug/.test(result.error.message)) {
        result = await save({ ...payload, slug: `${payload.slug}-${crypto.randomUUID().slice(0, 4)}` });
      }
      if (result.error) throw new Error(friendly(result.error));
      if (!result.data?.length) throw new Error('Your role does not allow this.');
      // only now is it safe to remove pictures that were replaced
      for (const f of config.fields) if (f.pathKey && initial[f.pathKey] && initial[f.pathKey] !== payload[f.pathKey]) await removeImage(initial[f.pathKey]);
      toast(`${config.noun} saved.`);
      onSaved();
    } catch (err) {
      toast((err as Error).message, true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`${isNew ? 'New' : 'Edit'} ${config.noun}`} onClose={onClose}
      footer={<><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" form={form} disabled={saving || uploads > 0}>{saving ? 'Saving…' : uploads ? 'Uploading…' : 'Save'}</button></>}>
      <form id={form} className="form" onSubmit={save}>
        {config.fields.filter((f) => !f.show || f.show(values)).map((f) => {
          const id = `${form}-${f.key}`;
          const common = { id, required: f.required, value: values[f.key] ?? '', onChange: (e: React.ChangeEvent<any>) => set({ [f.key]: e.target.value }) };
          if (f.type === 'image') return (
            <ImageField key={f.key} label={f.label} url={values[f.key] || null} folder={f.folder ?? config.table} maxWidth={f.maxWidth} hint={f.hint}
              onBusy={(b) => setUploads((n) => n + (b ? 1 : -1))} onChange={(url, path) => set({ [f.key]: url ?? '', ...(f.pathKey ? { [f.pathKey]: path } : {}) })} />
          );
          if (f.type === 'cast') return <CastEditor key={f.key} label={f.label} rows={values[f.key]} onChange={(rows) => set({ [f.key]: rows })} />;
          return (
            <div key={f.key} className={`field ${f.full || f.type === 'textarea' ? 'full' : ''}`}>
              {f.type === 'checkbox' ? (
                <label className="check"><input id={id} type="checkbox" checked={Boolean(values[f.key])} onChange={(e) => set({ [f.key]: e.target.checked })} />{f.label}</label>
              ) : <label htmlFor={id}>{f.label}{f.required ? ' *' : ''}</label>}
              {f.type === 'textarea' ? <textarea {...common} rows={f.rows ?? 3} maxLength={f.max} />
                : f.type === 'select' ? (
                  <select {...common}><option value="">Choose…</option>{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                ) : f.type === 'checkbox' ? null : (
                  <input {...common} type={f.type === 'datetime' ? 'datetime-local' : f.type === 'tags' ? 'text' : f.type ?? 'text'} maxLength={f.max} min={f.type === 'number' ? 0 : undefined} step={f.type === 'number' ? 'any' : undefined} />
                )}
              {f.hint && <small>{f.hint}</small>}
            </div>
          );
        })}
      </form>
    </Modal>
  );
}

function CastEditor({ label, rows, onChange }: { label: string; rows: { name: string; role?: string }[]; onChange: (r: { name: string; role?: string }[]) => void }) {
  const edit = (i: number, patch: Row) => onChange(rows.map((r, n) => (n === i ? { ...r, ...patch } : r)));
  return (
    <div className="field full">
      <span className="label">{label}</span>
      <div>
        {rows.map((r, i) => (
          <div className="cast-row" key={i}>
            <input aria-label="Actor name" placeholder="Name" value={r.name} onChange={(e) => edit(i, { name: e.target.value })} />
            <input aria-label="Character" placeholder="Character (optional)" value={r.role ?? ''} onChange={(e) => edit(i, { role: e.target.value })} />
            <button type="button" className="btn small danger" aria-label="Remove cast member" onClick={() => onChange(rows.filter((_, n) => n !== i))}><Trash2 size={14} /></button>
          </div>
        ))}
        <button type="button" className="btn small" onClick={() => onChange([...rows, { name: '', role: '' }])}><Plus size={14} /> Add cast member</button>
      </div>
    </div>
  );
}
