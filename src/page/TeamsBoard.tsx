import type { Lang, Team } from '../goal/types';
import { formatNumber } from '../lib/format';
import { CHROME } from './chrome';

/** Score of each team, highest first; what was recorded without a team is shown too. */
export default function TeamsBoard({ teams, scores, total, lang }: { teams: Team[]; scores: { id: string; score: number }[]; total: number; lang: Lang }) {
  const t = CHROME[lang];
  const scoreOf = new Map(scores.map((s) => [s.id, s.score]));
  const rows = teams.map((team) => ({ ...team, score: scoreOf.get(team.id) ?? 0 })).sort((a, b) => b.score - a.score);
  const rest = total - rows.reduce((sum, r) => sum + r.score, 0);
  if (rest > 0) rows.push({ id: '', name: t.noTeam, target: 0, score: rest });
  // Without own targets all bars share one scale, so lengths can be compared.
  const scale = Math.max(1, ...rows.map((r) => r.score));

  return (
    <section className="goal-card !rounded-[min(var(--radius-goal),16px)] w-full max-w-[420px] px-4 py-3 text-start" aria-label={t.teams}>
      <h2 className="text-[0.85rem] font-bold text-text mb-2">{t.teams}</h2>
      <ul className="space-y-2.5">
        {rows.map((r) => (
          <li key={r.id}>
            <div className="flex justify-between gap-3 text-[0.8rem]">
              <span className="truncate text-text">{r.name}</span>
              <span className="shrink-0 text-text-muted" dir="ltr">
                <b className="text-text">{formatNumber(r.score, lang)}</b>
                {r.target > 0 && ` / ${formatNumber(r.target, lang)}`}
              </span>
            </div>
            <div className="mt-1 h-2 rounded-[4px] bg-track overflow-hidden">
              <div
                className="viz-anim h-full rounded-[4px] bg-primary transition-[width] duration-1000"
                style={{ width: `${Math.max(0, Math.min(1, r.score / (r.target || scale))) * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
