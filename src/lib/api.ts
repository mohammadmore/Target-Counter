import { API_URL } from '../config';

export const CONTACT_TYPES = ['website', 'email', 'phone', 'whatsapp', 'telegram', 'instagram', 'linkedin', 'link'] as const;
export type ContactType = (typeof CONTACT_TYPES)[number];

export interface Contact {
  type: ContactType;
  value: string;
  label: string;
}

/** The studio's own branding, shown in the credit on every page. */
export interface PlatformProfile {
  /** Logo for light backgrounds ("uploads/…" or https). Empty = built-in mark. */
  logoLight: string;
  /** Logo for dark backgrounds. */
  logoDark: string;
  contacts: Contact[];
}

export const EMPTY_PROFILE: PlatformProfile = { logoLight: '', logoDark: '', contacts: [] };

export interface GoalPayload {
  slug: string;
  /** Raw stored config — always pass through normalizeConfig(). null = legacy Kiyan page. */
  config: unknown;
  score: number;
  target: number;
  updatedAt: number;
  /** Unix seconds of the last score change. */
  scoreUpdatedAt: number;
  /** True when this payload shows an unpublished draft (preview link). */
  isDraft: boolean;
  /** Changes with every design save. */
  revision?: number;
  /** Net score per team id. */
  teams?: { id: string; score: number }[];
  /** Score at the end of each day that had an update. */
  trend?: TrendDay[];
  /** Included by the server so the credit needs no extra request. */
  platform?: PlatformProfile;
  /** Sent back when polling; the server answers "unchanged" while it still matches. */
  tag?: string;
}

export interface TrendDay {
  /** YYYY-MM-DD */
  day: string;
  score: number;
}

export interface StudioGoal extends GoalPayload {
  draft: { config: unknown; target: number; slug?: string; passwordChanged?: boolean } | null;
  draftToken: string | null;
  published: boolean;
  hasEditorPassword: boolean;
  clientId: number | null;
  savedBy: string | null;
}

export const ROLES = ['owner', 'admin', 'designer', 'manager', 'editor'] as const;
export type Role = (typeof ROLES)[number];

export interface Me {
  role: Role;
  name: string;
  clientId: number | null;
  clientName: string | null;
}

export interface User {
  id: number;
  name: string;
  username: string;
  role: Exclude<Role, 'owner'>;
  clientId: number | null;
  disabled: boolean;
  /** Has chosen a password. */
  active: boolean;
}

export interface Client {
  id: number;
  name: string;
  /** Saved look (see goal/brand.ts), or null. */
  brand: unknown;
}

export interface Revision {
  id: number;
  author: string | null;
  target: number;
  at: number;
}

export interface FeedbackItem {
  id: number;
  revision: number;
  kind: 'comment' | 'approve';
  author: string;
  body: string;
  resolved: boolean;
  at: number;
}

export interface ActivityItem {
  id: number;
  actor: string;
  action: string;
  subject: string;
  at: number;
}

export interface ReportData {
  goal: GoalPayload;
  /** Newest first. */
  entries: HistoryEntry[];
  /** True when older entries were left out. */
  truncated: boolean;
  teams: { id: string; score: number }[];
  trend: TrendDay[];
}

export interface GoalSummary {
  slug: string;
  name: string | null;
  score: number;
  target: number;
  updatedAt: number;
  scoreUpdatedAt: number;
  hasEditorPassword: boolean;
  hasDraft: boolean;
  /** For the preview link; null when this person may not review drafts. */
  draftToken: string | null;
  published: boolean;
  schedule: unknown;
  clientId: number | null;
  archived: boolean;
  deleted: boolean;
  savedBy: string | null;
  /** Open comments from the client. */
  comments: number;
  /** The client approved the current design. */
  approved: boolean;
}

export interface HistoryEntry {
  id: number;
  kind: 'add' | 'set' | 'undo';
  oldScore: number;
  newScore: number;
  actor: 'platform' | 'editor';
  actorName: string | null;
  team: string | null;
  note: string | null;
  reverted: boolean;
  at: number;
}

export interface LoginResult {
  token: string;
  /** Unix seconds */
  expiresAt: number;
  scope: 'platform' | 'editor';
}

/** `requestId` makes re-sending safe: the server records each id only once. */
export type ScoreUpdate = { requestId?: string; note?: string; actorName?: string } & (
  | { mode: 'add'; amount: number; team?: string }
  | { mode: 'set'; score: number; expectedScore?: number; target?: number }
);

export interface SaveGoalInput {
  originalSlug: string | null;
  slug: string;
  config: unknown;
  target: number;
  /** false = save as draft (live page unchanged). */
  publish: boolean;
  /** Only sent when the admin explicitly changed it. */
  score?: number;
  expectedScore?: number;
  /** undefined/"" = keep, null = remove, string = set */
  editorPassword?: string | null;
  /** Revision the edit started from; a mismatch is refused with design_changed. */
  expectedRevision?: number;
  clientId?: number | null;
}

export type ApiErrorCode =
  | 'unavailable'
  | 'not_configured'
  | 'not_found'
  | 'invalid_password'
  | 'too_many_attempts'
  | 'unauthorized'
  | 'forbidden'
  | 'invalid_score'
  | 'invalid_target'
  | 'score_exceeds_target'
  | 'below_zero'
  | 'score_changed'
  | 'cannot_undo'
  | 'invalid_slug'
  | 'slug_taken'
  | 'invalid_config'
  | 'weak_password'
  | 'file_too_large'
  | 'unsupported_file'
  | 'upload_failed'
  | 'design_changed'
  | 'invalid_team'
  | 'name_required'
  | 'invalid_username'
  | 'username_taken'
  | 'client_required'
  | 'client_in_use'
  | 'own_account'
  | 'invalid_invite'
  | 'invalid_request'
  | 'server_error'
  | 'unknown';

export class ApiError extends Error {
  constructor(
    public readonly code: ApiErrorCode,
    public readonly status?: number,
    /** Server-provided extras, e.g. the current score on conflicts. */
    public readonly details: { current?: number; by?: string | null } = {},
  ) {
    super(code);
    this.name = 'ApiError';
  }
}

const KNOWN_CODES = new Set<string>([
  'not_configured', 'not_found', 'invalid_password', 'too_many_attempts', 'unauthorized', 'forbidden', 'invalid_score',
  'invalid_target', 'score_exceeds_target', 'below_zero', 'score_changed', 'cannot_undo', 'invalid_slug', 'slug_taken',
  'invalid_config', 'weak_password', 'file_too_large', 'unsupported_file', 'upload_failed', 'server_error',
  'design_changed', 'invalid_team', 'name_required', 'invalid_username', 'username_taken', 'client_required', 'client_in_use', 'own_account', 'invalid_invite', 'invalid_request',
]);

/** Persian messages for the studio (the score editor has its own fa/ar/en copy). */
export const ERROR_MESSAGES: Record<ApiErrorCode, string> = {
  unavailable: 'ارتباط با سرور برقرار نشد. اتصال اینترنت را بررسی کنید.',
  not_configured: 'سرور هنوز پیکربندی نشده است (فایل kiyan-config.php).',
  not_found: 'این صفحه پیدا نشد.',
  invalid_password: 'نام کاربری یا رمز عبور اشتباه است.',
  too_many_attempts: 'تعداد تلاش‌های ناموفق زیاد بود. ۱۵ دقیقه دیگر دوباره امتحان کنید.',
  unauthorized: 'نشست شما منقضی شده است. لطفاً دوباره وارد شوید.',
  forbidden: 'شما اجازه‌ی این کار را ندارید.',
  invalid_score: 'عدد وارد شده معتبر نیست.',
  invalid_target: 'هدف وارد شده معتبر نیست.',
  score_exceeds_target: 'امتیاز نمی‌تواند بیشتر از هدف باشد.',
  below_zero: 'امتیاز نمی‌تواند کمتر از صفر شود.',
  score_changed: 'در این فاصله امتیاز توسط شخص دیگری تغییر کرده است.',
  cannot_undo: 'این ثبت دیگر قابل برگشت نیست.',
  invalid_slug: 'آدرس صفحه فقط می‌تواند حروف کوچک انگلیسی، عدد و خط تیره باشد.',
  slug_taken: 'این آدرس قبلاً برای صفحه‌ی دیگری استفاده شده است.',
  invalid_config: 'تنظیمات صفحه معتبر نیست یا بیش از حد بزرگ است.',
  weak_password: 'رمز خیلی کوتاه است (رمز ویرایشگر حداقل ۶ و رمز حساب کاربری حداقل ۸ کاراکتر).',
  design_changed: 'در این فاصله شخص دیگری این طراحی را تغییر داده است.',
  invalid_team: 'این تیم دیگر در صفحه تعریف نشده است.',
  name_required: 'نام را بنویسید.',
  invalid_username: 'نام کاربری فقط حروف انگلیسی، عدد، نقطه و خط تیره (۳ تا ۴۰ کاراکتر).',
  username_taken: 'این نام کاربری قبلاً استفاده شده است.',
  client_required: 'یک مشتری انتخاب کنید.',
  client_in_use: 'این مشتری هنوز صفحه یا کاربر دارد. اول آن‌ها را به مشتری دیگری منتقل یا حذف کنید.',
  own_account: 'حساب خودتان را نمی‌توانید از اینجا تغییر دهید.',
  invalid_invite: 'این لینک استفاده شده یا منقضی شده است. از مدیر استودیو لینک تازه بخواهید.',
  invalid_request: 'درخواست کامل نیست.',
  file_too_large: 'حجم فایل بیش از حد مجاز است (تصویر ۵ و فونت ۳ مگابایت).',
  unsupported_file: 'نوع فایل پشتیبانی نمی‌شود.',
  upload_failed: 'آپلود فایل ناموفق بود.',
  server_error: 'خطای سرور؛ تغییرات ذخیره نشد.',
  unknown: 'خطای ناشناخته رخ داد.',
};

export const messageFor = (err: unknown) => (err instanceof ApiError ? ERROR_MESSAGES[err.code] : ERROR_MESSAGES.unknown);

async function request<T>(init: RequestInit = {}, query = ''): Promise<T> {
  let response: Response;
  try {
    response = await fetch(API_URL + query, { cache: 'no-store', ...init });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new ApiError('unavailable');
  }
  return parseResponse<T>(response);
}

/** Shared with the early prefetch started in index.html. */
export async function parseResponse<T>(response: Response): Promise<T> {
  // e.g. the Vite dev server answers with index.html because PHP isn't running.
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) throw new ApiError('unavailable', response.status);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError('unavailable', response.status);
  }
  if (!response.ok) {
    const b = body as { error?: string; current?: number; by?: string | null };
    const code = b?.error ?? '';
    throw new ApiError(KNOWN_CODES.has(code) ? (code as ApiErrorCode) : 'unknown', response.status, { current: b?.current, by: b?.by });
  }
  return body as T;
}

const post = <T>(payload: Record<string, unknown>, token?: string) =>
  request<T>({
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(payload),
  });

export const goalQuery = (slug: string | null, draftToken?: string | null, since?: string) => {
  const q = new URLSearchParams();
  if (slug) q.set('goal', slug);
  if (draftToken) q.set('draft', draftToken);
  if (since) q.set('since', since);
  const s = q.toString();
  return s ? `?${s}` : '';
};

export interface Api {
  getGoal(slug: string | null, signal?: AbortSignal, draftToken?: string | null, since?: string): Promise<GoalPayload | { unchanged: true }>;
  login(password: string, options?: { goal?: string; remember?: boolean; username?: string }): Promise<LoginResult>;
  updateScore(token: string, goal: string, update: ScoreUpdate): Promise<GoalPayload & { entryId: number | null }>;
  history(token: string, goal: string): Promise<{ entries: HistoryEntry[]; undoableId: number | null }>;
  undo(token: string, goal: string, entryId: number): Promise<GoalPayload>;
  list(token: string): Promise<{ goals: GoalSummary[]; clients: Client[]; defaultGoal: string | null; platform?: PlatformProfile }>;
  getPlatform(): Promise<PlatformProfile>;
  savePlatform(token: string, profile: PlatformProfile): Promise<PlatformProfile>;
  getForEdit(token: string, goal: string): Promise<StudioGoal>;
  save(token: string, input: SaveGoalInput): Promise<StudioGoal>;
  discardDraft(token: string, goal: string): Promise<StudioGoal>;
  remove(token: string, goal: string): Promise<void>;
  setDefault(token: string, goal: string): Promise<void>;
  upload(token: string, kind: 'image' | 'font', file: File): Promise<{ url: string }>;
  report(token: string, goal: string, from?: string, to?: string): Promise<ReportData>;
  me(token: string): Promise<Me>;
  changePassword(token: string, current: string, password: string): Promise<LoginResult>;
  inviteInfo(invite: string): Promise<{ name: string; username: string }>;
  acceptInvite(invite: string, password: string): Promise<LoginResult>;
  listUsers(token: string): Promise<{ users: User[]; roles: User['role'][] }>;
  saveUser(token: string, user: Partial<User>): Promise<{ user: User; invite: string | null }>;
  inviteUser(token: string, id: number): Promise<{ invite: string }>;
  deleteUser(token: string, id: number): Promise<void>;
  listClients(token: string): Promise<{ clients: Client[] }>;
  saveClient(token: string, client: Partial<Client>): Promise<Client>;
  deleteClient(token: string, id: number): Promise<void>;
  archive(token: string, goal: string, archived: boolean): Promise<void>;
  restore(token: string, goal: string): Promise<void>;
  purge(token: string, goal: string): Promise<void>;
  revisions(token: string, goal: string): Promise<{ items: Revision[] }>;
  revision(token: string, goal: string, id: number): Promise<{ config: unknown; target: number }>;
  activity(token: string): Promise<{ items: ActivityItem[] }>;
  feedbackList(access: ReviewAccess): Promise<{ items: FeedbackItem[] }>;
  feedback(access: ReviewAccess, input: { kind: FeedbackItem['kind']; author: string; body: string; revision?: number }): Promise<{ items: FeedbackItem[] }>;
  resolveFeedback(token: string, id: number, resolved: boolean): Promise<void>;
}

/** Drafts are reviewed with the token in their link, or by a signed-in person. */
export interface ReviewAccess {
  goal: string;
  draft?: string | null;
  token?: string;
}

const realApi: Api = {
  getGoal: (slug, signal, draftToken, since) => request({ signal }, goalQuery(slug, draftToken, since)),
  login: (password, options = {}) => post<LoginResult>({ action: 'login', password, ...options }),
  updateScore: (token, goal, update) => post({ action: 'update', goal, ...update }, token),
  history: (token, goal) => post({ action: 'history', goal }, token),
  undo: (token, goal, entryId) => post({ action: 'undo', goal, entryId }, token),
  list: (token) => post({ action: 'list' }, token),
  getPlatform: () => request<PlatformProfile>({}, '?platform'),
  savePlatform: (token, profile) => post({ action: 'savePlatform', profile }, token),
  getForEdit: (token, goal) => post({ action: 'get', goal }, token),
  save: (token, input) => post({ action: 'save', ...input }, token),
  discardDraft: (token, goal) => post({ action: 'discardDraft', goal }, token),
  remove: (token, goal) => post({ action: 'delete', goal }, token),
  setDefault: (token, goal) => post({ action: 'setDefault', goal }, token),
  upload: (token, kind, file) => {
    const form = new FormData();
    form.append('action', 'upload');
    form.append('kind', kind);
    form.append('file', file);
    return request({ method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  },
  report: (token, goal, from, to) => post({ action: 'report', goal, from, to }, token),
  me: (token) => post({ action: 'me' }, token),
  changePassword: (token, current, password) => post({ action: 'changePassword', current, password }, token),
  inviteInfo: (invite) => post({ action: 'inviteInfo', token: invite }),
  acceptInvite: (invite, password) => post({ action: 'acceptInvite', token: invite, password }),
  listUsers: (token) => post({ action: 'listUsers' }, token),
  saveUser: (token, user) => post({ action: 'saveUser', ...user }, token),
  inviteUser: (token, id) => post({ action: 'inviteUser', id }, token),
  deleteUser: (token, id) => post({ action: 'deleteUser', id }, token),
  listClients: (token) => post({ action: 'listClients' }, token),
  saveClient: (token, client) => post({ action: 'saveClient', ...client }, token),
  deleteClient: (token, id) => post({ action: 'deleteClient', id }, token),
  archive: (token, goal, archived) => post({ action: 'archive', goal, archived }, token),
  restore: (token, goal) => post({ action: 'restore', goal }, token),
  purge: (token, goal) => post({ action: 'purge', goal }, token),
  revisions: (token, goal) => post({ action: 'revisions', goal }, token),
  revision: (token, goal, id) => post({ action: 'revision', goal, id }, token),
  activity: (token) => post({ action: 'activity' }, token),
  feedbackList: ({ token, ...access }) => post({ action: 'feedbackList', ...access }, token),
  feedback: ({ token, ...access }, input) => post({ action: 'feedback', ...access, ...input }, token),
  resolveFeedback: (token, id, resolved) => post({ action: 'resolveFeedback', id, resolved }, token),
};

let devApi: Api | null = null;

/** In development without PHP, falls back to a stand-in that keeps everything in this browser. */
async function withFallback<T>(call: (api: Api) => Promise<T>): Promise<T> {
  if (devApi) return call(devApi);
  try {
    return await call(realApi);
  } catch (err) {
    if (import.meta.env.DEV && err instanceof ApiError && err.code === 'unavailable') {
      console.info('[api] PHP backend not reachable — using local dev storage.');
      devApi = (await import('./devApi')).devApi;
      return call(devApi);
    }
    throw err;
  }
}

export const isDevStorage = () => devApi !== null;

export const api = new Proxy(realApi, {
  get:
    (_, method: keyof Api) =>
    (...args: unknown[]) =>
      withFallback((a) => (a[method] as (...x: unknown[]) => Promise<unknown>)(...args)),
});

// ---------------------------------------------------------------------------
// Token storage. "Remember me" keeps the token in localStorage (survives new
// tabs and restarts); otherwise sessionStorage (cleared with the tab).
// ---------------------------------------------------------------------------
const tokenKey = (scope: string) => `goal_token_${scope}`;

export function loadToken(scope: 'platform' | string): string | null {
  for (const store of [sessionStorage, localStorage]) {
    try {
      const stored = JSON.parse(store.getItem(tokenKey(scope)) ?? 'null');
      if (stored?.token && stored.expiresAt * 1000 > Date.now()) return stored.token;
    } catch { /* ignore */ }
    store.removeItem(tokenKey(scope));
  }
  return null;
}

export function storeToken(scope: 'platform' | string, result: LoginResult, remember = false) {
  clearToken(scope);
  (remember ? localStorage : sessionStorage).setItem(tokenKey(scope), JSON.stringify({ token: result.token, expiresAt: result.expiresAt }));
}

export function clearToken(scope: 'platform' | string) {
  sessionStorage.removeItem(tokenKey(scope));
  localStorage.removeItem(tokenKey(scope));
}

/** Whether this device has a saved login that can edit this goal. */
export const canEditOnThisDevice = (slug: string) => !!(loadToken('platform') || loadToken(slug));
