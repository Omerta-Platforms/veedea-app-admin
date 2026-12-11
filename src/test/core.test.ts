import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ user: null as null | { id: string }, allowed: false, targetRole: 'gate_staff', created: vi.fn(), password: vi.fn(), insertError: null as null | { message: string }, deleted: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    rpc: async () => ({ data: state.allowed }),
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: state.targetRole } }) }) }),
      insert: async () => ({ error: state.insertError }),
    }),
    auth: {
      getUser: async () => ({ data: { user: state.user } }),
      admin: {
        createUser: async (v: object) => { state.created(v); return { data: { user: { id: 'new' } }, error: null }; },
        updateUserById: async () => { state.password(); return { error: null }; },
        deleteUser: async () => { state.deleted(); },
      },
    },
  }),
}));

import { POST } from '../../api/staff';
import { toCsv, slugify, matches, naira } from '../lib/util';
import { verdict } from '../pages/Scanner';

const call = (body: object, token = 'jwt') => POST(new Request('http://x/api/staff', { method: 'POST', headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) }));
const create = { action: 'create', email: 'gate@mail.test', password: 'long-enough-pass', role: 'gate_staff', fullName: 'Gate' };

beforeEach(() => {
  process.env.SUPABASE_URL = 'http://s'; process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'p'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'k';
  Object.assign(state, { user: { id: 'u' }, allowed: true, targetRole: 'gate_staff', insertError: null });
  state.created.mockClear(); state.password.mockClear(); state.deleted.mockClear();
});

describe('staff account service', () => {
  it('refuses callers without a valid session', async () => {
    expect((await call(create, '')).status).toBe(401);
    state.user = null;
    expect((await call(create)).status).toBe(401);
    expect(state.created).not.toHaveBeenCalled();
  });
  it('refuses signed-in users who may not manage staff', async () => {
    state.allowed = false;
    expect((await call(create)).status).toBe(403);
    expect(state.created).not.toHaveBeenCalled();
  });
  it('creates staff, but never an owner or with a weak password', async () => {
    expect((await call({ ...create, role: 'owner' })).status).toBe(400);
    expect((await call({ ...create, password: 'short' })).status).toBe(400);
    expect(state.created).not.toHaveBeenCalled();
    expect((await call(create)).status).toBe(200);
  });
  it('removes the sign-in again if the role cannot be saved', async () => {
    state.insertError = { message: 'no' };
    expect((await call(create)).status).toBe(400);
    expect(state.deleted).toHaveBeenCalled();
  });
  it('cannot reset the owner password', async () => {
    state.targetRole = 'owner';
    expect((await call({ action: 'password', userId: 'o', password: 'long-enough-pass' })).status).toBe(400);
    expect(state.password).not.toHaveBeenCalled();
  });
});

describe('helpers', () => {
  it('neutralises spreadsheet formulas in exports', () => {
    expect(toCsv([{ a: '=1+1', b: 'x"y' }])).toBe(`"a","b"\r\n"'=1+1","x""y"`);
  });
  it('formats and searches', () => {
    expect(naira(1025500)).toBe('₦10,255');
    expect(slugify('The Lást Light!')).toBe('the-last-light');
    expect(matches({ films: { title: 'The Road Home' } }, 'road', ['films.title'])).toBe(true);
  });
  it('only a valid result lets someone in', () => {
    expect(verdict({ result: 'valid' }).ok).toBe(true);
    for (const result of ['used', 'cancelled', 'expired', 'invalid']) expect(verdict({ result }).ok).toBe(false);
  });
});
