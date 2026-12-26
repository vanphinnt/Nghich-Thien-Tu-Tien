// ============================================================================
// APPLICATION SERVICE – CLEAN SESSION LIFECYCLE (Thiên Đạo V1.5.1)
// Strictly separates 4 distinct operations:
//   1. startCleanNewGameSession(): validates dataset + resets Governance session + builds fresh save
//   2. prepareLoadedGameSession(): isolates Governance replay scope for a loaded save
//   3. resetRuntimeSessionOnly(): clears in-memory Governance runtime state only
//   4. deleteUserSaveSlot(): deletes an explicitly requested save slot (never called on New Game)
// NEVER overwrites or deletes existing saves automatically.
// ============================================================================

import {
  validateCanonicalDataset,
  type DatasetValidationReport,
} from '../../core/data/datasetValidator';
import { AUTO_SAVE_ID, CURRENT_SCHEMA_VERSION } from '../../core/save/schema';
import {
  beginLoadedGameGovernanceSession,
  beginNewGameGovernanceSession,
  getActiveGovernanceSession,
  resetGovernanceRuntimeSession,
  type GovernanceSessionInfo,
} from '../../engine/governance/sessionLifecycle';
import { createInitialGame, type CreateCharacterInput } from '../../engine/simulation';
import { deleteGame } from '../../engine/storage';
import type { GameSaveData } from '../../types/game';

export class NewGameValidationError extends Error {
  public readonly report: DatasetValidationReport;

  constructor(report: DatasetValidationReport) {
    super(
      `Không thể khởi tạo New Game do dataset/runtime không hợp lệ (${report.counts.invalidCount} lỗi INVALID).`
    );
    this.name = 'NewGameValidationError';
    this.report = report;
  }
}

export interface CleanNewGameSessionResult {
  save: GameSaveData;
  validationReport: DatasetValidationReport;
  governanceSession: GovernanceSessionInfo;
}

export function runNewGameReadinessCheck(): DatasetValidationReport {
  return validateCanonicalDataset();
}

export function startCleanNewGameSession(
  input: CreateCharacterInput,
  opts?: { saveId?: string; label?: string }
): CleanNewGameSessionResult {
  const report = validateCanonicalDataset();
  if (!report.canStartNewGame) {
    throw new NewGameValidationError(report);
  }

  const saveId = opts?.saveId?.trim() || AUTO_SAVE_ID;
  const governanceSession = beginNewGameGovernanceSession(saveId);
  const ctx = createInitialGame(input);
  const nowIso = new Date().toISOString();
  const label = opts?.label?.trim() || `${ctx.player.name} — Khởi Nguyên`;

  const save: GameSaveData = {
    version: CURRENT_SCHEMA_VERSION,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    saveId,
    label,
    savedAt: nowIso,
    ...ctx,
  };

  return {
    save,
    validationReport: report,
    governanceSession,
  };
}

export function prepareLoadedGameSession(save: GameSaveData): {
  save: GameSaveData;
  governanceSession: GovernanceSessionInfo;
} {
  const governanceSession = beginLoadedGameGovernanceSession(save.saveId);
  return { save, governanceSession };
}

export function resetRuntimeSessionOnly(saveId: string | null = null): GovernanceSessionInfo {
  return resetGovernanceRuntimeSession(saveId);
}

export { deleteGame as deleteUserSaveSlot, getActiveGovernanceSession };
