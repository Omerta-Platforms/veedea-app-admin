import { Resource } from '../lib/resource';
import { Badge } from '../lib/ui';
import { assetUrl, SITE_URL } from '../lib/supabase';
import { NIGERIAN_STATES, dateOnly, type Row } from '../lib/util';

const states = NIGERIAN_STATES.map((s) => ({ value: s, label: s }));
const thumb = (url: string | null, wide = false) => url ? <img className={`thumb ${wide ? 'wide' : ''}`} src={assetUrl(url)} alt="" loading="lazy" /> : <div className={`thumb ${wide ? 'wide' : ''}`} />;
const published = (row: Row) => <Badge tone={row.is_published ? 'good' : undefined}>{row.is_published ? 'Published' : 'Draft'}</Badge>;

export const Films = () => (
  <Resource table="films" noun="film" eyebrow="Content" title="Films" sub="Everything here appears on the website as soon as you publish it."
    order={[{ column: 'sort_order' }, { column: 'created_at', ascending: false }]} searchKeys={['title', 'director', 'genres']} slugFrom="title"
    filters={[{ label: 'Published', value: 'pub', test: (r) => r.is_published }, { label: 'Drafts', value: 'draft', test: (r) => !r.is_published }, { label: 'Upcoming', value: 'up', test: (r) => r.release_date > new Date().toISOString().slice(0, 10) }]}
    columns={[
      { header: 'Poster', render: (r) => thumb(r.poster_url) },
      { header: 'Film', render: (r) => <><div className="title-cell">{r.title}</div><div className="muted">{(r.genres ?? []).join(', ')}</div></> },
      { header: 'Release', render: (r) => dateOnly(r.release_date) },
      { header: 'Status', render: (r) => <>{published(r)} {r.is_featured && <Badge tone="warn">Featured</Badge>}</> },
    ]}
    defaults={{ age_rating: 'PG', is_published: false, sort_order: 0 }}
    deleteWarning="The film is removed from the website. A film that has screenings cannot be deleted: unpublish it instead."
    prepare={(v) => {
      if (v.is_published && !v.poster_url && !v.banner_url) throw new Error('Add a poster or banner before publishing, so the website never shows an empty space.');
      return { ...v, sort_order: v.sort_order ?? 0, ...(v.is_published ? {} : { is_featured: false }) };
    }}
    rowActions={(r) => r.is_published && SITE_URL ? <a className="btn small ghost" href={`${SITE_URL}/films/${r.slug}`} target="_blank" rel="noreferrer">View</a> : null}
    fields={[
      { key: 'title', label: 'Title', required: true, full: true, max: 160 },
      { key: 'tagline', label: 'Tagline', full: true, max: 180 },
      { key: 'short_description', label: 'Short description', type: 'textarea', max: 400, hint: 'Shown on the homepage and cards.' },
      { key: 'description', label: 'Full description', type: 'textarea', rows: 6, max: 8000 },
      { key: 'poster_url', pathKey: 'poster_path', label: 'Poster (portrait)', type: 'image', folder: 'posters', maxWidth: 1200 },
      { key: 'banner_url', pathKey: 'banner_path', label: 'Main banner (landscape)', type: 'image', folder: 'banners', maxWidth: 2400, hint: 'Best at about 1920 × 1024. The poster is used if this is empty.' },
      { key: 'trailer_url', label: 'Trailer link', type: 'url', full: true, hint: 'A YouTube or Vimeo link starting with https://' },
      { key: 'genres', label: 'Genres', type: 'tags', hint: 'Separate with commas, e.g. Thriller, Crime' },
      { key: 'release_date', label: 'Release date', type: 'date' },
      { key: 'duration_minutes', label: 'Duration (minutes)', type: 'number' },
      { key: 'age_rating', label: 'Age classification', required: true, max: 12 },
      { key: 'rating_score', label: 'Movie rating (0–10)', type: 'number' },
      { key: 'sort_order', label: 'Display order', type: 'number', hint: 'Lower numbers show first.' },
      { key: 'director', label: 'Director' },
      { key: 'producer', label: 'Producer' },
      { key: 'cast_members', label: 'Cast', type: 'cast' },
      { key: 'production_info', label: 'Production information', type: 'textarea' },
      { key: 'is_published', label: 'Published on the website', type: 'checkbox', full: true },
    ]} />
);

export const Journal = () => (
  <Resource table="journal_articles" noun="article" eyebrow="Content" title="Journal" order={[{ column: 'sort_order' }, { column: 'created_at', ascending: false }]}
    searchKeys={['title', 'category']} slugFrom="title" defaults={{ is_published: false, sort_order: 0 }}
    sub="The first three published articles also appear on the homepage."
    columns={[
      { header: 'Image', render: (r) => thumb(r.image_url, true) },
      { header: 'Article', render: (r) => <><div className="title-cell">{r.title}</div><div className="muted">{r.category}</div></> },
      { header: 'Order', render: (r) => r.sort_order },
      { header: 'Status', render: published },
    ]}
    prepare={(v) => ({ ...v, sort_order: v.sort_order ?? 0 })}
    fields={[
      { key: 'title', label: 'Title', required: true, full: true, max: 160 },
      { key: 'category', label: 'Category', max: 60 },
      { key: 'sort_order', label: 'Display order', type: 'number' },
      { key: 'description', label: 'Summary', type: 'textarea', max: 400 },
      { key: 'body', label: 'Story', type: 'textarea', rows: 10, max: 20000, required: true },
      { key: 'image_url', pathKey: 'image_path', label: 'Image', type: 'image', folder: 'journal', maxWidth: 1600 },
      { key: 'alt_text', label: 'Image description (for screen readers)', full: true },
      { key: 'is_published', label: 'Published on the website', type: 'checkbox', full: true },
    ]} />
);

export const Cinemas = () => (
  <Resource table="cinemas" noun="cinema" eyebrow="Screenings" title="Partner cinemas" order={[{ column: 'state' }, { column: 'name' }]}
    searchKeys={['name', 'city', 'state', 'address']} slugFrom="name" defaults={{ is_active: true }}
    sub="Deactivating a cinema also takes its upcoming screenings off sale."
    filters={[{ label: 'Active', value: 'on', test: (r) => r.is_active }, { label: 'Inactive', value: 'off', test: (r) => !r.is_active }]}
    columns={[
      { header: 'Image', render: (r) => thumb(r.image_url, true) },
      { header: 'Cinema', render: (r) => <><div className="title-cell">{r.name}</div><div className="muted">{r.address}</div></> },
      { header: 'Location', render: (r) => `${r.city}, ${r.state}` },
      { header: 'Status', render: (r) => <Badge tone={r.is_active ? 'good' : undefined}>{r.is_active ? 'Active' : 'Inactive'}</Badge> },
    ]}
    fields={[
      { key: 'name', label: 'Cinema name', required: true, full: true, max: 160 },
      { key: 'state', label: 'State', type: 'select', options: states, required: true },
      { key: 'city', label: 'City', required: true },
      { key: 'address', label: 'Address', required: true, full: true },
      { key: 'phone', label: 'Phone' },
      { key: 'email', label: 'Email', type: 'email' },
      { key: 'website', label: 'Website', type: 'url', full: true },
      { key: 'description', label: 'Description', type: 'textarea', max: 4000 },
      { key: 'image_url', pathKey: 'image_path', label: 'Cinema image', type: 'image', folder: 'cinemas', maxWidth: 1600 },
      { key: 'is_active', label: 'Active (shown on the website)', type: 'checkbox', full: true },
    ]} />
);

export const Events = () => (
  <Resource table="events" noun="event" eyebrow="Screenings" title="Veedea events" order={[{ column: 'created_at', ascending: false }]}
    searchKeys={['title', 'venue_name', 'city', 'state']} slugFrom="title" defaults={{ is_published: false }}
    sub="Screenings you organise at rented venues. Create the event here, then add its date, time, price and capacity under Screenings."
    columns={[
      { header: 'Artwork', render: (r) => thumb(r.artwork_url, true) },
      { header: 'Event', render: (r) => <><div className="title-cell">{r.title}</div><div className="muted">{r.venue_name}</div></> },
      { header: 'Location', render: (r) => `${r.city}, ${r.state}` },
      { header: 'Status', render: published },
    ]}
    fields={[
      { key: 'title', label: 'Event title', required: true, full: true, max: 160 },
      { key: 'venue_name', label: 'Venue', required: true, full: true },
      { key: 'address', label: 'Address', required: true, full: true },
      { key: 'state', label: 'State', type: 'select', options: states, required: true },
      { key: 'city', label: 'City', required: true },
      { key: 'description', label: 'Event description', type: 'textarea', max: 4000 },
      { key: 'artwork_url', pathKey: 'artwork_path', label: 'Event artwork', type: 'image', folder: 'events', maxWidth: 1600 },
      { key: 'is_published', label: 'Published on the website', type: 'checkbox', full: true },
    ]} />
);
