// ============================================================================
// CRAFTING MODULE – PURE PRIMITIVES (Leaf helper, zero engine/gov deps)
// Breaks domain cycle between cultivationSystem, equipmentFoundation, and deepCrafting.
// ============================================================================

import type { LogEntry } from '../../types/game';

let p4Counter = 1;

export function p4Uid(prefix = 'p4'): string {
  p4Counter += 1;
  return `${prefix}_${Date.now().toString(36)}_${p4Counter}_${Math.random().toString(36).slice(2, 6)}`;
}

export function p4Clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export function p4Log(
  logs: LogEntry[],
  day: number,
  category: LogEntry['category'],
  text: string
): LogEntry[] {
  return [{ id: p4Uid('log'), day, category, text }, ...logs].slice(0, 160);
}

export { getItemQty as p4GetItemQty } from '../inventory/pillQuality';
