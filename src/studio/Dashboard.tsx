import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Archive, ArchiveRestore, CheckCircle2, CopyPlus, ExternalLink, FileSpreadsheet, History, Home, Loader2, MessageSquare, Palette, PenLine, Plus, QrCode, RotateCcw, Search, Settings2, Star, Trash2, Users } from 'lucide-react';
import { api, isDevStorage, messageFor, ApiError, type Client, type GoalSummary } from '../lib/api';
import { formatNumber } from '../lib/format';
import { absoluteUrl, goalUrl, hrefFor, navigate } from '../router';
import { normalizeConfig } from '../goal/normalize';
import ShareDialog from '../components/ShareDialog';
import { setPlatformProfile } from '../lib/platform';
import AccountMenu from './AccountMenu';
import GoalProgress, { goalName, progressOf, scheduleOf } from './GoalProgress';
import { isAdminRole, useMe } from './session';
import { buttonClass, Segmented } from './ui';

type View = 'active' | 'archived' | 'trash';
type Sort = 'updated' | 'progress' | 'deadline' | 'name';

const viewOf = (g: GoalSummary): View => (g.deleted ? 'trash' : g.archived ? 'archived' : 'active');
/** Persian and Arabic keyboards write ی and ک differently. */
const searchable = (s: string) => s.toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ');

function Badge({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={`shrink-0 inline-flex items-center gap-1 text-[0.65rem] px-1.5 py-0.5 rounded-md border ${tone}`}>{children}</span>;
}

export default function Dashboard({ token, onLogout, onUnauthorized }: { token: string; onLogout: () => void; onUnauthorized: () => void }) {
  const me = useMe();
  const [goals, setGoals] = useState<GoalSummary[] | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [defaultGoal, setDefaultGoal] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState<GoalSummary | null>(null);
  const [view, setView] = useState<View>('active');
  const [sort, setSort] = useState<Sort>('updated');
  const [query, setQuery] = useState('');
  const [client, setClient] = useState('');

  const handle = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.code === 'unauthorized') onUnauthorized();
      else setError(messageFor(err));
    },
    [onUnauthorized],
  );

  const refresh = useCallback(async () => {
    try {
      const data = await api.list(token);
      setGoals(data.goals);
      setClients(data.clients);
      setPlatformProfile(data.platform);
      setDefaultGoal(data.defaultGoal);
      setError('');
    } catch (err) {
      handle(err);
    }
  }, [token, handle]);

  // Keep "last update" times and scores fresh while the dashboard is open.
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 60_000);
    return () => clearInterval(id);
  }, [refresh]);

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
      await refresh();
    } catch (err) {
      handle(err);
    }
  };

  const duplicate = (g: GoalSummary) =>
    run(async () => {
      const goal = await api.getForEdit(token, g.slug);
      const config = normalizeConfig(goal.draft ? goal.draft.config : goal.config);
      config.name = `${config.name} (کپی)`;
      const base = g.slug.slice(0, 38);
      let slug = `${base}-copy`;
      for (let i = 2; goals?.some((x) => x.slug === slug); i++) slug = `${base}-copy-${i}`;
      // The copy starts unpublished with a zero score, so nothing appears publicly by accident.
      await api.save(token, { originalSlug: null, slug, config, target: goal.draft?.target ?? goal.target, publish: false, clientId: g.clientId });
    });

  const clientNames = useMemo(() => new Map(clients.map((c) => [c.id, c.name])), [clients]);
  const shown = useMemo(() => {
    const words = searchable(query).split(/\s+/).filter(Boolean);
    const list = (goals ?? []).filter((g) => {
      if (viewOf(g) !== view) return false;
      if (client && String(g.clientId ?? 'none') !== client) return false;
      const text = searchable(`${goalName(g)} ${g.slug} ${clientNames.get(g.clientId ?? 0) ?? ''}`);
      return words.every((w) => text.includes(w));
    });
    const compare: Record<Sort, (a: GoalSummary, b: GoalSummary) => number> = {
      updated: (a, b) => Math.max(b.updatedAt, b.scoreUpdatedAt) - Math.max(a.updatedAt, a.scoreUpdatedAt),
      progress: (a, b) => progressOf(b) - progressOf(a),
      deadline: (a, b) => (scheduleOf(a).end || '9').localeCompare(scheduleOf(b).end || '9'),
      name: (a, b) => goalName(a).localeCompare(goalName(b), 'fa'),
    };
    return list.sort(compare[sort]);
  }, [goals, view, client, query, sort, clientNames]);

  const count = (v: View) => goals?.filter((g) => viewOf(g) === v).length ?? 0;
  const small = `${buttonClass.ghost} !px-2.5 !py-1.5 !text-xs`;
  const select = 'studio-field rounded-xl px-2 py-2 text-xs';

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-aurora">صفحه‌های هدف</h1>
        <div className="flex flex-wrap gap-2">
          <button className={buttonClass.primary} onClick={() => navigate({ kind: 'wizard', slug: null })}>
            <Plus size={16} />
            صفحه‌ی جدید
          </button>
          <button className={`${buttonClass.ghost} max-sm:!px-2.5`} onClick={() => navigate({ kind: 'people' })} title="کاربران و مشتریان">
            <Users size={16} />
            <span className="max-sm:hidden">کاربران و مشتریان</span>
          </button>
          <button className={`${buttonClass.ghost} !px-2.5`} onClick={() => navigate({ kind: 'activity' })} title="گزارش فعالیت" aria-label="گزارش فعالیت">
            <History size={16} />
          </button>
          {isAdminRole(me.role) && (
            <button className={`${buttonClass.ghost} !px-2.5`} onClick={() => navigate({ kind: 'settings' })} title="تنظیمات" aria-label="تنظیمات">
              <Settings2 size={16} />
            </button>
          )}
          <AccountMenu token={token} onLogout={onLogout} />
        </div>
      </header>

      {isDevStorage() && (
        <p className="glass-soft text-xs rounded-xl !border-amber-300/30 text-st-warn px-3 py-2">حالت توسعه: سرور PHP در دسترس نیست و داده‌ها فقط در همین مرورگر ذخیره می‌شوند.</p>
      )}
      {error && (
        <p className="text-sm text-st-danger" role="alert">
          {error}
        </p>
      )}

      {goals && goals.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex-1 min-w-[12rem]">
            <Search size={15} className="absolute top-1/2 -translate-y-1/2 start-3 text-st-muted" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} className="studio-field w-full rounded-xl ps-9 pe-3 py-2 text-sm" placeholder="جست‌وجوی نام، آدرس یا مشتری" aria-label="جست‌وجو" />
          </label>
          {clients.length > 0 && (
            <select className={select} value={client} onChange={(e) => setClient(e.target.value)} aria-label="مشتری">
              <option value="">همهٔ مشتریان</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value="none">بدون مشتری</option>
            </select>
          )}
          <select className={select} value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="ترتیب">
            <option value="updated">تازه‌ترین</option>
            <option value="progress">بیشترین پیشرفت</option>
            <option value="deadline">نزدیک‌ترین مهلت</option>
            <option value="name">نام</option>
          </select>
          <Segmented
            value={view}
            onChange={setView}
            options={(
              [
                ['active', 'فعال'],
                ['archived', 'بایگانی'],
                ['trash', 'سطل زباله'],
              ] as const
            ).map(([value, label]) => ({ value, label: `${label} ${formatNumber(count(value), 'fa')}` }))}
          />
        </div>
      )}

      {goals === null ? (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-st-muted" />
        </div>
      ) : goals.length === 0 ? (
        <div className="glass rounded-3xl !border-dashed p-12 text-center space-y-3">
          <p className="text-st-fg/80">هنوز هیچ صفحه‌ای نساخته‌اید.</p>
          <button className={buttonClass.primary} onClick={() => navigate({ kind: 'wizard', slug: null })}>
            <Plus size={16} />
            ساخت اولین صفحه
          </button>
        </div>
      ) : shown.length === 0 ? (
        <p className="glass rounded-2xl p-8 text-center text-sm text-st-muted">
          {query || client ? 'صفحه‌ای با این مشخصات پیدا نشد.' : view === 'trash' ? 'سطل زباله خالی است.' : view === 'archived' ? 'صفحه‌ای بایگانی نشده است.' : 'صفحهٔ فعالی ندارید.'}
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {shown.map((g) => {
            const name = goalName(g);
            return (
              <li key={g.slug} className="glass rounded-2xl p-4 space-y-3">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="font-bold break-words me-1">{name}</h2>
                    {g.slug === defaultGoal && (
                      <Badge tone="bg-violet-500/25 border-violet-300/20">
                        <Home size={11} /> صفحه‌ی اصلی
                      </Badge>
                    )}
                    {!g.published && <Badge tone="bg-st-fill/10 border-st-line/15">منتشر نشده</Badge>}
                    {g.published && g.hasDraft && <Badge tone="bg-sky-400/15 text-st-info border-sky-300/20">پیش‌نویس دارد</Badge>}
                    {g.approved && (g.hasDraft || !g.published) && (
                      <Badge tone="bg-emerald-400/15 text-st-ok border-emerald-300/20">
                        <CheckCircle2 size={11} /> مشتری تأیید کرد
                      </Badge>
                    )}
                    {g.comments > 0 && (
                      <Badge tone="bg-amber-400/15 text-st-warn border-amber-300/20">
                        <MessageSquare size={11} /> {formatNumber(g.comments, 'fa')} نظر
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-st-muted mt-0.5 flex flex-wrap gap-x-2">
                    <span className="font-mono" dir="ltr">
                      ?g={g.slug}
                    </span>
                    {g.clientId !== null && <span>{clientNames.get(g.clientId)}</span>}
                  </p>
                </div>

                <GoalProgress goal={g} />

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {view === 'trash' ? (
                    <>
                      <button className={small} onClick={() => run(() => api.restore(token, g.slug))}>
                        <RotateCcw size={14} /> برگرداندن
                      </button>
                      {isAdminRole(me.role) && (
                        <button
                          className={`${buttonClass.danger} !px-2.5 !py-1.5 !text-xs`}
                          onClick={() => window.confirm(`صفحه‌ی «${name}» با همه‌ی امتیازها و سابقه‌اش برای همیشه حذف شود؟ این کار برگشت ندارد.`) && run(() => api.purge(token, g.slug))}
                        >
                          <Trash2 size={14} /> حذف دائمی
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      {g.published && !g.archived && (
                        <a className={`${buttonClass.primary} !px-2.5 !py-1.5 !text-xs`} href={hrefFor({ kind: 'goal', slug: g.slug, edit: true })}>
                          <PenLine size={14} /> ثبت امتیاز
                        </a>
                      )}
                      <button className={small} onClick={() => navigate({ kind: 'wizard', slug: g.slug })}>
                        <Palette size={14} /> طراحی
                      </button>
                      {g.published && (
                        <>
                          <a className={small} href={goalUrl(g.slug)} target="_blank" rel="noreferrer">
                            <ExternalLink size={14} /> مشاهده
                          </a>
                          <button className={small} onClick={() => setSharing(g)}>
                            <QrCode size={14} /> لینک و QR
                          </button>
                        </>
                      )}
                      <button className={small} onClick={() => navigate({ kind: 'report', slug: g.slug })}>
                        <FileSpreadsheet size={14} /> گزارش
                      </button>
                      <button className={small} onClick={() => duplicate(g)} title="ساخت کپی از این صفحه" aria-label="ساخت کپی">
                        <CopyPlus size={14} />
                      </button>
                      {g.slug !== defaultGoal && g.published && !g.archived && (
                        <button className={small} onClick={() => run(() => api.setDefault(token, g.slug))} title="نمایش در آدرس اصلی سایت" aria-label="نمایش در آدرس اصلی سایت">
                          <Star size={14} />
                        </button>
                      )}
                      <button className={small} onClick={() => run(() => api.archive(token, g.slug, !g.archived))} title={g.archived ? 'برگرداندن به فعال‌ها' : 'بایگانی: از فهرست کنار می‌رود ولی لینکش کار می‌کند'} aria-label={g.archived ? 'خروج از بایگانی' : 'بایگانی'}>
                        {g.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                      </button>
                      <button
                        className={`${buttonClass.danger} !px-2.5 !py-1.5 !text-xs`}
                        onClick={() => window.confirm(`صفحه‌ی «${name}» به سطل زباله برود؟ لینکش از کار می‌افتد ولی می‌توانید آن را برگردانید.`) && run(() => api.remove(token, g.slug))}
                        title="انتقال به سطل زباله"
                        aria-label="انتقال به سطل زباله"
                      >
                        <Trash2 size={14} />
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {sharing && (
        <ShareDialog
          url={goalUrl(sharing.slug)}
          tvUrl={absoluteUrl({ kind: 'goal', slug: sharing.slug, edit: false, tv: true })}
          name={goalName(sharing)}
          slug={sharing.slug}
          lang="fa"
          tone="studio"
          onClose={() => setSharing(null)}
        />
      )}
    </div>
  );
}
