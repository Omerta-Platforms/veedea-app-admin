import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendly, assetUrl } from '../lib/supabase';
import { Badge, PageHead, State, useUi } from '../lib/ui';
import { matches, type Row } from '../lib/util';

export function Featured() {
  const { toast, confirm } = useUi();
  const client = useQueryClient();
  const [picked, setPicked] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  // The same columns and order the website uses.
  const query = useQuery({ queryKey: ['featured'], queryFn: async () => must(await supabase.from('films').select('*').eq('is_published', true).order('sort_order').order('release_date', { ascending: false })) as Row[] });
  const films = query.data ?? [];
  const current = films.find((f) => f.is_featured);
  const film = films.find((f) => f.id === picked) ?? current ?? films[0];

  const publish = async () => {
    if (!film || !(await confirm('Change the featured film?', `${film.title} will replace ${current?.title ?? 'the current film'} at the top of the homepage.`, 'Publish'))) return;
    setBusy(true);
    const { error } = await supabase.rpc('set_featured_film', { p_film_id: film.id });
    setBusy(false);
    if (error) return toast(friendly(error), true);
    toast(`${film.title} is now the featured film.`);
    client.invalidateQueries();
  };

  return (
    <>
      <PageHead eyebrow="Content" title="Featured film" sub="Choose the film at the top of your homepage. The layout stays exactly the same.">
        <button className="btn primary" disabled={!film || film.id === current?.id || busy} onClick={publish}>{film && film.id === current?.id ? 'Currently featured' : 'Publish selection'}</button>
      </PageHead>
      <State query={query} empty={!films.length && 'Publish a film first, then you can feature it.'}>
        {film && <>
          <div className="hero-preview">
            <img src={assetUrl(film.banner_url || film.poster_url)} alt={`Preview banner for ${film.title}`} />
            <div>
              <div className="eyebrow">A Veedea original / Featured film</div>
              <h3>{film.title}</h3>
              <div className="muted">{[(film.genres ?? []).join(' / '), film.release_date?.slice(0, 4), film.duration_minutes && `${film.duration_minutes} min`, film.age_rating].filter(Boolean).join('  ·  ')}</div>
              <p>{film.short_description || film.description?.slice(0, 217)}</p>
            </div>
          </div>
          <p className="muted" style={{ margin: '8px 0 20px' }}>Approximate preview. Screen size changes the cropping on the live site.</p>
          <div className="toolbar"><input type="search" placeholder="Search published films…" aria-label="Search" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <div className="media-grid">
            {films.filter((f) => matches(f, search, ['title'])).map((f) => (
              <div className="media-card" key={f.id}>
                <img src={assetUrl(f.banner_url || f.poster_url)} alt="" loading="lazy" />
                <div className="body">
                  <div className="row" style={{ justifyContent: 'space-between' }}><strong>{f.title}</strong>{f.is_featured && <Badge tone="warn">Featured</Badge>}</div>
                  <button className={`btn small ${f.id === film.id ? 'primary' : ''}`} aria-pressed={f.id === film.id} onClick={() => setPicked(f.id)}>{f.id === film.id ? 'Previewing' : 'Preview'}</button>
                </div>
              </div>
            ))}
          </div>
        </>}
      </State>
    </>
  );
}
