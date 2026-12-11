import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { supabase, must } from '../lib/supabase';
import { Badge, PageHead, State } from '../lib/ui';
import { useAuth } from '../lib/auth';
import { naira, dateTime, dateOnly, type Row } from '../lib/util';

export const ORDER_TONE: Record<string, 'good' | 'warn' | 'bad' | undefined> = { paid: 'good', pending: 'warn', refund_required: 'bad' };

export function Overview() {
  const { can } = useAuth();
  const query = useQuery({ queryKey: ['stats'], refetchInterval: 60_000, queryFn: async () => must(await supabase.rpc('admin_dashboard_stats')) as Row });
  const s = query.data;
  const money = s && 'revenue_kobo' in s;
  const days: Row[] = s?.sales_by_day ?? [];
  const peak = Math.max(1, ...days.map((d) => Number(d.revenue_kobo)));
  return (
    <>
      <PageHead eyebrow="Veedea control room" title="Overview" sub="Live figures from your database." />
      <State query={query}>
        {s && <>
          {money && Number(s.refunds_needed) > 0 && <div className="notice error">{s.refunds_needed} payment(s) could not be given seats and need a refund. {can('orders.view') && <Link to="/orders?status=refund_required">Review them</Link>}</div>}
          <div className="stats">
            {money && <div className="stat hero"><span>Ticket revenue</span><strong>{naira(s.revenue_kobo)}</strong></div>}
            {money && <Stat label="Tickets sold" value={s.tickets_sold} />}
            <Stat label="Tickets remaining" value={s.tickets_remaining} />
            {money && <Stat label="Completed payments" value={s.completed_payments} />}
            {money && <Stat label="Pending payments" value={s.pending_payments} />}
            <Stat label="Total films" value={s.total_movies} />
            <Stat label="Published films" value={s.published_movies} />
            <Stat label="Upcoming films" value={s.upcoming_movies} />
            <Stat label="Active cinemas" value={s.active_cinemas} />
            <Stat label="Active screenings" value={s.active_screenings} />
            <Stat label="Location enquiries" value={s.total_location_enquiries} />
            <Stat label="New enquiries" value={s.new_location_enquiries} />
          </div>
          {money && <>
            <div className="card">
              <h2>Sales, last 30 days</h2>
              <div className="bars" role="img" aria-label={`Daily ticket revenue for the last 30 days, highest ${naira(peak)}`}>
                {days.map((d) => <div key={d.day} style={{ height: `${(Number(d.revenue_kobo) / peak) * 100}%`, opacity: Number(d.revenue_kobo) ? 1 : 0.25 }} title={`${dateOnly(d.day)}: ${naira(d.revenue_kobo)}, ${d.tickets} ticket(s)`} />)}
              </div>
              <div className="axis"><span>{dateOnly(days[0]?.day)}</span><span>{dateOnly(days.at(-1)?.day)}</span></div>
            </div>
            <div className="cols">
              <div className="card"><h2>Recent purchases</h2>
                {(s.recent_purchases as Row[]).length === 0 && <p className="muted">No purchases yet.</p>}
                {(s.recent_purchases as Row[]).map((o) => <div className="list-row" key={o.reference}><div><div className="title-cell">{o.customer_name}</div><div className="muted">{o.film} · {o.quantity} ticket(s) · {dateTime(o.created_at)}</div></div><div style={{ textAlign: 'right' }}>{naira(o.total_kobo)}<br /><Badge tone={ORDER_TONE[o.status]}>{o.status.replace('_', ' ')}</Badge></div></div>)}
              </div>
              <div className="card"><h2>Recent transactions</h2>
                {(s.recent_transactions as Row[]).length === 0 && <p className="muted">No payments yet.</p>}
                {(s.recent_transactions as Row[]).map((p) => <div className="list-row" key={p.reference}><div><div className="title-cell">{p.reference}</div><div className="muted">{p.customer_name} · {p.channel ?? 'paystack'} · {dateTime(p.paid_at)}</div></div><strong>{naira(p.amount_kobo)}</strong></div>)}
              </div>
            </div>
          </>}
        </>}
      </State>
    </>
  );
}
const Stat = ({ label, value }: { label: string; value: unknown }) => <div className="stat"><span>{label}</span><strong>{Number(value ?? 0).toLocaleString()}</strong></div>;
