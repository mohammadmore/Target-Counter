import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { ArrowRight, FileSpreadsheet, Loader2, Printer } from 'lucide-react';
import { api, ApiError, messageFor, type HistoryEntry, type ReportData } from '../lib/api';
import { addDays, daysBetween, formatDay, fromJalali, localDay, toJalali } from '../lib/calendar';
import { downloadFile, toCsv } from '../lib/csv';
import { formatNumber, formatPercent } from '../lib/format';
import { normalizeConfig } from '../goal/normalize';
import { hrefFor } from '../router';
import TrendChart from '../components/TrendChart';
import DayPicker from './DayPicker';
import { ModeToggle } from './mode';
import { buttonClass, Segmented } from './ui';

type Period = 'week' | 'month' | 'lastMonth' | 'all' | 'custom';

function periodRange(period: Exclude<Period, 'custom'>): [string, string] {
  const today = localDay();
  const { y, m } = toJalali(today);
  if (period === 'week') return [addDays(today, -((new Date().getDay() + 1) % 7)), today]; // weeks start on Saturday
  if (period === 'month') return [fromJalali({ y, m, d: 1 }), today];
  if (period === 'lastMonth') {
    const start = m === 1 ? { y: y - 1, m: 12, d: 1 } : { y, m: m - 1, d: 1 };
    return [fromJalali(start), addDays(fromJalali({ y, m, d: 1 }), -1)];
  }
  return ['', ''];
}

const n = (value: number) => formatNumber(value, 'fa');
const signed = (value: number) => `${value < 0 ? '−' : '+'}${n(Math.abs(value))}`;
const KINDS: Record<HistoryEntry['kind'], string> = { add: 'افزودن', set: 'تنظیم عدد کل', undo: 'برگرداندن' };

/** What happened to one goal in a period: summary, chart, teams and every entry; printable, with Excel export. */
export default function Report({ slug, token, onUnauthorized }: { slug: string; token: string; onUnauthorized: () => void }) {
  const [period, setPeriod] = useState<Period>('month');
  const [range, setRange] = useState<[string, string]>(() => periodRange('month'));
  const [data, setData] = useState<ReportData | null>(null);
  const [error, setError] = useState('');
  const [from, to] = range;

  useEffect(() => {
    let current = true;
    setData(null);
    setError('');
    api.report(token, slug, from || undefined, to || undefined).then(
      (r) => current && setData(r),
      (err) => {
        if (!current) return;
        if (err instanceof ApiError && err.code === 'unauthorized') onUnauthorized();
        else setError(messageFor(err));
      },
    );
    return () => {
      current = false;
    };
  }, [token, slug, from, to, onUnauthorized]);

  const config = useMemo(() => (data ? normalizeConfig(data.goal.config) : null), [data]);
  const teamName = (id: string | null) => (id ? config?.teams.find((t) => t.id === id)?.name ?? 'تیم حذف‌شده' : '');

  const summary = useMemo(() => {
    if (!data) return null;
    const { entries } = data;
    const change = entries.reduce((sum, e) => sum + e.newScore - e.oldScore, 0);
    const byDay = new Map<string, number>();
    const byTeam = new Map<string, number>();
    const byPerson = new Map<string, number>();
    for (const e of entries) {
      const delta = e.newScore - e.oldScore;
      const day = localDay(new Date(e.at * 1000));
      byDay.set(day, (byDay.get(day) ?? 0) + delta);
      if (e.team) byTeam.set(e.team, (byTeam.get(e.team) ?? 0) + delta);
      const person = e.actorName ?? (e.actor === 'platform' ? 'مدیر' : 'ویرایشگر');
      byPerson.set(person, (byPerson.get(person) ?? 0) + delta);
    }
    const first = from || (entries.length ? localDay(new Date(entries[entries.length - 1].at * 1000)) : localDay());
    const days = daysBetween(first, to || localDay()) + 1;
    const best = [...byDay].sort((a, b) => b[1] - a[1])[0];
    const sorted = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]);
    return { change, perDay: Math.round(change / days), best, teams: sorted(byTeam), people: sorted(byPerson) };
  }, [data, from, to]);

  const time = (at: number) => new Date(at * 1000).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' });

  const exportCsv = () => {
    if (!data) return;
    const rows = [...data.entries].reverse().map((e) => {
      const d = new Date(e.at * 1000);
      return [
        d.toLocaleDateString('fa-IR-u-nu-latn', { year: 'numeric', month: '2-digit', day: '2-digit' }),
        d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
        KINDS[e.kind],
        e.newScore - e.oldScore,
        e.newScore,
        teamName(e.team),
        e.actorName ?? (e.actor === 'platform' ? 'مدیر' : 'ویرایشگر'),
        e.note === 'studio' ? 'از استودیو' : e.note,
        e.reverted ? 'بله' : '',
      ];
    });
    const header = ['تاریخ', 'ساعت', 'نوع', 'تغییر', 'جمع', 'تیم', 'ثبت‌کننده', 'توضیح', 'برگردانده شده'];
    downloadFile(`${slug}-${from || 'all'}${to ? `_${to}` : ''}.csv`, toCsv([header, ...rows]), 'text/csv;charset=utf-8');
  };

  const card = 'glass rounded-2xl p-4';
  const trend = data?.trend.filter((d) => (!from || d.day >= from) && (!to || d.day <= to)) ?? [];

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button type="button" className={`${buttonClass.ghost} !px-2.5 print:hidden`} onClick={() => (window.history.length > 1 ? window.history.back() : (window.location.href = hrefFor({ kind: 'studio' })))} aria-label="بازگشت">
            <ArrowRight size={16} />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl font-extrabold text-aurora truncate">گزارش {config ? `«${config.name}»` : ''}</h1>
            <p className="text-xs text-st-muted">{from ? `${formatDay(from, 'fa')} تا ${formatDay(to || localDay(), 'fa')}` : 'از ابتدا تا امروز'}</p>
          </div>
        </div>
        <div className="flex gap-2 print:hidden">
          <button type="button" className={buttonClass.primary} onClick={exportCsv} disabled={!data?.entries.length}>
            <FileSpreadsheet size={16} />
            خروجی اکسل
          </button>
          <button type="button" className={buttonClass.ghost} onClick={() => window.print()} disabled={!data}>
            <Printer size={16} />
            <span className="max-sm:hidden">چاپ یا PDF</span>
          </button>
          <ModeToggle />
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Segmented
          value={period}
          options={[
            { value: 'week', label: 'این هفته' },
            { value: 'month', label: 'این ماه' },
            { value: 'lastMonth', label: 'ماه قبل' },
            { value: 'all', label: 'همه' },
            { value: 'custom', label: 'بازهٔ دلخواه' },
          ]}
          onChange={(p) => {
            setPeriod(p);
            if (p !== 'custom') setRange(periodRange(p));
          }}
        />
        {period === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-st-muted">
            از <DayPicker label="از تاریخ" value={from} onChange={(d) => setRange([d, to])} />
            تا <DayPicker label="تا تاریخ" value={to} onChange={(d) => setRange([from, d])} />
          </div>
        )}
      </div>

      {error && (
        <p className="text-sm text-st-danger" role="alert">
          {error}
        </p>
      )}
      {!data && !error && (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-st-muted" />
        </div>
      )}

      {data && summary && config && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              ['جمع تغییر در این بازه', signed(summary.change)],
              ['امتیاز فعلی', `${n(data.goal.score)} (${formatPercent((data.goal.score / data.goal.target) * 100, 'fa')}٪)`],
              ['میانگین روزانه', signed(summary.perDay)],
              ['بهترین روز', summary.best && summary.best[1] > 0 ? `${signed(summary.best[1])} در ${formatDay(summary.best[0], 'fa', { day: 'numeric', month: 'long' })}` : '—'],
            ].map(([label, value]) => (
              <div key={label} className={card}>
                <div className="text-xs text-st-muted">{label}</div>
                <div className="mt-1 font-bold break-words">{value}</div>
              </div>
            ))}
          </div>

          {trend.length > 1 && (
            <section
              className={card}
              style={{ '--chart-line': '#8b5cf6', '--chart-text': 'var(--color-st-muted)', '--chart-ink': 'var(--color-st-fg)', '--chart-grid': 'color-mix(in srgb, var(--color-st-muted) 25%, transparent)', '--chart-surface': 'var(--studio-solid)' } as CSSProperties}
            >
              <h2 className="text-sm font-bold mb-2">روند امتیاز</h2>
              <div className="max-w-2xl mx-auto">
                <TrendChart days={trend} target={data.goal.target} targetLabel="هدف" label="روند امتیاز" lang="fa" />
              </div>
            </section>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            {[
              { title: 'سهم تیم‌ها در این بازه', rows: summary.teams.map(([id, v]) => [teamName(id), v] as const) },
              { title: 'به تفکیک ثبت‌کننده', rows: summary.people },
            ]
              .filter((s) => s.rows.length > 0)
              .map((s) => (
                <section key={s.title} className={card}>
                  <h2 className="text-sm font-bold mb-2">{s.title}</h2>
                  <ul className="text-sm divide-y divide-st-line/10">
                    {s.rows.map(([label, v]) => (
                      <li key={label} className="flex justify-between gap-3 py-1.5">
                        <span className="truncate">{label}</span>
                        <span dir="ltr">{signed(v)}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
          </div>

          <section className={`${card} overflow-x-auto`}>
            <h2 className="text-sm font-bold mb-2">ثبت‌ها ({n(data.entries.length)})</h2>
            {data.truncated && <p className="text-xs text-st-warn mb-2">فقط {n(data.entries.length)} ثبت آخر آمده است. برای دیدن ثبت‌های قدیمی‌تر بازهٔ کوتاه‌تری انتخاب کنید.</p>}
            {data.entries.length === 0 ? (
              <p className="text-sm text-st-muted">در این بازه ثبتی انجام نشده است.</p>
            ) : (
              <table className="w-full text-sm text-start">
                <thead className="text-xs text-st-muted">
                  <tr>
                    {['زمان', 'تغییر', 'جمع', 'تیم', 'ثبت‌کننده', 'توضیح'].map((h) => (
                      <th key={h} className="text-start font-medium py-1.5 pe-3 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.entries.map((e) => (
                    <tr key={e.id} className={`border-t border-st-line/10 ${e.reverted ? 'opacity-50' : ''}`}>
                      <td className="py-1.5 pe-3 whitespace-nowrap text-st-muted">{time(e.at)}</td>
                      <td className={`pe-3 whitespace-nowrap ${e.reverted ? 'line-through' : ''}`}>
                        <span dir="ltr">{signed(e.newScore - e.oldScore)}</span>
                      </td>
                      <td className="pe-3 whitespace-nowrap">{n(e.newScore)}</td>
                      <td className="pe-3">{teamName(e.team)}</td>
                      <td className="pe-3">{e.actorName ?? (e.actor === 'platform' ? 'مدیر' : 'ویرایشگر')}</td>
                      <td className="min-w-[8rem]">{e.kind === 'undo' ? `برگرداندن ثبت ${e.note ?? ''}` : e.note === 'studio' ? 'از استودیو' : e.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </div>
  );
}
