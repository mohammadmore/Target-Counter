import { normalizeConfig } from './normalize';
import type { GoalConfig } from './types';

/** The parts of a design that belong to the organisation rather than to one goal. */
const BRAND_KEYS = ['theme', 'background', 'logo', 'logoDark', 'logoPlacements'] as const;
export type Brand = Pick<GoalConfig, (typeof BRAND_KEYS)[number]>;

export const brandOf = (config: GoalConfig): Brand =>
  Object.fromEntries(BRAND_KEYS.map((k) => [k, structuredClone(config[k])])) as unknown as Brand;

/** The design with the client's saved look; anything invalid in it is ignored. */
export function applyBrand(config: GoalConfig, brand: unknown): GoalConfig {
  if (!brand || typeof brand !== 'object') return config;
  const picked = Object.fromEntries(BRAND_KEYS.flatMap((k) => (k in brand ? [[k, (brand as Record<string, unknown>)[k]]] : [])));
  return normalizeConfig({ ...config, ...picked });
}
