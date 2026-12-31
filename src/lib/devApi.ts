import { DEFAULT_TARGET } from '../config';
import { addDays, localDay } from './calendar';
import {
  ApiError,
  EMPTY_PROFILE,
  type ActivityItem,
  type Api,
  type Client,
  type FeedbackItem,
  type GoalPayload,
  type HistoryEntry,
  type PlatformProfile,
  type Revision,
  type ReviewAccess,
  type StudioGoal,
  type TrendDay,
  type User,
} from './api';

/**
 * Stand-in for api.php in development (Vite dev server, where PHP isn't
 * running). Mirrors its rules in localStorage for a single signed-in owner.
 * Never part of the production build.
 */
interface DevGoal {
  config: unknown;
  score: number;
  target: number;
  updatedAt: number;
  scoreUpdatedAt: number;
  editorPassword: string | null;
  draft: { config: unknown; target: number; slug?: string } | null;
  draftToken: string;
  published: boolean;
  revision: number;
  clientId: number | null;
  archived?: boolean;
  deleted?: boolean;
}
interface DevDb {
  goals: Record<string, DevGoal>;
  aliases: Record<string, string>;
  log: (HistoryEntry & { slug: string })[];
  defaultGoal: string | null;
  platform?: PlatformProfile;
  clients: Client[];
  users: User[];
  revisions: (Revision & { slug: string; config: unknown })[];
  feedback: (FeedbackItem & { slug: string })[];
  activity: ActivityItem[];
}
const KEY = 'goal_platform_dev_db_v3';
const OWNER = 'مدیر اصلی';
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
const now = () => Math.floor(Date.now() / 1000);
const nextId = (items: { id: number }[]) => Math.max(0, ...items.map((i) => i.id)) + 1;

function load(): DevDb {
  try {
    const db = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (db?.goals) return db;
  } catch { /* ignore */ }
  return {
    goals: {
      kiyan: {
        config: null, score: 0, target: DEFAULT_TARGET, updatedAt: now(), scoreUpdatedAt: now(), editorPassword: null,
        draft: null, draftToken: 'dev-kiyan', published: true, revision: 1, clientId: null,
      },
    },
    aliases: {}, log: [], defaultGoal: 'kiyan', clients: [], users: [], revisions: [], feedback: [], activity: [],
  };
}
const store = (db: DevDb) => localStorage.setItem(KEY, JSON.stringify(db));

/** Loads the database, runs a change on it and stores the result. */
function change<T>(token: string, fn: (db: DevDb) => T): T {
  auth(token);
  const db = load();
  const result = fn(db);
  store(db);
  return result;
}
const auth = (token: string | undefined) => {
  if (!token?.startsWith('dev-')) throw new ApiError('unauthorized', 401);
};
const resolve = (db: DevDb, slug: string | null) => {
  const key = slug && db.goals[slug] ? slug : slug ? db.aliases[slug] : db.defaultGoal;
  if (!key || !db.goals[key] || db.goals[key].deleted) throw new ApiError('not_found', 404);
  return key;
};
const act = (db: DevDb, action: string, subject: string, actor = OWNER) =>
  db.activity.unshift({ id: nextId(db.activity), actor, action, subject, at: now() });

const teamTotals = (db: DevDb, slug: string) => {
  const totals = new Map<string, number>();
  for (const e of db.log) if (e.slug === slug && e.team) totals.set(e.team, (totals.get(e.team) ?? 0) + e.newScore - e.oldScore);
  return [...totals].map(([id, score]) => ({ id, score }));
};
const trend = (db: DevDb, slug: string): TrendDay[] => {
  const days = new Map<string, number>();
  for (const e of db.log) if (e.slug === slug) days.set(localDay(new Date(e.at * 1000)), e.newScore);
  return [...days].map(([day, score]) => ({ day, score }));
};
const publicGoal = (db: DevDb, slug: string, draft = false): GoalPayload => {
  const g = db.goals[slug];
  return {
    slug,
    config: draft && g.draft ? g.draft.config : g.config,
    score: g.score,
    target: draft && g.draft ? g.draft.target : g.target,
    updatedAt: g.updatedAt,
    scoreUpdatedAt: g.scoreUpdatedAt,
    isDraft: draft,
    revision: g.revision,
    teams: teamTotals(db, slug),
    trend: trend(db, slug),
  };
};
const studioGoal = (db: DevDb, slug: string): StudioGoal => {
  const g = db.goals[slug];
  return {
    ...publicGoal(db, slug),
    draft: g.draft,
    draftToken: g.draftToken,
    published: g.published,
    hasEditorPassword: !!g.editorPassword,
    clientId: g.clientId,
    savedBy: OWNER,
  };
};
const log = (db: DevDb, slug: string, kind: HistoryEntry['kind'], oldScore: number, newScore: number, note: string | null, team: string | null = null) => {
  const id = nextId(db.log);
  db.log.push({ id, slug, kind, oldScore, newScore, actor: 'platform', actorName: OWNER, team, note, reverted: false, at: now() });
  return id;
};
const replaceDefault = (db: DevDb, slug: string) => {
  if (db.defaultGoal !== slug) return;
  db.defaultGoal = Object.keys(db.goals).find((k) => db.goals[k].published && !db.goals[k].archived && !db.goals[k].deleted) ?? null;
};
const reviewGoal = (db: DevDb, access: ReviewAccess) => {
  const key = resolve(db, access.goal);
  if (access.draft !== db.goals[key].draftToken) auth(access.token);
  return key;
};
const feedbackOf = (db: DevDb, slug: string) => ({ items: db.feedback.filter((f) => f.slug === slug).reverse() });

export const devApi: Api = {
  async getGoal(slug, _signal, draftToken) {
    const db = load();
    const key = resolve(db, slug);
    const g = db.goals[key];
    const previewing = !!draftToken && draftToken === g.draftToken;
    if (!g.published && !previewing) throw new ApiError('not_found', 404);
    return { ...publicGoal(db, key, previewing), platform: db.platform ?? EMPTY_PROFILE };
  },
  getPlatform: async () => load().platform ?? EMPTY_PROFILE,
  savePlatform: async (token, profile) =>
    change(token, (db) => (db.platform = { ...profile, contacts: profile.contacts.filter((c) => c.value.trim()).slice(0, 12) })),
  async login(password) {
    if (!password) throw new ApiError('invalid_password', 401);
    return { token: 'dev-platform', expiresAt: now() + 43_200, scope: 'platform' };
  },
  updateScore: async (token, slug, update) =>
    change(token, (db) => {
      const key = resolve(db, slug);
      const g = db.goals[key];
      const old = g.score;
      if (update.mode === 'set' && update.expectedScore !== undefined && update.expectedScore !== old) {
        throw new ApiError('score_changed', 409, { current: old });
      }
      const next = update.mode === 'add' ? old + update.amount : update.score;
      if (next < 0) throw new ApiError('below_zero', 400, { current: old });
      if (update.mode === 'set' && update.target !== undefined) g.target = update.target;
      let entryId: number | null = null;
      if (next !== old) {
        g.score = next;
        g.scoreUpdatedAt = now();
        entryId = log(db, key, update.mode, old, next, update.note?.trim() || null, update.mode === 'add' ? update.team || null : null);
      }
      return { ...publicGoal(db, key), entryId };
    }),
  async history(token, slug) {
    auth(token);
    const db = load();
    const key = resolve(db, slug);
    const entries = db.log.filter((e) => e.slug === key).reverse().slice(0, 30);
    const latest = entries[0];
    const undoableId = latest && latest.kind !== 'undo' && !latest.reverted && latest.newScore === db.goals[key].score ? latest.id : null;
    return { entries, undoableId };
  },
  async undo(token, slug, entryId) {
    const { undoableId } = await devApi.history(token, slug);
    if (undoableId !== entryId) throw new ApiError('cannot_undo', 409);
    return change(token, (db) => {
      const key = resolve(db, slug);
      const entry = db.log.find((e) => e.id === entryId)!;
      entry.reverted = true;
      const g = db.goals[key];
      log(db, key, 'undo', g.score, entry.oldScore, `#${entryId}`, entry.team);
      g.score = entry.oldScore;
      g.scoreUpdatedAt = now();
      return publicGoal(db, key);
    });
  },
  async report(token, slug, from, to) {
    auth(token);
    const db = load();
    const key = resolve(db, slug);
    const day = (e: HistoryEntry) => localDay(new Date(e.at * 1000));
    const entries = db.log.filter((e) => e.slug === key && (!from || day(e) >= from) && (!to || day(e) < addDays(to, 1))).reverse();
    return { goal: publicGoal(db, key), entries, truncated: false, teams: teamTotals(db, key), trend: trend(db, key) };
  },
  async list(token) {
    auth(token);
    const db = load();
    const goals = Object.entries(db.goals)
      .map(([slug, g]) => ({
        slug,
        name: ((g.draft?.config ?? g.config) as { name?: string } | null)?.name ?? null,
        score: g.score,
        target: g.target,
        schedule: (g.config as { schedule?: unknown } | null)?.schedule ?? null,
        updatedAt: g.updatedAt,
        scoreUpdatedAt: g.scoreUpdatedAt,
        hasEditorPassword: !!g.editorPassword,
        hasDraft: !!g.draft,
        draftToken: g.draftToken,
        published: g.published,
        clientId: g.clientId,
        archived: !!g.archived,
        deleted: !!g.deleted,
        savedBy: OWNER,
        comments: db.feedback.filter((f) => f.slug === slug && f.kind === 'comment' && !f.resolved).length,
        approved: db.feedback.some((f) => f.slug === slug && f.kind === 'approve' && f.revision === g.revision),
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return { goals, clients: db.clients, defaultGoal: db.defaultGoal, platform: db.platform ?? EMPTY_PROFILE };
  },
  async getForEdit(token, slug) {
    auth(token);
    const db = load();
    return studioGoal(db, resolve(db, slug));
  },
  save: async (token, input) =>
    change(token, (db) => {
      if (!SLUG.test(input.slug)) throw new ApiError('invalid_slug', 400);
      const existing = input.originalSlug ? db.goals[input.originalSlug] : undefined;
      if (input.originalSlug && !existing) throw new ApiError('not_found', 404);
      if (input.slug !== input.originalSlug && db.goals[input.slug]) throw new ApiError('slug_taken', 409);
      if (existing && input.expectedRevision !== undefined && input.expectedRevision !== existing.revision) {
        throw new ApiError('design_changed', 409, { by: OWNER });
      }
      const oldScore = existing?.score ?? 0;
      if (existing && input.score !== undefined && input.expectedScore !== undefined && input.expectedScore !== oldScore) {
        throw new ApiError('score_changed', 409, { current: oldScore });
      }
      const score = input.score ?? oldScore;
      const keepLive = !input.publish && !!existing;
      const slug = keepLive && existing.published ? input.originalSlug! : input.slug;
      db.goals[slug] = {
        config: keepLive ? existing.config : input.config,
        target: keepLive ? existing.target : input.target,
        draft: input.publish ? null : { config: input.config, target: input.target, slug: input.slug },
        published: input.publish || !!existing?.published,
        score,
        editorPassword: input.editorPassword === null ? null : input.editorPassword || (existing?.editorPassword ?? null),
        updatedAt: now(),
        scoreUpdatedAt: score !== oldScore || !existing ? now() : existing.scoreUpdatedAt,
        draftToken: existing?.draftToken ?? `dev-${Math.random().toString(36).slice(2)}`,
        revision: (existing?.revision ?? 0) + 1,
        clientId: input.clientId === undefined ? existing?.clientId ?? null : input.clientId,
        archived: existing?.archived,
      };
      const old = input.originalSlug;
      if (old && old !== slug) {
        delete db.goals[old];
        for (const k of Object.keys(db.aliases)) if (db.aliases[k] === old) db.aliases[k] = slug;
        db.aliases[old] = slug;
        for (const list of [db.log, db.revisions, db.feedback]) list.forEach((e) => e.slug === old && (e.slug = slug));
        if (db.defaultGoal === old) db.defaultGoal = slug;
      }
      delete db.aliases[slug];
      if (score !== oldScore) log(db, slug, 'set', oldScore, score, 'studio');
      if (input.publish) db.revisions.unshift({ id: nextId(db.revisions), slug, author: OWNER, target: input.target, config: input.config, at: now() });
      if (db.goals[slug].published) db.defaultGoal ??= slug;
      act(db, input.publish ? 'publish' : 'draft', slug);
      return studioGoal(db, slug);
    }),
  discardDraft: async (token, slug) =>
    change(token, (db) => {
      const key = resolve(db, slug);
      db.goals[key].draft = null;
      db.goals[key].revision++;
      return studioGoal(db, key);
    }),
  remove: async (token, slug) =>
    change(token, (db) => {
      db.goals[slug].deleted = true;
      replaceDefault(db, slug);
      act(db, 'delete', slug);
    }),
  restore: async (token, slug) => change(token, (db) => void (db.goals[slug].deleted = false)),
  archive: async (token, slug, archived) =>
    change(token, (db) => {
      db.goals[slug].archived = archived;
      if (archived) replaceDefault(db, slug);
    }),
  purge: async (token, slug) =>
    change(token, (db) => {
      delete db.goals[slug];
      db.log = db.log.filter((e) => e.slug !== slug);
      db.revisions = db.revisions.filter((e) => e.slug !== slug);
      db.feedback = db.feedback.filter((e) => e.slug !== slug);
      for (const k of Object.keys(db.aliases)) if (db.aliases[k] === slug) delete db.aliases[k];
    }),
  setDefault: async (token, slug) =>
    change(token, (db) => {
      if (!db.goals[slug]?.published) throw new ApiError('not_found', 404);
      db.defaultGoal = slug;
    }),
  async upload(token, _kind, file) {
    auth(token);
    // No server to store files: keep it in memory for this browser session.
    return { url: URL.createObjectURL(file) };
  },
  async me(token) {
    auth(token);
    return { role: 'owner', name: OWNER, clientId: null, clientName: null };
  },
  changePassword: async () => {
    throw new ApiError('forbidden', 403);
  },
  inviteInfo: async () => {
    throw new ApiError('invalid_invite', 404);
  },
  acceptInvite: async () => {
    throw new ApiError('invalid_invite', 404);
  },
  async listUsers(token) {
    auth(token);
    return { users: load().users, roles: ['admin', 'designer', 'manager', 'editor'] };
  },
  saveUser: async (token, input) =>
    change(token, (db) => {
      const old = db.users.find((u) => u.id === input.id);
      const user: User = {
        id: old?.id ?? nextId(db.users),
        name: input.name ?? '',
        username: input.username ?? '',
        role: input.role ?? 'editor',
        clientId: input.clientId ?? null,
        disabled: !!input.disabled,
        active: !!old?.active,
      };
      if (!user.name) throw new ApiError('name_required', 400);
      if (db.users.some((u) => u.username === user.username && u.id !== user.id)) throw new ApiError('username_taken', 409);
      db.users = [...db.users.filter((u) => u.id !== user.id), user];
      return { user, invite: old ? null : 'dev-invite' };
    }),
  inviteUser: async () => ({ invite: 'dev-invite' }),
  deleteUser: async (token, id) => change(token, (db) => void (db.users = db.users.filter((u) => u.id !== id))),
  async listClients(token) {
    auth(token);
    return { clients: load().clients };
  },
  saveClient: async (token, input) =>
    change(token, (db) => {
      const old = db.clients.find((c) => c.id === input.id);
      const client: Client = { id: old?.id ?? nextId(db.clients), name: input.name ?? old?.name ?? '', brand: input.brand === undefined ? old?.brand ?? null : input.brand };
      if (!client.name) throw new ApiError('name_required', 400);
      db.clients = [...db.clients.filter((c) => c.id !== client.id), client];
      return client;
    }),
  deleteClient: async (token, id) =>
    change(token, (db) => {
      if (Object.values(db.goals).some((g) => g.clientId === id) || db.users.some((u) => u.clientId === id)) throw new ApiError('client_in_use', 409);
      db.clients = db.clients.filter((c) => c.id !== id);
    }),
  async revisions(token, slug) {
    auth(token);
    return { items: load().revisions.filter((r) => r.slug === slug) };
  },
  async revision(token, slug, id) {
    auth(token);
    const found = load().revisions.find((r) => r.slug === slug && r.id === id);
    if (!found) throw new ApiError('not_found', 404);
    return { config: found.config, target: found.target };
  },
  async activity(token) {
    auth(token);
    return { items: load().activity };
  },
  async feedbackList(access) {
    const db = load();
    return feedbackOf(db, reviewGoal(db, access));
  },
  async feedback(access, input) {
    const db = load();
    const slug = reviewGoal(db, access);
    if (!input.author.trim()) throw new ApiError('name_required', 400);
    if (input.kind === 'approve' && input.revision !== db.goals[slug].revision) throw new ApiError('design_changed', 409);
    db.feedback.push({ id: nextId(db.feedback), slug, kind: input.kind, author: input.author.trim(), body: input.body.trim(), revision: db.goals[slug].revision, resolved: false, at: now() });
    act(db, input.kind, slug, input.author.trim());
    store(db);
    return feedbackOf(db, slug);
  },
  resolveFeedback: async (token, id, resolved) =>
    change(token, (db) => {
      const item = db.feedback.find((f) => f.id === id);
      if (item) item.resolved = resolved;
    }),
};
