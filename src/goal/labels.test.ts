import { describe, expect, it } from 'vitest';
import { LANGS } from '../lib/format';
import { vizLabelFor } from './labels';
import { createDefaultConfig, DEFAULT_TEXTS } from './presets';

describe('vizLabelFor', () => {
  it('never calls the remaining amount "progress"', () => {
    const cfg = createDefaultConfig();
    cfg.visualization.type = 'counter';
    for (const lang of LANGS) expect(vizLabelFor(cfg, lang)).not.toBe(DEFAULT_TEXTS[lang].vizLabel);
    expect(vizLabelFor(cfg, 'fa')).toBe('مانده تا هدف');
  });

  it('keeps the default elsewhere and custom labels everywhere', () => {
    const cfg = createDefaultConfig();
    expect(vizLabelFor(cfg, 'fa')).toBe('پیشرفت');
    cfg.visualization.type = 'counter';
    cfg.visualization.counterMode = 'score';
    expect(vizLabelFor(cfg, 'fa')).toBe('پیشرفت');
    cfg.visualization.counterMode = 'remaining';
    cfg.texts.fa.vizLabel = 'فروش باقی‌مانده';
    expect(vizLabelFor(cfg, 'fa')).toBe('فروش باقی‌مانده');
  });
});
