import type { Lang } from '../lib/format';
import { CHROME } from '../page/chrome';
import { DEFAULT_TEXTS } from './presets';
import type { GoalConfig, VizType } from './types';

/**
 * Label shown with the visualization. The generic default ("Progress") would be
 * wrong under a counter that shows what is LEFT, so that case says so instead.
 * A label the admin wrote is always kept.
 */
export function vizLabelFor(config: GoalConfig, lang: Lang, type: VizType = config.visualization.type): string {
  const label = config.texts[lang].vizLabel;
  const showsRemaining = type === 'counter' && config.visualization.counterMode === 'remaining';
  return showsRemaining && label === DEFAULT_TEXTS[lang].vizLabel ? CHROME[lang].remaining : label;
}
