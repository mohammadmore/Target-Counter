import { beforeAll, describe, expect, it } from 'vitest';

/**
 * End-to-end tests of public/api.php. They need a running server with an empty
 * database: `bun run test:api` starts one (see scripts/test-api.sh).
 */
const BASE = process.env.API_URL ?? '';
const OWNER = process.env.OWNER_PASSWORD ?? 'owner-password';

type Json = any;
async function post(body: object, token?: string): Promise<{ status: number; body: Json }> {
  const r = await fetch(`${BASE}/api.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: await r.json() };
}
async function get(query: string): Promise<{ status: number; body: Json }> {
  const r = await fetch(`${BASE}/api.php${query}`);
  return { status: r.status, body: await r.json() };
}
const id = Math.random().toString(36).slice(2, 7);
const slug = (name: string) => `${name}-${id}`;
const config = (extra: object = {}) => ({ name: 'Test', texts: { fa: { title: 'فروش <b>پاییز</b>', subtitle: 'تا {target}' } }, ...extra });

describe.skipIf(!BASE)('api', () => {
  let owner = '';
  const save = (name: string, extra: object = {}, token = owner) =>
    post({ action: 'save', originalSlug: null, slug: slug(name), config: config(), target: 1000, publish: true, ...extra }, token);
  const account = async (username: string, role: string, clientId: number | null = null, token = owner) => {
    const made = await post({ action: 'saveUser', name: username, username: `${username}.${id}`, role, clientId }, token);
    expect(made.status).toBe(200);
    const accepted = await post({ action: 'acceptInvite', token: made.body.invite, password: 'password-1' });
    expect(accepted.status).toBe(200);
    return { token: accepted.body.token as string, id: made.body.user.id as number, invite: made.body.invite as string };
  };

  beforeAll(async () => {
    const r = await post({ action: 'login', password: OWNER });
    expect(r.status).toBe(200);
    owner = r.body.token;
  });

  it('needs a login for everything that changes or lists data', async () => {
    for (const action of ['list', 'save', 'get', 'listUsers', 'saveUser', 'listClients', 'saveClient', 'purge', 'savePlatform', 'revisions', 'me']) {
      expect((await post({ action })).status, action).toBe(401);
    }
  });

  it('adds atomically, once per requestId, and past the target', async () => {
    await save('adds');
    const add = (amount: number, requestId?: string) => post({ action: 'update', goal: slug('adds'), mode: 'add', amount, requestId }, owner);
    await Promise.all(Array.from({ length: 10 }, () => add(10)));
    await Promise.all(Array.from({ length: 5 }, () => add(100, 'same-request')));
    expect((await get(`?goal=${slug('adds')}`)).body.score).toBe(200);
    expect((await add(1000)).body.score).toBe(1200);
    expect((await add(-5000)).body.error).toBe('below_zero');
  });

  it('answers a poll with "unchanged" until something changes', async () => {
    await save('poll');
    const first = (await get(`?goal=${slug('poll')}`)).body;
    expect((await get(`?goal=${slug('poll')}&since=${first.tag}`)).body).toEqual({ unchanged: true });
    await post({ action: 'update', goal: slug('poll'), mode: 'add', amount: 1 }, owner);
    expect((await get(`?goal=${slug('poll')}&since=${first.tag}`)).body.score).toBe(1);
  });

  it('keeps team totals and the trend, and undo gives the amount back', async () => {
    await save('teams', { config: config({ teams: [{ id: 'a', name: 'A', target: 0 }, { id: 'b', name: 'B', target: 0 }], features: { trend: true } }) });
    const add = (team: string, amount: number) => post({ action: 'update', goal: slug('teams'), mode: 'add', amount, team }, owner);
    await add('a', 30);
    const last = await add('b', 20);
    expect((await add('nope', 1)).body.error).toBe('invalid_team');
    await post({ action: 'undo', goal: slug('teams'), entryId: last.body.entryId }, owner);
    const goal = (await get(`?goal=${slug('teams')}`)).body;
    expect(Object.fromEntries(goal.teams.map((t: Json) => [t.id, t.score]))).toEqual({ a: 30, b: 0 });
    expect(goal.trend.at(-1).score).toBe(30);
    const report = (await post({ action: 'report', goal: slug('teams') }, owner)).body;
    expect(report.entries).toHaveLength(3);
    expect((await post({ action: 'report', goal: slug('teams'), to: '2001-01-01' }, owner)).body.entries).toHaveLength(0);
  });

  it('keeps drafts, including a new address, away from the public page', async () => {
    await save('live');
    const draft = await save('renamed', { originalSlug: slug('live'), config: config({ name: 'New' }), target: 5, publish: false });
    expect(draft.body).toMatchObject({ slug: slug('live'), target: 1000, draft: { slug: slug('renamed'), target: 5 } });
    expect((await get(`?goal=${slug('renamed')}`)).status).toBe(404);
    await save('renamed', { originalSlug: slug('live'), target: 5 });
    expect((await get(`?goal=${slug('live')}`)).body).toMatchObject({ slug: slug('renamed'), target: 5 });
  });

  it('keeps a new score password in the draft until it is published', async () => {
    await save('pass', { editorPassword: 'old-pass' });
    const login = async (password: string) => (await post({ action: 'login', password, goal: slug('pass') })).status;
    const draft = (extra: object) => save('pass', { originalSlug: slug('pass'), ...extra });
    const saved = await draft({ publish: false, editorPassword: 'new-pass' });
    expect(saved.body.draft.passwordChanged).toBe(true);
    expect(JSON.stringify(saved.body)).not.toContain('$2y$');
    expect(await login('old-pass')).toBe(200);
    await draft({ publish: false });
    await draft({});
    expect(await login('new-pass')).toBe(200);
    expect(await login('old-pass')).toBe(401);
  });

  it('logs who did what', async () => {
    const { items } = (await post({ action: 'activity' }, owner)).body;
    expect(items[0]).toMatchObject({ action: 'publish', subject: slug('pass') });
  });

  it('refuses to overwrite a design somebody else saved', async () => {
    const r1 = (await save('race')).body.revision;
    const again = (extra: object) => save('race', { originalSlug: slug('race'), ...extra });
    expect((await again({ expectedRevision: r1 })).status).toBe(200);
    const stale = await again({ expectedRevision: r1 });
    expect(stale).toMatchObject({ status: 409, body: { error: 'design_changed' } });
    expect((await again({})).status).toBe(200);
  });

  it('keeps published versions', async () => {
    await save('versions');
    await save('versions', { originalSlug: slug('versions'), config: config({ name: 'Second' }), target: 7 });
    const { items } = (await post({ action: 'revisions', goal: slug('versions') }, owner)).body;
    expect(items).toHaveLength(2);
    const first = await post({ action: 'revision', goal: slug('versions'), id: items[1].id }, owner);
    expect(first.body).toMatchObject({ target: 1000, config: { name: 'Test' } });
    expect((await post({ action: 'revision', goal: slug('live'), id: items[1].id }, owner)).status).toBe(404);
  });

  it('moves goals to a trash they can come back from', async () => {
    await save('trash');
    await post({ action: 'update', goal: slug('trash'), mode: 'add', amount: 5 }, owner);
    expect((await post({ action: 'purge', goal: slug('trash') }, owner)).status).toBe(404);
    await post({ action: 'delete', goal: slug('trash') }, owner);
    expect((await get(`?goal=${slug('trash')}`)).status).toBe(404);
    expect((await save('trash')).body.error).toBe('slug_taken');
    await post({ action: 'restore', goal: slug('trash') }, owner);
    expect((await get(`?goal=${slug('trash')}`)).body.score).toBe(5);
    await post({ action: 'delete', goal: slug('trash') }, owner);
    expect((await post({ action: 'purge', goal: slug('trash') }, owner)).status).toBe(200);
    expect((await post({ action: 'restore', goal: slug('trash') }, owner)).status).toBe(404);
  });

  it('takes comments and approval through the draft link only', async () => {
    const draft = (await save('review', { publish: false })).body;
    const send = (extra: object) => post({ action: 'feedback', goal: slug('review'), draft: draft.draftToken, author: 'Sara', body: '', ...extra });
    expect((await send({ draft: 'wrong', body: 'x' })).status).toBe(401);
    expect((await send({ body: 'Bigger logo' })).body.items).toHaveLength(1);
    expect((await send({ kind: 'approve', revision: draft.revision + 1 })).body.error).toBe('design_changed');
    expect((await send({ kind: 'approve', revision: draft.revision })).status).toBe(200);
    const listed = async () => (await post({ action: 'list' }, owner)).body.goals.find((g: Json) => g.slug === slug('review'));
    expect(await listed()).toMatchObject({ comments: 1, approved: true });
    await save('review', { originalSlug: slug('review'), publish: false });
    expect(await listed()).toMatchObject({ approved: false });
  });

  it("limits each account to its role and its own client", async () => {
    const client = async (name: string) => (await post({ action: 'saveClient', name }, owner)).body.id as number;
    const [mine, other] = [await client('Mine'), await client('Other')];
    await save('mine', { clientId: mine });
    await save('other', { clientId: other });
    const designer = await account('designer', 'designer');
    const manager = await account('manager', 'manager', mine, designer.token);
    const editor = await account('editor', 'editor', mine, manager.token);
    const slugs = async (t: string) => (await post({ action: 'list' }, t)).body.goals.map((g: Json) => g.slug);
    const add = (name: string, t: string) => post({ action: 'update', goal: slug(name), mode: 'add', amount: 1 }, t);

    expect(await slugs(manager.token)).toEqual([slug('mine')]);
    expect(await slugs(editor.token)).toEqual([slug('mine')]);
    expect((await add('mine', editor.token)).status).toBe(200);
    expect((await add('other', editor.token)).status).toBe(403);
    expect((await post({ action: 'report', goal: slug('other') }, manager.token)).status).toBe(403);
    expect((await post({ action: 'history', goal: slug('mine') }, manager.token)).body.entries[0].actorName).toBe('editor');
    expect((await post({ action: 'update', goal: slug('mine'), mode: 'add', amount: 1, target: 5 }, manager.token)).status).toBe(403);
    for (const action of ['save', 'get', 'delete', 'listClients', 'saveClient', 'savePlatform', 'purge', 'revisions']) {
      expect((await post({ action, goal: slug('mine') }, manager.token)).status, action).toBe(403);
    }

    // Nobody can create or change accounts above or outside their own.
    const create = (role: string, clientId: number | null, t: string) =>
      post({ action: 'saveUser', name: 'x', username: `x${Math.random().toString(36).slice(2, 8)}`, role, clientId }, t);
    expect((await create('admin', null, designer.token)).status).toBe(403);
    expect((await create('manager', mine, manager.token)).status).toBe(403);
    expect((await create('editor', mine, editor.token)).status).toBe(403);
    const moved = await create('editor', other, manager.token);
    expect(moved.body.user.clientId).toBe(mine);
    expect((await post({ action: 'inviteUser', id: designer.id }, manager.token)).status).toBe(404);
    expect((await post({ action: 'purge', goal: slug('mine') }, designer.token)).status).toBe(403);
    expect((await post({ action: 'deleteClient', id: mine }, designer.token)).body.error).toBe('client_in_use');

    // A used invite is worthless; switching an account off ends its session.
    expect((await post({ action: 'acceptInvite', token: editor.invite, password: 'password-2' })).status).toBe(404);
    await post({ action: 'saveUser', id: editor.id, name: 'editor', username: `editor.${id}`, role: 'editor', disabled: true }, manager.token);
    expect((await add('mine', editor.token)).status).toBe(401);
    expect((await post({ action: 'login', username: `editor.${id}`, password: 'password-1' })).status).toBe(401);
  });

  it('lets people sign in and change their own password', async () => {
    await account('self', 'designer');
    const login = (password: string) => post({ action: 'login', username: `SELF.${id}`, password });
    const { token } = (await login('password-1')).body;
    expect((await post({ action: 'changePassword', current: 'wrong', password: 'password-2' }, token)).status).toBe(401);
    const changed = await post({ action: 'changePassword', current: 'password-1', password: 'password-2' }, token);
    expect((await post({ action: 'me' }, token)).status).toBe(401);
    expect((await post({ action: 'me' }, changed.body.token)).body).toMatchObject({ role: 'designer', name: 'self' });
    expect((await login('password-2')).status).toBe(200);
  });

  it('gives a goal password access to that goal only, with a self-given name', async () => {
    await save('shared', { editorPassword: 'secret-1' });
    const { token } = (await post({ action: 'login', password: 'secret-1', goal: slug('shared') })).body;
    await post({ action: 'update', goal: slug('shared'), mode: 'add', amount: 1, actorName: 'Ali' }, token);
    expect((await post({ action: 'history', goal: slug('shared') }, token)).body.entries[0]).toMatchObject({ actor: 'editor', actorName: 'Ali' });
    expect((await post({ action: 'update', goal: slug('live'), mode: 'add', amount: 1 }, token)).status).toBe(403);
    expect((await post({ action: 'list' }, token)).status).toBe(401);
  });

  it('puts the goal into the shared link, escaped', async () => {
    await save('share');
    const html = await (await fetch(`${BASE}/?g=${slug('share')}`)).text();
    expect(html).toContain('<meta property="og:title" content="فروش &lt;b&gt;پاییز&lt;/b&gt;" />');
    expect(html).toContain('تا ۱٬۰۰۰');
    expect(html).not.toContain('<b>پاییز');
    await save('hidden', { publish: false });
    expect(await (await fetch(`${BASE}/?g=${slug('hidden')}`)).text()).not.toContain('پاییز');
  });

  it('locks out after eight wrong passwords, even in parallel', async () => {
    const tries = await Promise.all(Array.from({ length: 12 }, () => post({ action: 'login', password: 'nope' })));
    expect(tries.filter((r) => r.status === 429).length).toBeGreaterThanOrEqual(4);
    expect((await post({ action: 'login', password: OWNER })).status).toBe(429);
  }, 30_000);
});
