import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendly, assetUrl } from '../lib/supabase';
import { Modal, PageHead, State, useUi } from '../lib/ui';
import { ImageField, removeImage } from '../lib/upload';
import type { Row } from '../lib/util';

// The pictures the website shipped with, used by "Restore original".
const ORIGINALS: Record<string, string> = {
  brand_logo: '/assets/veedea-logo.webp', home_cinema_band: '/assets/cinema.jpg', home_production_story: '/assets/production.jpg',
  about_production: '/assets/production.jpg', about_craft: '/assets/film.jpg',
};

export function Media() {
  const client = useQueryClient();
  const [editing, setEditing] = useState<Row | null>(null);
  const query = useQuery({ queryKey: ['website_media'], queryFn: async () => must(await supabase.from('website_media').select('*').order('page_group').order('label')) as Row[] });
  const groups = [...new Set((query.data ?? []).map((m) => m.page_group as string))];
  return (
    <>
      <PageHead eyebrow="Content" title="Website images" sub="A new image appears in exactly the same place and shape as the old one. Film posters and banners are edited under Films." />
      <State query={query} empty={!query.data?.length && 'No image slots found. Run the database migrations first.'}>
        {groups.map((g) => (
          <section key={g}>
            <h2 style={{ marginBottom: 12 }}>{g}</h2>
            <div className="media-grid">
              {query.data!.filter((m) => m.page_group === g).map((m) => (
                <div className="media-card" key={m.slot}>
                  <img className={m.slot === 'brand_logo' ? 'contain' : ''} src={assetUrl(m.image_url)} alt={m.alt_text} loading="lazy" />
                  <div className="body">
                    <div><strong>{m.label}</strong><div className="muted">{m.description}</div><div className="muted">Best size: {m.target_width} × {m.target_height}</div></div>
                    <button className="btn small primary" onClick={() => setEditing(m)}>Replace or edit</button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </State>
      {editing && <MediaEditor slot={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); client.invalidateQueries(); }} />}
    </>
  );
}

function MediaEditor({ slot, onClose, onSaved }: { slot: Row; onClose: () => void; onSaved: () => void }) {
  const { toast } = useUi();
  const [image, setImage] = useState<{ url: string; path: string | null }>({ url: slot.image_url, path: slot.image_path });
  const [alt, setAlt] = useState<string>(slot.alt_text);
  const [busy, setBusy] = useState(false);
  const original = ORIGINALS[slot.slot];
  const save = async () => {
    setBusy(true);
    const { data, error } = await supabase.from('website_media').update({ image_url: image.url, image_path: image.path, alt_text: alt.trim() }).eq('slot', slot.slot).select('slot');
    setBusy(false);
    if (error || !data?.length) return toast(error ? friendly(error) : 'Your role does not allow this.', true);
    if (slot.image_path && slot.image_path !== image.path) await removeImage(slot.image_path);
    toast('Image saved. Refresh the website to see it.');
    onSaved();
  };
  return (
    <Modal title={slot.label} onClose={onClose} footer={<>
      {original && <button className="btn ghost" onClick={() => setImage({ url: original, path: null })}>Restore original</button>}
      <button className="btn primary" disabled={busy || !image.url} onClick={save}>Save</button>
    </>}>
      <div className="form">
        <ImageField label="Image" url={image.url} folder="site" maxWidth={Math.round(slot.target_width * 1.5)} onChange={(url, path) => setImage({ url: url ?? original ?? '', path })} onBusy={setBusy} />
        <div className="field full"><label htmlFor="alt">Image description (alternative text)</label><input id="alt" value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={200} /></div>
      </div>
    </Modal>
  );
}
