import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { supabase, must, friendly } from '../lib/supabase';
import { Badge, Modal, PageHead, State, useUi } from '../lib/ui';
import { useAuth } from '../lib/auth';
import { naira, dateTime, dateOnly, toCsv, download, matches, type Row } from '../lib/util';
import { ORDER_TONE } from './Overview';

const SELECT = '*, screenings!inner(film_id,cinema_id,venue_name,city,state,screening_date,screening_time,starts_at,status,films(title)), tickets(id,short_ref,seat_number,tier,status,used_at)';
const film = (o: Row) => o.screenings.films?.title ?? 'Unpublished film';
const label = (s: string) => s.replace('_', ' ');

async function loadOrders() {
  const all: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const page = must(await supabase.from('ticket_orders').select(SELECT).order('created_at', { ascending: false }).order('id').range(from, from + 999)) as unknown as Row[];
    all.push(...page);
    if (page.length < 1000) return all;
  }
}

export function Orders() {
  const { can } = useAuth();
  const [params] = useSearchParams();
  const [search, setSearch] = useState('');
  const [f, setF] = useState({ film: '', venue: '', city: '', date: '', status: params.get('status') ?? '' });
  const [open, setOpen] = useState<string | null>(null);
  const query = useQuery({ queryKey: ['orders'], queryFn: loadOrders });
  const all = query.data ?? [];
  const rows = all.map((o) => ({ ...o, refs: (o.tickets as Row[]).map((t) => t.short_ref).join(' ') }) as Row).filter((o) =>
    matches(o, search, ['reference', 'customer_name', 'customer_email', 'customer_phone', 'refs']) &&
    (!f.film || film(o) === f.film) && (!f.venue || o.screenings.venue_name === f.venue) && (!f.city || o.screenings.city === f.city) &&
    (!f.date || o.screenings.screening_date === f.date) && (!f.status || o.status === f.status));
  const options = (get: (o: Row) => string) => [...new Set(all.map(get))].sort();
  const paid = rows.filter((o) => o.status === 'paid');
  const pick = (key: keyof typeof f, name: string, values: string[]) => (
    <select aria-label={name} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })}>
      <option value="">{name}: all</option>{values.map((v) => <option key={v} value={v}>{label(v)}</option>)}
    </select>
  );
  const exportCsv = () => download(`veedea-sales-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows.map((o) => ({
    Reference: o.reference, Status: o.status, Customer: o.customer_name, Email: o.customer_email, Phone: o.customer_phone, Film: film(o),
    Venue: o.screenings.venue_name, City: o.screenings.city, State: o.screenings.state, 'Screening date': o.screenings.screening_date,
    'Screening time': o.screenings.screening_time, Quantity: o.quantity, 'VIP quantity': o.vip_quantity, 'Tickets (NGN)': o.subtotal_kobo / 100, 'Fee (NGN)': o.fee_kobo / 100,
    'Total paid (NGN)': o.total_kobo / 100, 'Ticket references': o.refs, 'Created (UTC)': o.created_at, 'Paid (UTC)': o.paid_at ?? '',
  }))));
  const selected = all.find((o) => o.id === open);

  return (
    <>
      <PageHead eyebrow="Sales" title="Orders & tickets" sub={`${rows.length} order(s) shown. ${paid.reduce((n, o) => n + o.quantity, 0)} paid ticket(s), ${naira(paid.reduce((n, o) => n + Number(o.subtotal_kobo), 0))} ticket revenue.`}>
        {can('orders.export') && <button className="btn" disabled={!rows.length} onClick={exportCsv}><Download size={16} /> Export CSV</button>}
      </PageHead>
      <div className="toolbar">
        <input type="search" placeholder="Search name, email, phone or reference…" aria-label="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
        {pick('film', 'Film', options(film))}
        {pick('venue', 'Cinema / venue', options((o) => o.screenings.venue_name))}
        {pick('city', 'City', options((o) => o.screenings.city))}
        {pick('status', 'Payment', ['paid', 'pending', 'expired', 'cancelled', 'refund_required', 'refunded'])}
        <input type="date" aria-label="Screening date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
      </div>
      <State query={query} empty={!rows.length && (all.length ? 'No orders match these filters.' : 'No orders yet.')}>
        <div className="table-wrap"><table>
          <thead><tr><th>Order</th><th>Customer</th><th>Screening</th><th>Qty</th><th>Total</th><th>Payment</th><th /></tr></thead>
          <tbody>{rows.slice(0, 300).map((o) => (
            <tr key={o.id}>
              <td><div className="title-cell">{o.reference}</div><div className="muted">{dateTime(o.created_at)}</div></td>
              <td><div>{o.customer_name}</div><div className="muted">{o.customer_email}</div></td>
              <td><div>{film(o)}</div><div className="muted">{o.screenings.venue_name}, {o.screenings.city} · {dateOnly(o.screenings.screening_date)}</div></td>
              <td>{o.quantity}{o.vip_quantity > 0 && <div className="vip-text">{o.vip_quantity} VIP</div>}</td>
              <td>{naira(o.total_kobo)}</td>
              <td><Badge tone={ORDER_TONE[o.status]}>{label(o.status)}</Badge></td>
              <td><div className="row"><button className="btn small" onClick={() => setOpen(o.id)}>View</button></div></td>
            </tr>
          ))}</tbody>
        </table></div>
        {rows.length > 300 && <p className="muted">Showing the newest 300. Narrow the filters to see others; the export includes all {rows.length}.</p>}
      </State>
      {selected && <OrderDetail order={selected} onClose={() => setOpen(null)} />}
    </>
  );
}

function OrderDetail({ order: o, onClose }: { order: Row; onClose: () => void }) {
  const { can } = useAuth();
  const { toast, confirm } = useUi();
  const client = useQueryClient();
  const act = async (fn: 'refund_order' | 'resend_ticket_email', ok: string) => {
    const { error } = await supabase.rpc(fn, { p_order_id: o.id });
    if (error) return toast(friendly(error), true);
    toast(ok);
    client.invalidateQueries();
  };
  const refund = async () => {
    if (await confirm('Mark as refunded?', `First send ${naira(o.total_kobo)} back from your Paystack dashboard (reference ${o.reference}). This button only records it: the tickets are cancelled and the seats go back on sale.`, 'Mark refunded'))
      await act('refund_order', 'Order marked as refunded.');
  };
  const tickets = [...(o.tickets as Row[])].sort((a, b) => a.seat_number - b.seat_number);
  return (
    <Modal title={o.reference} onClose={onClose} footer={can('tickets.manage') && <>
      {o.status === 'paid' && <button className="btn" onClick={() => act('resend_ticket_email', 'Ticket email queued. It goes out with the next email run.')}>Resend ticket email</button>}
      {(o.status === 'paid' || o.status === 'refund_required') && <button className="btn danger" onClick={refund}>Mark refunded</button>}
    </>}>
      <div className="list-row"><span className="muted">Payment</span><Badge tone={ORDER_TONE[o.status]}>{label(o.status)}</Badge></div>
      <div className="list-row"><span className="muted">Customer</span><span style={{ textAlign: 'right' }}>{o.customer_name}<br />{o.customer_email}<br />{o.customer_phone}</span></div>
      <div className="list-row"><span className="muted">Screening</span><span style={{ textAlign: 'right' }}>{film(o)}<br />{o.screenings.venue_name}, {o.screenings.city}<br />{dateTime(o.screenings.starts_at)}</span></div>
      <div className="list-row"><span className="muted">Tickets + fee</span><span>{naira(o.subtotal_kobo)} + {naira(o.fee_kobo)} = <strong>{naira(o.total_kobo)}</strong></span></div>
      <div className="list-row"><span className="muted">Paid</span><span>{dateTime(o.paid_at)}</span></div>
      <h2 style={{ margin: '18px 0 6px' }}>Tickets</h2>
      {!tickets.length && <p className="muted">No tickets: they are only issued after Paystack confirms payment.</p>}
      {tickets.map((t) => <div className="list-row" key={t.id}><span><strong>{t.short_ref}</strong> <span className="muted">ticket {t.seat_number}</span>{t.tier === 'vip' && <span className="vip-tag">VIP</span>}</span><span>{t.used_at && <span className="muted">{dateTime(t.used_at)} </span>}<Badge tone={t.status === 'valid' ? 'good' : t.status === 'cancelled' ? 'bad' : 'warn'}>{t.status}</Badge></span></div>)}
    </Modal>
  );
}
