import { createClient } from '@supabase/supabase-js';

/**
 * The only server code in the dashboard: creating sign-in accounts needs the service-role key.
 * Every request must come from a signed-in user who holds `staff.manage` (the owner).
 */
const ROLES = ['super_admin', 'movie_manager', 'cinema_manager', 'ticket_manager', 'support_manager', 'gate_staff'];
const json = (status: number, body: object) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const options = { auth: { persistSession: false, autoRefreshToken: false } };

export async function POST(request: Request): Promise<Response> {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const publishable = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !publishable || !service) return json(503, { error: 'Staff accounts are not configured: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on the server.' });

  const token = request.headers.get('authorization')?.replace(/^Bearer /i, '') ?? '';
  if (!token) return json(401, { error: 'Please sign in again.' });
  const admin = createClient(url, service, options);
  const { data: who } = await admin.auth.getUser(token);
  if (!who.user) return json(401, { error: 'Please sign in again.' });

  // Runs as the caller, so the database decides whether they may manage staff.
  const caller = createClient(url, publishable, { ...options, global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: allowed } = await caller.rpc('has_permission', { _permission: 'staff.manage' });
  if (allowed !== true) return json(403, { error: 'Only the owner can manage staff.' });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const text = (key: string) => (typeof body?.[key] === 'string' ? (body[key] as string).trim() : '');
  const password = typeof body?.password === 'string' ? body.password : '';
  if (password.length < 10 || password.length > 72) return json(400, { error: 'Use a password of 10 to 72 characters.' });

  if (body?.action === 'password') {
    // Only existing, non-owner staff: this can never be used to take over a customer or the owner.
    const { data: target } = await caller.from('user_roles').select('role').eq('user_id', text('userId')).maybeSingle();
    if (!target || target.role === 'owner') return json(400, { error: 'That password cannot be changed here.' });
    const { error } = await admin.auth.admin.updateUserById(text('userId'), { password });
    return error ? json(400, { error: error.message }) : json(200, { ok: true });
  }

  if (body?.action === 'create') {
    const email = text('email').toLowerCase();
    const role = text('role');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !ROLES.includes(role)) return json(400, { error: 'Check the email address and role.' });
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: text('fullName') } });
    if (created.error || !created.data.user) {
      return json(400, { error: /already/i.test(created.error?.message ?? '') ? 'An account with that email already exists. Use a different email for staff.' : created.error?.message ?? 'The account could not be created.' });
    }
    const { error } = await caller.from('user_roles').insert({ user_id: created.data.user.id, role, created_by: who.user.id });
    if (error) {
      await admin.auth.admin.deleteUser(created.data.user.id);
      return json(400, { error: error.message });
    }
    return json(200, { ok: true });
  }
  return json(400, { error: 'Unknown action.' });
}
