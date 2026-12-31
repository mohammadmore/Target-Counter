import { useEffect, useState } from 'react';
import GoalPage from './GoalPage';
import { normalizeConfig } from '../goal/normalize';
import type { ColorMode, GoalConfig, Lang } from '../goal/types';
import { resolveMode } from '../goal/theme';
import { addDays, localDay } from '../lib/calendar';
import { setPlatformProfile } from '../lib/platform';
import type { PlatformProfile } from '../lib/api';

export interface PreviewMessage {
  type: 'goal-preview';
  config: GoalConfig;
  score: number;
  target: number;
  lang: Lang;
  mode: ColorMode;
  replay: number;
  platform: PlatformProfile;
}

/** Made-up shares and history that add up to the test score; the wizard says they are samples. */
function sampleTeams(config: GoalConfig, score: number) {
  const weights = config.teams.map((_, i) => 1 / (i + 1.5));
  const sum = weights.reduce((a, b) => a + b, 0);
  return config.teams.map((t, i) => ({ id: t.id, score: Math.floor((score * weights[i]) / sum) }));
}
const SAMPLE_CURVE = [0.05, 0.12, 0.16, 0.29, 0.34, 0.48, 0.55, 0.71, 0.86, 1];
const sampleTrend = (score: number) =>
  SAMPLE_CURVE.map((f, i) => ({ day: addDays(localDay(), i - SAMPLE_CURVE.length + 1), score: Math.round(score * f) }));

/**
 * Rendered inside the wizard's <iframe>. Receives the draft config from the
 * parent window (same origin only) and renders the real page with it.
 */
export default function PreviewHost() {
  const [state, setState] = useState<PreviewMessage | null>(null);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      const data = e.data as PreviewMessage;
      if (data?.type !== 'goal-preview') return;
      setPlatformProfile(data.platform);
      setState({ ...data, config: normalizeConfig(data.config) });
    };
    window.addEventListener('message', onMessage);
    window.parent.postMessage({ type: 'goal-preview-ready' }, window.location.origin);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  if (!state) return null;
  const mode = resolveMode(state.config, state.mode);
  return (
    <GoalPage
      key={state.replay}
      config={state.config}
      score={state.score}
      target={state.target}
      lang={state.lang}
      mode={mode}
      teamScores={sampleTeams(state.config, state.score)}
      trend={sampleTrend(state.score)}
      share={{ url: window.location.origin, tvUrl: '#', slug: 'preview' }}
    />
  );
}
