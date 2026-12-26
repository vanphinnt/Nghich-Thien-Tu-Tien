// ============================================================================
// SECTS / LIVING WORLD HYDRATION PORT (Narrow DI Boundary)
// Eliminates circular dependency between src/modules/economy/auction.ts
// and src/engine/livingWorld.ts.
// ============================================================================

import type { GameSaveData } from '../../types/game';

export type LivingWorldHydrator = (save: GameSaveData) => GameSaveData;

let registeredHydrator: LivingWorldHydrator | null = null;

export function registerLivingWorldHydrator(fn: LivingWorldHydrator | null): void {
  registeredHydrator = fn;
}

export function hydrateLivingWorld(save: GameSaveData): GameSaveData {
  if (!registeredHydrator) {
    throw new Error(
      'LivingWorldHydrator chưa được đăng ký. Hãy nạp src/engine/livingWorld.ts trước khi gọi nghiệp vụ đấu giá.'
    );
  }
  return registeredHydrator(save);
}
