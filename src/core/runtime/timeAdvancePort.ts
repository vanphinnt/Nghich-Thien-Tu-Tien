// ============================================================================
// CORE RUNTIME TIME ADVANCE PORT
// Dependency-inversion boundary eliminating worldTime -> simulation cycle.
// simulation.ts registers its advanceTime handler at composition time.
// ============================================================================

import type { SimContext } from './simContext';

export interface TimeAdvanceOptions {
  suppressEvents?: boolean;
}

export interface TimeAdvanceResult {
  ctx: SimContext;
}

export type TimeAdvanceFn = (
  ctx: SimContext,
  days: number,
  options?: TimeAdvanceOptions
) => TimeAdvanceResult;

let registeredAdvanceFn: TimeAdvanceFn | null = null;

export function registerTimeAdvanceHandler(fn: TimeAdvanceFn | null): void {
  registeredAdvanceFn = fn;
}

export function getTimeAdvanceHandler(): TimeAdvanceFn {
  if (!registeredAdvanceFn) {
    throw new Error(
      'TimeAdvanceHandler chưa được đăng ký. Hãy nạp src/engine/simulation.ts hoặc gọi registerTimeAdvanceHandler() tại composition root.'
    );
  }
  return registeredAdvanceFn;
}

export function hasTimeAdvanceHandler(): boolean {
  return registeredAdvanceFn !== null;
}
