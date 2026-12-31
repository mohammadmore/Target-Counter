import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api, ApiError, messageFor, type ActivityItem } from '../lib/api';
import { navigate } from '../router';
import { PageHeader } from './ui';

const ACTIONS: Record<string, string> = {
  publish: 'صفحه را منتشر کرد',
  draft: 'پیش‌نویس ذخیره کرد',
  discardDraft: 'پیش‌نویس را دور انداخت',
  archive: 'صفحه را بایگانی کرد',
  unarchive: 'صفحه را از بایگانی درآورد',
  delete: 'صفحه را به سطل زباله برد',
  restore: 'صفحه را از سطل زباله برگرداند',
  purge: 'صفحه را برای همیشه حذف کرد',
  addUser: 'کاربر اضافه کرد',
  editUser: 'کاربر را ویرایش کرد',
  inviteUser: 'لینک تعیین رمز ساخت برای',
  deleteUser: 'کاربر را حذف کرد',
  client: 'مشتری را ذخیره کرد',
  deleteClient: 'مشتری را حذف کرد',
  comment: 'روی طراحی نظر داد',
  approve: 'طراحی را تأیید کرد',
};

/** Who did what in the studio, newest first. Score changes are in each goal's report. */
export default function Activity({ token, onUnauthorized }: { token: string; onUnauthorized: () => void }) {
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    api.activity(token).then(
      (r) => setItems(r.items),
      (err) => (err instanceof ApiError && err.code === 'unauthorized' ? onUnauthorized() : setError(messageFor(err))),
    );
  }, [token, onUnauthorized]);
  const q = query.trim().toLowerCase();
  const shown = items?.filter((i) => !q || `${i.actor} ${i.subject} ${ACTIONS[i.action] ?? ''}`.toLowerCase().includes(q));

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-5">
      <PageHeader title="گزارش فعالیت" description="۳۰۰ کار آخر در استودیو. ثبت امتیازها در گزارش هر صفحه است." onBack={() => navigate({ kind: 'studio' })} />
      <input type="search" className="studio-field w-full rounded-xl px-3 py-2 text-sm" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="جست‌وجوی نام یا صفحه" aria-label="جست‌وجو" />
      {error && <p className="text-sm text-st-danger">{error}</p>}
      {!items && !error && <Loader2 className="animate-spin text-st-muted mx-auto" />}
      {shown && (
        <ul className="glass rounded-2xl divide-y divide-st-line/10">
          {shown.length === 0 && <li className="p-6 text-center text-sm text-st-muted">چیزی پیدا نشد.</li>}
          {shown.map((i) => (
            <li key={i.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
              <span>
                <b>{i.actor}</b> {ACTIONS[i.action] ?? i.action}: <span dir="auto">{i.subject}</span>
              </span>
              <span className="text-xs text-st-muted">{new Date(i.at * 1000).toLocaleString('fa-IR', { dateStyle: 'medium', timeStyle: 'short' })}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
