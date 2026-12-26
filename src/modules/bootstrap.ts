// ============================================================================
// MODULAR MONOLITH BOOTSTRAP – EXPLICIT MODULE REGISTRY COMPOSITION
// Side-effect-free on import: callers explicitly invoke createAppModuleRegistry().
// Registers all 12 domain modules and validates acyclic dependency DAG.
// ============================================================================

import { BOSS_MODULE_MANIFEST } from './boss';
import { COMBAT_MODULE_MANIFEST } from './combat';
import { CRAFTING_MODULE_MANIFEST } from './crafting';
import { CULTIVATION_MODULE_MANIFEST } from './cultivation';
import { ECONOMY_MODULE_MANIFEST } from './economy';
import { EQUIPMENT_MODULE_MANIFEST } from './equipment';
import { EXPLORATION_MODULE_MANIFEST } from './exploration';
import { INVENTORY_MODULE_MANIFEST } from './inventory';
import { ITEMS_MODULE_MANIFEST } from './items';
import { PETS_MODULE_MANIFEST } from './pets';
import { QUESTS_MODULE_MANIFEST } from './quests';
import { ModuleRegistry } from './registry';
import { SECTS_MODULE_MANIFEST } from './sects';

export function createAppModuleRegistry(): ModuleRegistry {
  const registry = new ModuleRegistry();
  registry
    .register(ITEMS_MODULE_MANIFEST)
    .register(CULTIVATION_MODULE_MANIFEST)
    .register(BOSS_MODULE_MANIFEST)
    .register(SECTS_MODULE_MANIFEST)
    .register(INVENTORY_MODULE_MANIFEST)
    .register(CRAFTING_MODULE_MANIFEST)
    .register(EQUIPMENT_MODULE_MANIFEST)
    .register(PETS_MODULE_MANIFEST)
    .register(ECONOMY_MODULE_MANIFEST)
    .register(EXPLORATION_MODULE_MANIFEST)
    .register(QUESTS_MODULE_MANIFEST)
    .register(COMBAT_MODULE_MANIFEST);

  const dagCheck = registry.validateDependencyGraph();
  if (!dagCheck.ok) {
    throw new Error(`Module dependency graph không hợp lệ: ${dagCheck.errors.join('; ')}`);
  }
  return registry;
}
