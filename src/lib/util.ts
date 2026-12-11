export type Row = Record<string, any>;

export const naira = (kobo: number | string | null | undefined) =>
  `₦${(Number(kobo ?? 0) / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;

/** All times are shown in Nigerian time, whatever the device is set to. */
export const dateTime = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos' }) : '—';
export const dateOnly = (value: string | null | undefined) =>
  value ? new Date(value.length === 10 ? `${value}T12:00:00Z` : value).toLocaleDateString('en-NG', { dateStyle: 'medium', timeZone: 'Africa/Lagos' }) : '—';

export const slugify = (text: string) =>
  text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

/** CSV that Excel opens safely: cells that look like formulas are neutralised. */
export function toCsv(rows: Row[]): string {
  if (!rows.length) return '';
  const cell = (v: unknown) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const headers = Object.keys(rows[0]!);
  return [headers, ...rows.map((r) => headers.map((h) => r[h]))].map((line) => line.map(cell).join(',')).join('\r\n');
}

export function download(name: string, content: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿', content], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Case-insensitive search across the given fields. */
export const matches = (row: Row, query: string, keys: string[]) =>
  !query.trim() || keys.some((k) => String(k.split('.').reduce<any>((o, part) => o?.[part], row) ?? '').toLowerCase().includes(query.trim().toLowerCase()));

export const NIGERIAN_STATES = ['Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno', 'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'FCT Abuja', 'Gombe', 'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos', 'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto', 'Taraba', 'Yobe', 'Zamfara'];
