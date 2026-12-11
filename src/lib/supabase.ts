import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
export const configured = Boolean(url && key);
// Every request runs as the signed-in staff member: the database's row-level security decides what is allowed.
export const supabase = createClient(url || 'https://not-configured.invalid', key || 'not-configured');

export const SITE_URL = ((import.meta.env.VITE_SITE_URL as string | undefined) ?? '').replace(/\/$/, '');
/** Images shipped with the website are stored as /assets/...; show them from the website's address. */
export const assetUrl = (u: string | null | undefined) => (!u ? '' : u.startsWith('/') ? `${SITE_URL}${u}` : u);

/** Returns the data or throws the database's message. */
export function must<T>(result: { data: T; error: { message: string; code?: string } | null }): T {
  if (result.error) throw new Error(friendly(result.error));
  return result.data;
}

export function friendly(error: { message: string; code?: string }): string {
  if (error.code === '23505') return 'That already exists (duplicate web address, or the same screening time).';
  if (error.code === '23503') return 'This is linked to other records (for example screenings or orders), so it cannot be deleted. Unpublish or deactivate it instead.';
  if (error.code === '42501' || /row-level security|permission denied/i.test(error.message)) return 'Your role does not allow this.';
  if (error.code === '23514') return `One of the values is not allowed. (${error.message})`;
  return error.message;
}
