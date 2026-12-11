import { useId, useState } from 'react';
import { supabase, assetUrl } from './supabase';
import { useUi } from './ui';

const BUCKET = 'veedea-media';
const ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];

/** Shrinks large pictures and converts them to WebP before they are stored. */
async function optimise(file: File, maxWidth: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.86));
  if (!blob) throw new Error('This image could not be processed.');
  return blob.size < file.size || scale < 1 ? blob : file;
}

export async function uploadImage(file: File, folder: string, maxWidth = 1920) {
  if (!ACCEPT.includes(file.type)) throw new Error('Use a JPG, PNG, WebP or AVIF image.');
  if (file.size > 15 * 1024 * 1024) throw new Error('That file is over 15 MB. Choose a smaller one.');
  const blob = await optimise(file, maxWidth);
  if (blob.size > 5 * 1024 * 1024) throw new Error('The image is still over 5 MB after resizing.');
  const ext = blob.type.split('/')[1]!.replace('jpeg', 'jpg');
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: blob.type, cacheControl: '31536000' });
  if (error) throw new Error(error.message);
  return { url: supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl, path };
}

/** Best effort: an orphaned file is harmless, a failed save is not. */
export async function removeImage(path: string | null | undefined) {
  if (path) await supabase.storage.from(BUCKET).remove([path]).catch(() => {});
}

export function ImageField({ label, url, folder, maxWidth, hint, onChange, onBusy }: {
  label: string; url: string | null; folder: string; maxWidth?: number; hint?: string;
  onChange: (url: string | null, path: string | null) => void; onBusy?: (busy: boolean) => void;
}) {
  const id = useId();
  const { toast } = useUi();
  const [busy, setBusy] = useState(false);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); onBusy?.(true);
    try { const r = await uploadImage(file, folder, maxWidth); onChange(r.url, r.path); }
    catch (e) { toast((e as Error).message, true); }
    finally { setBusy(false); onBusy?.(false); }
  };
  return (
    <div className="field full">
      <label htmlFor={id}>{label}</label>
      <div className="upload">
        {url ? <img src={assetUrl(url)} alt={`${label} preview`} /> : null}
        <input id={id} type="file" accept={ACCEPT.join(',')} disabled={busy} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
        {url && <button type="button" className="btn small danger" onClick={() => onChange(null, null)}>Remove</button>}
      </div>
      <small>{busy ? 'Uploading…' : hint ?? 'JPG, PNG or WebP. Large images are resized automatically.'}</small>
    </div>
  );
}
