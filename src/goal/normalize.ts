import { isLang, LANGS } from '../lib/format';
import { createDefaultConfig, createKiyanConfig, FONTS, PALETTES } from './presets';
import { isDay } from '../lib/calendar';
import { deriveCounterpart, isLight } from './quality';
import { VIZ_TYPES, type ColorMode, type GoalConfig, type Palette, type Team } from './types';

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const MAX_TEXT = 400;
export const MAX_TEAMS = 20;

type Plain = Record<string, unknown>;
const isPlain = (v: unknown): v is Plain => !!v && typeof v === 'object' && !Array.isArray(v);

/** Copies values from `raw` into a clone of `base` only where the type matches. */
function mergeShape<T>(base: T, raw: unknown): T {
  if (!isPlain(base) || !isPlain(raw)) return base;
  const out: Plain = { ...base };
  for (const key of Object.keys(base)) {
    const b = (base as Plain)[key];
    const r = raw[key];
    if (r === undefined) continue;
    if (isPlain(b)) out[key] = mergeShape(b, r);
    else if (Array.isArray(b)) out[key] = Array.isArray(r) ? r : b;
    else if (typeof b === typeof r) out[key] = typeof r === 'string' ? (r as string).slice(0, MAX_TEXT) : r;
  }
  return out as T;
}

/** Only allow images we host or https URLs (no javascript:, data:, css injection). */
export function safeAssetUrl(value: string): string {
  if (!value) return '';
  // Dev-only: uploads are kept as in-memory blobs when PHP isn't running.
  if (import.meta.env.DEV && /^blob:[^\s"'()<>\\]+$/.test(value)) return value;
  if (/^builtin:[a-z0-9-]+$/.test(value)) return value;
  if (/^uploads\/[A-Za-z0-9._-]+$/.test(value)) return value;
  if (/^https:\/\/[^\s"'()<>\\]+$/.test(value)) return value;
  return '';
}

/**
 * Turns whatever the server stored into a complete, safe GoalConfig.
 * `null` means the legacy single-page install → the original Kiyan design.
 */
export function normalizeConfig(raw: unknown): GoalConfig {
  const base = raw === null || raw === undefined ? createKiyanConfig() : createDefaultConfig();
  const cfg = mergeShape(base, migrateLegacyTheme(raw));

  // Designs saved before these existed keep looking the way they were published.
  const savedFeatures = isPlain(raw) && isPlain(raw.features) ? raw.features : {};
  if (savedFeatures.milestones === undefined) cfg.features.milestones = false;
  if (savedFeatures.share === undefined) cfg.features.share = false;

  cfg.version = 1;
  cfg.languages = Array.from(new Set(cfg.languages.filter(isLang)));
  if (cfg.languages.length === 0) cfg.languages = ['fa'];
  if (!cfg.languages.includes(cfg.defaultLang)) cfg.defaultLang = cfg.languages[0];
  for (const lang of LANGS) cfg.texts[lang] = mergeShape(base.texts[lang], cfg.texts[lang]);

  if (!VIZ_TYPES.includes(cfg.visualization.type)) cfg.visualization.type = 'gauge';
  cfg.visualization.milestones = Math.min(10, Math.max(2, Math.round(cfg.visualization.milestones) || 4));
  if (cfg.visualization.counterMode !== 'score') cfg.visualization.counterMode = 'remaining';

  if (!['dark', 'light', 'both'].includes(cfg.theme.mode)) cfg.theme.mode = base.theme.mode;
  for (const mode of ['dark', 'light'] as ColorMode[]) {
    for (const key of Object.keys(base.theme.palettes[mode]) as (keyof Palette)[]) {
      if (!HEX.test(cfg.theme.palettes[mode][key])) cfg.theme.palettes[mode][key] = base.theme.palettes[mode][key];
    }
  }
  if (!FONTS.some((f) => f.id === cfg.theme.font.id)) cfg.theme.font.id = 'vazirmatn';
  cfg.theme.font.customUrl = safeAssetUrl(cfg.theme.font.customUrl);
  if (!['sharp', 'soft', 'round'].includes(cfg.theme.radius)) cfg.theme.radius = 'round';

  if (!['glow', 'solid', 'gradient', 'image'].includes(cfg.background.type)) cfg.background.type = 'glow';
  cfg.background.image = safeAssetUrl(cfg.background.image);
  if (cfg.background.type === 'image' && !cfg.background.image) cfg.background.type = 'glow';
  cfg.background.overlay = Math.min(1, Math.max(0, Number(cfg.background.overlay) || 0));
  cfg.logo = safeAssetUrl(cfg.logo);
  cfg.logoDark = safeAssetUrl(cfg.logoDark);

  cfg.shareImage = safeAssetUrl(cfg.shareImage);
  if (!isDay(cfg.schedule.start)) cfg.schedule.start = '';
  if (!isDay(cfg.schedule.end)) cfg.schedule.end = '';
  cfg.teams = normalizeTeams(cfg.teams);

  return cfg;
}

function normalizeTeams(raw: unknown[]): Team[] {
  const teams: Team[] = [];
  for (const t of raw) {
    if (!isPlain(t) || typeof t.id !== 'string' || !/^[a-z0-9]{1,40}$/.test(t.id) || teams.some((x) => x.id === t.id)) continue;
    const target = Number(t.target);
    teams.push({
      id: t.id,
      name: typeof t.name === 'string' ? t.name.slice(0, 60) : '',
      target: Number.isSafeInteger(target) && target > 0 ? target : 0,
    });
  }
  return teams.slice(0, MAX_TEAMS);
}

/**
 * Configs saved before light/dark support had a single `theme.palette`.
 * Keep their exact look: the palette fills its own mode slot, the page stays
 * in that mode, and a matching counterpart is prepared for when an admin
 * switches the page to "both".
 */
function migrateLegacyTheme(raw: unknown): unknown {
  if (!isPlain(raw) || !isPlain(raw.theme)) return raw;
  const theme = raw.theme;
  if (isPlain(theme.palettes) || !isPlain(theme.palette)) return raw;
  const old = theme.palette as unknown as Palette;
  const bg = typeof old.bg === 'string' && HEX.test(old.bg) ? old.bg : '#000000';
  const mode: ColorMode = isLight(bg) ? 'light' : 'dark';
  const preset = PALETTES.find((p) => p.id === theme.paletteId && JSON.stringify(p[mode]) === JSON.stringify(old));
  const counterpart = preset ? preset[mode === 'dark' ? 'light' : 'dark'] : deriveCounterpart(mergeShape(PALETTES[0][mode], old), mode === 'dark' ? 'light' : 'dark');
  const palettes = mode === 'dark' ? { dark: old, light: counterpart } : { dark: counterpart, light: old };
  const { palette: _ignored, ...rest } = theme;
  void _ignored;
  return { ...raw, theme: { ...rest, mode, palettes } };
}
