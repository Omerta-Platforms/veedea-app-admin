import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import jsQR from 'jsqr';
import { supabase, must, friendly } from '../lib/supabase';
import { PageHead, State, useUi } from '../lib/ui';
import { dateTime, type Row } from '../lib/util';

export function verdict(r: Row): { ok: boolean; title: string; text: string } {
  if (r.result === 'valid') return { ok: true, title: 'Valid', text: 'Let them in.' };
  if (r.result === 'used') return { ok: false, title: 'Used', text: `Already used${r.used_at ? ` at ${dateTime(r.used_at)}` : ''}.` };
  if (r.result === 'cancelled') return { ok: false, title: 'Cancelled', text: 'This ticket or screening was cancelled.' };
  if (r.result === 'expired') return { ok: false, title: 'Expired', text: 'This screening is over.' };
  const why: Record<string, string> = { unknown_code: 'This is not a Veedea ticket.', wrong_screening: 'This ticket is for a different screening.', payment_not_confirmed: 'Payment is not confirmed for this ticket.' };
  return { ok: false, title: 'Invalid', text: why[r.reason] ?? 'This ticket cannot be accepted.' };
}

export function Scanner() {
  const { toast } = useUi();
  const screenings = useQuery({ queryKey: ['scanner'], refetchInterval: 30_000, queryFn: async () => must(await supabase.rpc('scanner_screenings')) as Row[] });
  const [screening, setScreening] = useState('');
  const [manual, setManual] = useState('');
  const [camera, setCamera] = useState(false);
  const [result, setResult] = useState<Row | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const busy = useRef(false);

  const check = useCallback(async (code: string) => {
    if (busy.current || !code.trim()) return;
    busy.current = true; // stays locked until the result is dismissed
    const { data, error } = await supabase.rpc('validate_ticket', { p_code: code, p_screening_id: screening, p_mark_used: true });
    if (error) { busy.current = false; return toast(`Not checked: ${friendly(error)}`, true); }
    navigator.vibrate?.((data as Row).result === 'valid' ? 120 : [200, 100, 200]);
    setResult(data as Row);
    setManual('');
    screenings.refetch();
  }, [screening, toast]);

  useEffect(() => {
    if (!camera || !screening) return;
    let stream: MediaStream | undefined, timer: number | undefined, stopped = false;
    const canvas = document.createElement('canvas');
    const frame = () => {
      const v = video.current;
      if (stopped || !v) return;
      if (!busy.current && v.videoWidth) {
        const scale = Math.min(1, 640 / v.videoWidth);
        canvas.width = v.videoWidth * scale; canvas.height = v.videoHeight * scale;
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const found = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
        if (found?.data) check(found.data);
      }
      timer = window.setTimeout(frame, 180);
    };
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        video.current!.srcObject = stream;
        await video.current!.play();
        frame();
      } catch {
        toast('The camera could not start. Allow camera access, or type the ticket reference.', true);
        setCamera(false);
      }
    })();
    return () => { stopped = true; window.clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [camera, screening, check, toast]);

  const next = () => { setResult(null); window.setTimeout(() => { busy.current = false; }, 900); };
  const current = screenings.data?.find((s) => s.id === screening);
  const v = result && verdict(result);

  return (
    <div className="scanner">
      <PageHead eyebrow="At the door" title="Scan tickets" />
      <State query={screenings} empty={!screenings.data?.length && 'No screenings are open for entry.'}>
        <div className="field">
          <label htmlFor="screening">Which screening are you admitting?</label>
          <select id="screening" value={screening} onChange={(e) => { setScreening(e.target.value); setCamera(false); }}>
            <option value="">Choose a screening…</option>
            {screenings.data?.map((s) => <option key={s.id} value={s.id}>{s.film} · {s.venue_name} · {dateTime(s.starts_at)}</option>)}
          </select>
        </div>
        {current && <>
          <div className="stats" style={{ gridTemplateColumns: '1fr 1fr', margin: '14px 0 0' }}>
            <div className="stat"><span>Admitted</span><strong>{current.admitted}</strong></div>
            <div className="stat"><span>Tickets sold</span><strong>{current.sold}</strong></div>
          </div>
          <div className="camera">
            <video ref={video} muted playsInline />
            {camera ? <div className="frame" /> : <div className="idle">Camera is off</div>}
          </div>
          <button className={`btn ${camera ? '' : 'primary'}`} style={{ width: '100%', minHeight: 48 }} onClick={() => setCamera(!camera)}>{camera ? 'Stop camera' : 'Start camera'}</button>
          <form className="toolbar" style={{ marginTop: 16 }} onSubmit={(e) => { e.preventDefault(); check(manual); }}>
            <input type="search" aria-label="Ticket reference" placeholder="Or type the reference (VT-…)" autoCapitalize="characters" value={manual} onChange={(e) => setManual(e.target.value)} />
            <button className="btn" disabled={!manual.trim()}>Check</button>
          </form>
        </>}
      </State>
      {v && (
        <button className={`verdict ${v.ok ? 'ok' : 'no'}`} onClick={next} autoFocus>
          <h2 role="alert">{v.title}</h2>
          <p style={{ fontSize: 20 }}>{v.text}</p>
          {result!.ticket?.tier === 'vip' && <p className="vip-verdict">VIP</p>}
          {result!.ticket && <p><strong>{result!.ticket.holder_name}</strong><br />{result!.ticket.short_ref} · ticket {result!.ticket.seat_number}<br />{result!.film} · {result!.venue}</p>}
          <p style={{ opacity: 0.8 }}>Tap to scan the next ticket</p>
        </button>
      )}
    </div>
  );
}
