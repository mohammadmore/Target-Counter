const STEP = 25;

/** Last of 25 / 50 / 75 that has been passed (0 = none). 100 % has its own celebration. */
export function milestoneOf(score: number, target: number) {
  const percent = target > 0 ? (score / target) * 100 : 0;
  return Math.max(0, Math.min(75, Math.floor(percent / STEP) * STEP));
}
