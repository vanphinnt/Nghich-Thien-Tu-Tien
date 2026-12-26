// ============================================================================
// THIÊN ĐẠO V1.5.1 – GOVERNANCE SESSION LIFECYCLE & REPLAY ISOLATION
// Separates cleanly:
//   - beginNewGameGovernanceSession(saveId): fresh session for New Game
//   - beginLoadedGameGovernanceSession(saveId): fresh replay scope for Load Game
//   - resetGovernanceRuntimeSession(): pure in-memory runtime cleanup
// NEVER touches localStorage/IndexedDB user saves.
// ============================================================================

import { resetRuntimeDecePipeline } from './dece/profiles/registerBuiltinProfiles';
import { getSharedGovernanceService } from './serviceProvider';
import { clearRejectedCandidates } from './supply/generationPipeline';
import { resetTransactionSequence } from './transactions/transactionAdapters';
import { resetRuntimeEconomicLedger } from './transactions/transactionLedger';

export type GovernanceSessionKind = 'initial' | 'new_game' | 'loaded_game' | 'reset';

export interface GovernanceSessionInfo {
  sessionId: string;
  sessionSeq: number;
  kind: GovernanceSessionKind;
  saveId: string | null;
  startedAtIso: string;
}

let sessionSeq = 0;
let activeSession: GovernanceSessionInfo = {
  sessionId: 'gov_sess_0_initial',
  sessionSeq: 0,
  kind: 'initial',
  saveId: null,
  startedAtIso: new Date(0).toISOString(),
};

function clearRuntimeGovernanceState(): void {
  const service = getSharedGovernanceService();
  service.auditLog.clear();
  service.provenance.clear();
  service.exceptions.clear();
  service.clearCache();
  resetRuntimeEconomicLedger();
  clearRejectedCandidates();
  resetTransactionSequence();
  resetRuntimeDecePipeline();
}

export function getActiveGovernanceSession(): GovernanceSessionInfo {
  return { ...activeSession };
}

export function resetGovernanceRuntimeSession(saveId: string | null = null): GovernanceSessionInfo {
  clearRuntimeGovernanceState();
  sessionSeq += 1;
  activeSession = {
    sessionId: `gov_sess_${sessionSeq}_reset`,
    sessionSeq,
    kind: 'reset',
    saveId,
    startedAtIso: new Date().toISOString(),
  };
  return getActiveGovernanceSession();
}

export function beginNewGameGovernanceSession(saveId: string): GovernanceSessionInfo {
  clearRuntimeGovernanceState();
  sessionSeq += 1;
  activeSession = {
    sessionId: `gov_sess_${sessionSeq}_new_${saveId}`,
    sessionSeq,
    kind: 'new_game',
    saveId,
    startedAtIso: new Date().toISOString(),
  };
  return getActiveGovernanceSession();
}

export function beginLoadedGameGovernanceSession(saveId: string): GovernanceSessionInfo {
  clearRuntimeGovernanceState();
  sessionSeq += 1;
  activeSession = {
    sessionId: `gov_sess_${sessionSeq}_load_${saveId}`,
    sessionSeq,
    kind: 'loaded_game',
    saveId,
    startedAtIso: new Date().toISOString(),
  };
  return getActiveGovernanceSession();
}
