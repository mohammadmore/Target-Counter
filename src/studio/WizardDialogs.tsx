import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, RotateCcw } from 'lucide-react';
import { api, messageFor, type FeedbackItem, type Revision } from '../lib/api';
import { timeAgo } from '../page/chrome';
import { buttonClass, Dialog } from './ui';

/** Earlier published designs. Choosing one loads it into the editor; nothing is published by itself. */
export function VersionsDialog({ token, slug, onPick, onClose }: { token: string; slug: string; onPick: (v: { config: unknown; target: number }) => void; onClose: () => void }) {
  const [items, setItems] = useState<Revision[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(0);
  useEffect(() => {
    api.revisions(token, slug).then((r) => setItems(r.items), (err) => setError(messageFor(err)));
  }, [token, slug]);

  const pick = async (id: number) => {
    setBusy(id);
    try {
      onPick(await api.revision(token, slug, id));
    } catch (err) {
      setError(messageFor(err));
      setBusy(0);
    }
  };

  return (
    <Dialog title="نسخه‌های منتشرشده" onClose={onClose}>
      <p className="text-xs text-st-muted leading-relaxed">با انتخاب یک نسخه، طراحی آن در ویرایشگر باز می‌شود. صفحهٔ عمومی تا وقتی «انتشار» را نزنید تغییر نمی‌کند.</p>
      {error && <p className="text-sm text-st-danger">{error}</p>}
      {!items && !error && <Loader2 className="animate-spin text-st-muted mx-auto" />}
      {items?.length === 0 && <p className="text-sm text-st-muted">هنوز نسخه‌ای ذخیره نشده است. از انتشار بعدی به بعد، هر نسخه اینجا می‌ماند.</p>}
      <ul className="divide-y divide-st-line/10">
        {items?.map((v, i) => (
          <li key={v.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span>
              {new Date(v.at * 1000).toLocaleString('fa-IR', { dateStyle: 'medium', timeStyle: 'short' })}
              <span className="block text-xs text-st-muted">
                {v.author}
                {i === 0 && ' · نسخهٔ فعلی'}
              </span>
            </span>
            <button className={`${buttonClass.ghost} !py-1.5 !text-xs`} disabled={!!busy} onClick={() => pick(v.id)}>
              {busy === v.id ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
              باز کردن
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

/** What the client wrote on the draft link. */
export function FeedbackDialog({ token, items, onChange, onClose }: { token: string; items: FeedbackItem[]; onChange: (items: FeedbackItem[]) => void; onClose: () => void }) {
  const [error, setError] = useState('');
  const toggle = async (item: FeedbackItem) => {
    const mark = (resolved: boolean) => onChange(items.map((i) => (i.id === item.id ? { ...i, resolved } : i)));
    mark(!item.resolved);
    try {
      await api.resolveFeedback(token, item.id, !item.resolved);
    } catch (err) {
      mark(item.resolved);
      setError(messageFor(err));
    }
  };
  return (
    <Dialog title="نظر مشتری" onClose={onClose}>
      {error && <p className="text-sm text-st-danger">{error}</p>}
      {items.length === 0 && <p className="text-sm text-st-muted leading-relaxed">هنوز نظری ثبت نشده است. پیش‌نویس را ذخیره کنید و لینک پیش‌نمایش را بفرستید؛ مشتری همان‌جا نظر می‌دهد یا تأیید می‌کند.</p>}
      <ul className="space-y-3">
        {items.map((i) => (
          <li key={i.id} className={`glass-soft rounded-xl p-3 text-sm ${i.resolved ? 'opacity-60' : ''}`}>
            <div className="flex items-center justify-between gap-2">
              <span>
                <b>{i.author}</b> <span className="text-xs text-st-muted">{timeAgo(i.at, 'fa')}</span>
              </span>
              {i.kind === 'approve' ? (
                <span className="inline-flex items-center gap-1 text-xs text-st-ok">
                  <CheckCircle2 size={14} /> تأیید کرد
                </span>
              ) : (
                <label className="flex items-center gap-1.5 text-xs text-st-muted cursor-pointer">
                  <input type="checkbox" className="accent-fuchsia-500 w-4 h-4" checked={i.resolved} onChange={() => toggle(i)} /> انجام شد
                </label>
              )}
            </div>
            {i.body && <p className="mt-1.5 whitespace-pre-line break-words">{i.body}</p>}
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

export function ConflictDialog({ by, onReload, onOverwrite, onClose }: { by: string | null; onReload: () => void; onOverwrite: () => void; onClose: () => void }) {
  return (
    <Dialog title="این طراحی در این فاصله تغییر کرده است" onClose={onClose}>
      <p className="text-sm text-st-muted leading-relaxed">
        {by ? <b className="text-st-fg">{by}</b> : 'شخص دیگری'} بعد از باز کردن این صفحه توسط شما، طراحی را ذخیره کرده است. ذخیرهٔ شما متوقف شد تا کار او پاک نشود.
      </p>
      <div className="flex flex-wrap gap-2">
        <button className={buttonClass.primary} onClick={onReload}>
          باز کردن نسخهٔ تازه
        </button>
        <button className={buttonClass.danger} onClick={onOverwrite}>
          نسخهٔ من جایگزین شود
        </button>
      </div>
      <p className="text-xs text-st-muted">با باز کردن نسخهٔ تازه، تغییرات ذخیره‌نشدهٔ شما کنار گذاشته می‌شود؛ با «واگرد» می‌توانید به آن‌ها برگردید.</p>
    </Dialog>
  );
}
