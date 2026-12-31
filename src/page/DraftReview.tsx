import { useCallback, useEffect, useState } from 'react';
import { Check, CheckCircle2, Loader2, MessageSquare, X } from 'lucide-react';
import { api, ApiError, type FeedbackItem } from '../lib/api';
import type { Lang } from '../lib/format';
import { CHROME, timeAgo } from './chrome';

const NAME_KEY = 'review_name';

/** Comments and approval on a draft, for whoever has its preview link. */
export default function DraftReview({ goal, draft, revision, lang }: { goal: string; draft: string; revision: number; lang: Lang }) {
  const t = CHROME[lang];
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => api.feedbackList({ goal, draft }).then((r) => setItems(r.items), () => undefined), [goal, draft]);
  useEffect(() => {
    load();
  }, [load]);

  const approved = items.some((i) => i.kind === 'approve' && i.revision === revision);

  const send = async (kind: FeedbackItem['kind']) => {
    if (!name.trim()) return setError(t.nameNeeded);
    setBusy(true);
    setError('');
    try {
      localStorage.setItem(NAME_KEY, name.trim());
      const { items: fresh } = await api.feedback({ goal, draft }, { kind, author: name, body, revision });
      setItems(fresh);
      setBody('');
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'design_changed' ? t.changedSince : t.sendFailed);
    } finally {
      setBusy(false);
    }
  };

  const field = 'w-full rounded-xl bg-bg border border-primary/30 px-3 py-2 text-[0.9rem] text-text focus:outline-none focus:border-primary placeholder:text-text-muted/70';

  return (
    <div data-capture-skip="" className="fixed z-[58] bottom-[64px] right-4 left-4 sm:left-auto sm:w-[340px] flex flex-col items-end gap-2 text-start">
      {open && (
        <section className="anim-fade-up w-full max-h-[70dvh] overflow-y-auto rounded-2xl bg-surface border border-primary/35 shadow-2xl p-4 space-y-3" aria-label={t.reviewTitle}>
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-[0.95rem]">{t.reviewTitle}</h2>
            <button type="button" onClick={() => setOpen(false)} className="p-2 -m-2 text-text-muted" aria-label={t.close}>
              <X size={18} />
            </button>
          </div>
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t.yourName} aria-label={t.yourName} autoComplete="name" />
          <textarea className={field} rows={3} value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} placeholder={t.comment} aria-label={t.comment} />
          {error && (
            <p className="text-danger text-[0.8rem]" role="alert">
              {error}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2 text-[0.85rem] font-bold">
            <button type="button" disabled={busy || !body.trim()} onClick={() => send('comment')} className="rounded-xl border border-primary/40 text-primary-light py-2.5 disabled:opacity-50">
              {t.sendComment}
            </button>
            <button type="button" disabled={busy || approved} onClick={() => send('approve')} className="flex items-center justify-center gap-1.5 rounded-xl bg-primary text-bg py-2.5 disabled:opacity-70">
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
              {approved ? t.approved : t.approve}
            </button>
          </div>
          <p className="text-[0.75rem] text-text-muted">{t.approveNote}</p>
          {items.length > 0 && (
            <ul className="space-y-2 border-t border-primary/20 pt-3">
              {items.map((i) => (
                <li key={i.id} className={`text-[0.82rem] ${i.resolved ? 'opacity-60' : ''}`}>
                  <span className="font-bold">{i.author}</span> <span className="text-text-muted text-[0.72rem]">{timeAgo(i.at, lang)}</span>
                  {i.kind === 'approve' && (
                    <span className="ms-1.5 inline-flex items-center gap-1 text-primary-light text-[0.75rem]">
                      <CheckCircle2 size={12} /> {t.approved}
                    </span>
                  )}
                  {i.resolved && <span className="ms-1.5 text-[0.72rem] text-text-muted">({t.resolved})</span>}
                  {i.body && <p className="whitespace-pre-line text-text/90 break-words">{i.body}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex items-center gap-2 rounded-full bg-primary text-bg font-bold text-[0.85rem] px-4 py-2.5 shadow-xl">
        {approved ? <CheckCircle2 size={16} /> : <MessageSquare size={16} />}
        {approved ? t.approved : t.reviewTitle}
      </button>
    </div>
  );
}
