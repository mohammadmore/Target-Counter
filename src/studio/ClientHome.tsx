import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, FileSpreadsheet, Loader2, MessageSquare, PenLine, QrCode, Users } from 'lucide-react';
import { api, ApiError, messageFor, type GoalSummary } from '../lib/api';
import { setPlatformProfile } from '../lib/platform';
import { absoluteUrl, draftUrl, goalUrl, hrefFor, navigate } from '../router';
import ShareDialog from '../components/ShareDialog';
import AccountMenu from './AccountMenu';
import GoalProgress, { goalName } from './GoalProgress';
import { useMe } from './session';
import { buttonClass } from './ui';

/** What a client's own people see: their pages, designs waiting for approval, and reports. */
export default function ClientHome({ token, onLogout, onUnauthorized }: { token: string; onLogout: () => void; onUnauthorized: () => void }) {
  const me = useMe();
  const [goals, setGoals] = useState<GoalSummary[] | null>(null);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState<GoalSummary | null>(null);

  const load = useCallback(() => {
    api.list(token).then(
      (r) => {
        setGoals(r.goals);
        setPlatformProfile(r.platform);
        setError('');
      },
      (err) => (err instanceof ApiError && err.code === 'unauthorized' ? onUnauthorized() : setError(messageFor(err))),
    );
  }, [token, onUnauthorized]);
  useEffect(() => {
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, [load]);

  const small = `${buttonClass.ghost} !px-3 !py-2 !text-xs`;
  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-aurora">{me.clientName ?? 'صفحه‌های هدف'}</h1>
        <div className="flex gap-2">
          {me.role === 'manager' && (
            <button className={buttonClass.ghost} onClick={() => navigate({ kind: 'people' })}>
              <Users size={16} /> کاربران
            </button>
          )}
          <AccountMenu token={token} onLogout={onLogout} />
        </div>
      </header>
      {error && <p className="text-sm text-st-danger">{error}</p>}
      {goals === null && !error && <Loader2 className="animate-spin text-st-muted mx-auto" />}
      {goals?.length === 0 && <p className="glass rounded-2xl p-8 text-center text-st-muted">هنوز صفحه‌ای برای شما آماده نشده است.</p>}
      <ul className="space-y-4">
        {goals?.map((g) => {
          const waiting = g.draftToken && (g.hasDraft || !g.published);
          return (
            <li key={g.slug} className="glass rounded-2xl p-4 space-y-3">
              <h2 className="font-bold">{goalName(g)}</h2>
              {waiting && (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-sky-300/30 bg-sky-400/10 p-3 text-sm text-st-info">
                  <span className="flex-1 min-w-[12rem]">{g.approved ? 'این طراحی را تأیید کرده‌اید؛ منتظر انتشار استودیو است.' : 'یک طراحی تازه منتظر نظر یا تأیید شماست.'}</span>
                  <a className={small} href={draftUrl(g.slug, g.draftToken!)}>
                    {g.approved ? <CheckCircle2 size={14} /> : <MessageSquare size={14} />}
                    دیدن و نظر دادن
                  </a>
                </div>
              )}
              {g.published && (
                <>
                  <GoalProgress goal={g} />
                  <div className="flex flex-wrap gap-2">
                    <a className={`${buttonClass.primary} !py-2 !text-xs`} href={hrefFor({ kind: 'goal', slug: g.slug, edit: true })}>
                      <PenLine size={14} /> ثبت امتیاز
                    </a>
                    <a className={small} href={goalUrl(g.slug)} target="_blank" rel="noreferrer">
                      <ExternalLink size={14} /> مشاهده
                    </a>
                    <button className={small} onClick={() => navigate({ kind: 'report', slug: g.slug })}>
                      <FileSpreadsheet size={14} /> گزارش
                    </button>
                    <button className={small} onClick={() => setSharing(g)}>
                      <QrCode size={14} /> لینک و QR
                    </button>
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>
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
