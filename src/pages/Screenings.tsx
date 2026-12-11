import { useQuery } from '@tanstack/react-query';
import { Resource } from '../lib/resource';
import { supabase, must, friendly } from '../lib/supabase';
import { Badge, State, useUi } from '../lib/ui';
import { useAuth } from '../lib/auth';
import { naira, dateTime, type Row } from '../lib/util';

const TONE: Record<string, 'good' | 'warn' | 'bad' | undefined> = { published: 'good', cancelled: 'bad', closed: 'warn' };

export function Screenings() {
  const { can } = useAuth();
  const { toast, confirm } = useUi();
  const lists = useQuery({
    queryKey: ['screening-options'],
    queryFn: async () => ({
      films: must(await supabase.from('films').select('id,title,is_published').order('title')) as Row[],
      cinemas: must(await supabase.from('cinemas').select('id,name,city').order('name')) as Row[],
      events: must(await supabase.from('events').select('id,title,city').order('title')) as Row[],
    }),
  });
  const d = lists.data;

  const setStatus = async (row: Row, status: string, reload: () => void) => {
    const sold = (row.sold_count as number) + (row.vip_sold_count as number);
    const ok = status === 'cancelled'
      ? await confirm('Cancel this screening?', sold ? `${sold} ticket(s) have been sold. They will be refused at the door. Refund those customers in Paystack, then mark each order refunded under Orders.` : 'It will be removed from sale.', 'Cancel screening')
      : true;
    if (!ok) return;
    const { data, error } = await supabase.from('screenings').update({ status }).eq('id', row.id).select('id');
    if (error || !data?.length) return toast(error ? friendly(error) : 'Your role does not allow this.', true);
    toast(status === 'published' ? 'Screening is on sale.' : `Screening ${status === 'draft' ? 'taken off sale' : status}.`);
    reload();
  };

  if (!d) return <State query={lists}>{null}</State>;
  return (
    <Resource table="screenings" noun="screening" eyebrow="Screenings" title="Screenings" sub="Each screening has its own prices and seats. Set VIP seats above 0 to offer VIP. Times are Nigerian time."
      select="*, films(title)" order={[{ column: 'starts_at', ascending: false }]} searchKeys={['films.title', 'venue_name', 'city', 'state']}
      defaults={{ status: 'draft', screening_type: 'partner_cinema', vip_capacity: 0 }}
      filters={[
        { label: 'Upcoming', value: 'up', test: (r) => new Date(r.starts_at) > new Date() },
        { label: 'Past', value: 'past', test: (r) => new Date(r.starts_at) <= new Date() },
        { label: 'Draft', value: 'draft', test: (r) => r.status === 'draft' },
        { label: 'On sale', value: 'published', test: (r) => r.status === 'published' },
        { label: 'Cancelled', value: 'cancelled', test: (r) => r.status === 'cancelled' },
      ]}
      columns={[
        { header: 'Film', render: (r) => <><div className="title-cell">{r.films?.title ?? d.films.find((f) => f.id === r.film_id)?.title ?? 'Unpublished film'}</div><div className="muted">{r.screening_type === 'veedea_event' ? 'Veedea event' : 'Partner cinema'}</div></> },
        { header: 'Venue', render: (r) => <><div>{r.venue_name}</div><div className="muted">{r.city}, {r.state}</div></> },
        { header: 'When', render: (r) => dateTime(r.starts_at) },
        { header: 'Price', render: (r) => <>{naira(r.ticket_price_ngn * 100)}{r.promo_price_ngn && <div className="muted">Promo {naira(r.promo_price_ngn * 100)}</div>}{r.vip_capacity > 0 && <div className="vip-text">VIP {naira(r.vip_price_ngn * 100)}</div>}</> },
        { header: 'Sold / capacity', render: (r) => <>{r.sold_count} / {r.capacity}<div className="muted">{r.capacity - r.sold_count - r.reserved_count} left{r.reserved_count ? `, ${r.reserved_count} held` : ''}</div>{r.vip_capacity > 0 && <div className="vip-text">VIP {r.vip_sold_count} / {r.vip_capacity}{r.vip_reserved_count ? `, ${r.vip_reserved_count} held` : ''}</div>}</> },
        { header: 'Status', render: (r) => <Badge tone={TONE[r.status]}>{r.status === 'published' ? 'On sale' : r.status}</Badge> },
      ]}
      rowActions={(r, reload) => can('screenings.manage') && <>
        {r.status !== 'published' && r.status !== 'cancelled' && <button className="btn small primary" onClick={() => setStatus(r, 'published', reload)}>Publish</button>}
        {r.status === 'published' && <button className="btn small" onClick={() => setStatus(r, 'draft', reload)}>Take off sale</button>}
        {r.status !== 'cancelled' && <button className="btn small danger" onClick={() => setStatus(r, 'cancelled', reload)}>Cancel</button>}
      </>}
      deleteWarning="Only a screening with no orders can be deleted. If tickets were sold, cancel it instead."
      prepare={(v) => {
        if (v.promo_price_ngn === null) v.promo_ends_at = null;
        if (v.promo_price_ngn !== null && v.promo_price_ngn >= v.ticket_price_ngn) throw new Error('The promo price must be lower than the ticket price.');
        // 0 or empty VIP seats switches VIP off for this screening.
        v.vip_capacity = v.vip_capacity ?? 0;
        if (v.vip_capacity > 0 && !(v.vip_price_ngn > 0)) throw new Error('Enter the VIP price, or set VIP seats to 0.');
        if (v.vip_capacity === 0) { v.vip_price_ngn = null; v.vip_perks = null; }
        v.vip_perks = v.vip_perks || null;
        return { ...v, cinema_id: v.screening_type === 'partner_cinema' ? v.cinema_id : null, event_id: v.screening_type === 'veedea_event' ? v.event_id : null };
      }}
      fields={[
        { key: 'film_id', label: 'Film', type: 'select', required: true, full: true, options: d.films.map((f) => ({ value: f.id, label: f.is_published ? f.title : `${f.title} (draft)` })) },
        { key: 'screening_type', label: 'Screening type', type: 'select', required: true, options: [{ value: 'partner_cinema', label: 'Partner Cinema' }, { value: 'veedea_event', label: 'Veedea Event' }] },
        { key: 'cinema_id', label: 'Cinema', type: 'select', required: true, show: (v) => v.screening_type === 'partner_cinema', options: d.cinemas.map((c) => ({ value: c.id, label: `${c.name} (${c.city})` })) },
        { key: 'event_id', label: 'Event', type: 'select', required: true, show: (v) => v.screening_type === 'veedea_event', options: d.events.map((e) => ({ value: e.id, label: `${e.title} (${e.city})` })) },
        { key: 'screening_date', label: 'Date', type: 'date', required: true },
        { key: 'screening_time', label: 'Time', type: 'time', required: true },
        { key: 'ticket_price_ngn', label: 'Regular price (₦)', type: 'number', required: true },
        { key: 'capacity', label: 'Regular seats', type: 'number', required: true },
        { key: 'promo_price_ngn', label: 'Promo price (₦, optional)', type: 'number' },
        { key: 'promo_ends_at', label: 'Promo ends', type: 'datetime', hint: 'Leave empty to run until you remove it.' },
        { key: 'vip_capacity', label: 'VIP seats (0 = no VIP)', type: 'number', hint: 'Counted separately from Regular seats.' },
        { key: 'vip_price_ngn', label: 'VIP price (₦)', type: 'number', show: (v) => Number(v.vip_capacity) > 0 },
        { key: 'vip_perks', label: 'VIP perks (one per line)', type: 'textarea', max: 600, rows: 4, hint: 'Shown to buyers and printed on VIP tickets.', show: (v) => Number(v.vip_capacity) > 0 },
        { key: 'status', label: 'Status', type: 'select', required: true, options: [{ value: 'draft', label: 'Draft' }, { value: 'published', label: 'On sale' }, { value: 'closed', label: 'Closed (sales ended)' }, { value: 'cancelled', label: 'Cancelled' }] },
      ]} />
  );
}
