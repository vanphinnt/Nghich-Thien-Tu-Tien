// ============================================================================
// CORE DATA REGISTRY & DATASET VALIDATION GATE (Thiên Đạo V1.5.1)
// Reads live canonical definitions without duplicating gameplay data.
// Validates IDs, duplicates, cross-entity references, realm/location ceilings,
// equipment sets, recipes, quests, bosses, inns, NPCs, sects, realms & ruins.
// ============================================================================

import {
  ALL_ITEMS,
  ALL_TECHNIQUES,
  BEASTS,
  ENEMIES,
  INITIAL_NPCS,
  LOCATIONS,
  NON_SECT_FACTIONS,
  ORIGINS,
  PERSONALITIES,
  PHYSIQUES,
  QUESTS,
  RANDOM_EVENTS,
  REALMS,
  RECIPES,
  SECTS,
  SPIRIT_ROOTS,
  TALENTS,
} from '../../data/gameData';
import { EQUIPMENT_SETS } from '../../data/equipmentSetsData';
import {
  ANCIENT_RUINS,
  CAVE_BUILDINGS,
  CAVE_TEMPLATES,
  FORMATION_DEFS,
  FURNACES,
  HERB_SEEDS,
  SECRET_REALMS,
} from '../../data/phase4Data';
import { INN_DEFS, ROAMING_BOSS_DEFS, ROAMING_BOSS_ENEMIES } from '../../data/roamingBossesAndInnsData';
import { SPECIAL_ORGANIZATIONS } from '../../data/specialOrganizationsData';
import { SYNTHESIS_RECIPES } from '../../data/synthesisRecipesData';
import { getSharedGovernanceService } from '../../engine/governance/serviceProvider';
import { createAppModuleRegistry } from '../../modules/bootstrap';

export type DatasetIssueSeverity = 'INVALID' | 'SUSPICIOUS' | 'UNVERIFIED';

export interface DatasetIssue {
  severity: DatasetIssueSeverity;
  category: string;
  entityId: string;
  sourceFile: string;
  field?: string;
  message: string;
}

export interface DatasetInventoryEntry {
  group: string;
  sourceFile: string;
  ownerModule: string;
  count: number;
}

export interface DatasetValidationReport {
  ok: boolean;
  canStartNewGame: boolean;
  generatedAtIso: string;
  inventory: DatasetInventoryEntry[];
  counts: {
    invalidCount: number;
    suspiciousCount: number;
    unverifiedCount: number;
    totalIssues: number;
  };
  runtimeReadiness: {
    modulesRegistered: number;
    moduleGraphValid: boolean;
    governanceRulesTotal: number;
    governanceRegistryValid: boolean;
  };
  issues: DatasetIssue[];
}

function checkDuplicateIds(
  records: ReadonlyArray<{ id?: string }>,
  category: string,
  sourceFile: string,
  issues: DatasetIssue[]
): Set<string> {
  const seen = new Set<string>();
  const duped = new Set<string>();
  for (const r of records) {
    const id = typeof r?.id === 'string' ? r.id.trim() : '';
    if (!id) {
      issues.push({
        severity: 'INVALID',
        category,
        entityId: '<missing>',
        sourceFile,
        field: 'id',
        message: `Missing or empty id in ${category}.`,
      });
      continue;
    }
    if (seen.has(id)) {
      if (!duped.has(id)) {
        duped.add(id);
        issues.push({
          severity: 'INVALID',
          category,
          entityId: id,
          sourceFile,
          field: 'id',
          message: `Duplicate id "${id}" in ${category}.`,
        });
      }
    } else {
      seen.add(id);
    }
  }
  return seen;
}

export function getCanonicalDatasetInventory(): DatasetInventoryEntry[] {
  return [
    { group: 'realms', sourceFile: 'src/data/gameData.ts', ownerModule: 'cultivation', count: REALMS.length },
    { group: 'origins', sourceFile: 'src/data/gameData.ts', ownerModule: 'cultivation', count: ORIGINS.length },
    { group: 'spiritRoots', sourceFile: 'src/data/gameData.ts', ownerModule: 'cultivation', count: SPIRIT_ROOTS.length },
    { group: 'talents', sourceFile: 'src/data/gameData.ts', ownerModule: 'cultivation', count: TALENTS.length },
    { group: 'physiques', sourceFile: 'src/data/gameData.ts', ownerModule: 'cultivation', count: PHYSIQUES.length },
    { group: 'personalities', sourceFile: 'src/data/gameData.ts', ownerModule: 'cultivation', count: PERSONALITIES.length },
    { group: 'locations', sourceFile: 'src/data/gameData.ts + src/data/worldMapData.ts', ownerModule: 'exploration', count: LOCATIONS.length },
    { group: 'items', sourceFile: 'src/data/gameData.ts (ALL_ITEMS)', ownerModule: 'items', count: ALL_ITEMS.length },
    { group: 'techniques', sourceFile: 'src/data/gameData.ts (ALL_TECHNIQUES)', ownerModule: 'cultivation', count: ALL_TECHNIQUES.length },
    { group: 'equipmentSets', sourceFile: 'src/data/equipmentSetsData.ts', ownerModule: 'equipment', count: EQUIPMENT_SETS.length },
    { group: 'recipes', sourceFile: 'src/data/gameData.ts (RECIPES)', ownerModule: 'crafting', count: RECIPES.length },
    { group: 'synthesisRecipes', sourceFile: 'src/data/synthesisRecipesData.ts', ownerModule: 'crafting', count: SYNTHESIS_RECIPES.length },
    { group: 'formations', sourceFile: 'src/data/phase4Data.ts', ownerModule: 'crafting', count: FORMATION_DEFS.length },
    { group: 'furnaces', sourceFile: 'src/data/phase4Data.ts', ownerModule: 'crafting', count: FURNACES.length },
    { group: 'herbSeeds', sourceFile: 'src/data/phase4Data.ts', ownerModule: 'exploration', count: HERB_SEEDS.length },
    { group: 'caves', sourceFile: 'src/data/phase4Data.ts', ownerModule: 'exploration', count: CAVE_TEMPLATES.length + CAVE_BUILDINGS.length },
    { group: 'beasts', sourceFile: 'src/data/gameData.ts', ownerModule: 'pets', count: BEASTS.length },
    { group: 'enemies', sourceFile: 'src/data/gameData.ts', ownerModule: 'combat', count: ENEMIES.length },
    { group: 'roamingBosses', sourceFile: 'src/data/roamingBossesAndInnsData.ts', ownerModule: 'boss', count: ROAMING_BOSS_DEFS.length },
    { group: 'sects', sourceFile: 'src/data/gameData.ts', ownerModule: 'sects', count: SECTS.length },
    { group: 'nonSectFactions', sourceFile: 'src/data/gameData.ts', ownerModule: 'sects', count: NON_SECT_FACTIONS.length },
    { group: 'specialOrgs', sourceFile: 'src/data/specialOrganizationsData.ts', ownerModule: 'sects', count: SPECIAL_ORGANIZATIONS.length },
    { group: 'inns', sourceFile: 'src/data/roamingBossesAndInnsData.ts', ownerModule: 'economy', count: INN_DEFS.length },
    { group: 'npcs', sourceFile: 'src/data/gameData.ts (INITIAL_NPCS)', ownerModule: 'sects', count: INITIAL_NPCS.length },
    { group: 'quests', sourceFile: 'src/data/gameData.ts (QUESTS)', ownerModule: 'quests', count: QUESTS.length },
    { group: 'events', sourceFile: 'src/data/gameData.ts (RANDOM_EVENTS)', ownerModule: 'exploration', count: RANDOM_EVENTS.length },
    { group: 'secretRealms', sourceFile: 'src/data/phase4Data.ts (canonical incl. 5D)', ownerModule: 'exploration', count: SECRET_REALMS.length },
    { group: 'ancientRuins', sourceFile: 'src/data/phase4Data.ts (canonical incl. 5D)', ownerModule: 'exploration', count: ANCIENT_RUINS.length },
  ];
}

export function validateCanonicalDataset(): DatasetValidationReport {
  const issues: DatasetIssue[] = [];
  const maxRealmIdx = REALMS.length - 1;

  // 1. Duplicate ID checks
  const itemIds = checkDuplicateIds(ALL_ITEMS, 'items', 'src/data/gameData.ts', issues);
  const techIds = checkDuplicateIds(ALL_TECHNIQUES, 'techniques', 'src/data/gameData.ts', issues);
  const locIds = checkDuplicateIds(LOCATIONS, 'locations', 'src/data/gameData.ts', issues);
  const enemyIds = checkDuplicateIds(ENEMIES, 'enemies', 'src/data/gameData.ts', issues);
  const rbEnemyIds = checkDuplicateIds(ROAMING_BOSS_ENEMIES, 'roamingBossEnemies', 'src/data/roamingBossesAndInnsData.ts', issues);
  const allEnemyIds = new Set<string>([...enemyIds, ...rbEnemyIds]);
  checkDuplicateIds(ROAMING_BOSS_DEFS, 'roamingBosses', 'src/data/roamingBossesAndInnsData.ts', issues);
  const setIds = checkDuplicateIds(EQUIPMENT_SETS, 'equipmentSets', 'src/data/equipmentSetsData.ts', issues);
  const sectIds = checkDuplicateIds(SECTS, 'sects', 'src/data/gameData.ts', issues);
  const factionIds = checkDuplicateIds(NON_SECT_FACTIONS, 'nonSectFactions', 'src/data/gameData.ts', issues);
  const orgIds = checkDuplicateIds(SPECIAL_ORGANIZATIONS, 'specialOrgs', 'src/data/specialOrganizationsData.ts', issues);
  const allFactionIds = new Set<string>([...sectIds, ...factionIds, ...orgIds]);
  checkDuplicateIds(INN_DEFS, 'inns', 'src/data/roamingBossesAndInnsData.ts', issues);
  checkDuplicateIds(INITIAL_NPCS, 'npcs', 'src/data/gameData.ts', issues);
  checkDuplicateIds(QUESTS, 'quests', 'src/data/gameData.ts', issues);
  checkDuplicateIds(RANDOM_EVENTS, 'events', 'src/data/gameData.ts', issues);
  checkDuplicateIds(RECIPES, 'recipes', 'src/data/gameData.ts', issues);
  checkDuplicateIds(SYNTHESIS_RECIPES, 'synthesisRecipes', 'src/data/synthesisRecipesData.ts', issues);
  const beastIds = checkDuplicateIds(BEASTS, 'beasts', 'src/data/gameData.ts', issues);

  // phase4Data.SECRET_REALMS and phase4Data.ANCIENT_RUINS are the canonical merged arrays (already include 5D worldContentData).
  checkDuplicateIds(SECRET_REALMS, 'secretRealms', 'src/data/phase4Data.ts', issues);
  checkDuplicateIds(ANCIENT_RUINS, 'ancientRuins', 'src/data/phase4Data.ts', issues);

  // 2. Locations & graph edges
  for (const loc of LOCATIONS) {
    if (Array.isArray(loc.connectedLocationIds)) {
      for (const target of loc.connectedLocationIds) {
        if (!locIds.has(target)) {
          issues.push({
            severity: 'INVALID',
            category: 'locations',
            entityId: loc.id,
            sourceFile: 'src/data/gameData.ts',
            field: 'connectedLocationIds',
            message: `Location "${loc.id}" connects to non-existent location "${target}".`,
          });
        }
      }
    }
    if (Array.isArray(loc.enemyIds)) {
      for (const eid of loc.enemyIds) {
        if (!allEnemyIds.has(eid)) {
          issues.push({
            severity: 'INVALID',
            category: 'locations',
            entityId: loc.id,
            sourceFile: 'src/data/gameData.ts',
            field: 'enemyIds',
            message: `Location "${loc.id}" references non-existent enemy "${eid}".`,
          });
        }
      }
    }
    if (Array.isArray(loc.gatherPool)) {
      for (const gp of loc.gatherPool) {
        if (!itemIds.has(gp.itemId)) {
          issues.push({
            severity: 'INVALID',
            category: 'locations',
            entityId: loc.id,
            sourceFile: 'src/data/gameData.ts',
            field: 'gatherPool',
            message: `Location "${loc.id}" gatherPool references non-existent item "${gp.itemId}".`,
          });
        }
      }
    }
    if (loc.controllingFactionId && !allFactionIds.has(loc.controllingFactionId)) {
      issues.push({
        severity: 'SUSPICIOUS',
        category: 'locations',
        entityId: loc.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'controllingFactionId',
        message: `Location "${loc.id}" controllingFactionId "${loc.controllingFactionId}" not found in SECTS/NON_SECT_FACTIONS/SPECIAL_ORGS.`,
      });
    }
    if (loc.recommendedRealm !== undefined && (loc.recommendedRealm < 0 || loc.recommendedRealm > maxRealmIdx)) {
      issues.push({
        severity: 'INVALID',
        category: 'locations',
        entityId: loc.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'recommendedRealm',
        message: `Location "${loc.id}" recommendedRealm=${loc.recommendedRealm} out of range [0, ${maxRealmIdx}].`,
      });
    }
    if (
      loc.recommendedMinRealm !== undefined &&
      loc.recommendedMaxRealm !== undefined &&
      loc.recommendedMinRealm > loc.recommendedMaxRealm
    ) {
      issues.push({
        severity: 'INVALID',
        category: 'locations',
        entityId: loc.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'recommendedMinRealm',
        message: `Location "${loc.id}" recommendedMinRealm (${loc.recommendedMinRealm}) > recommendedMaxRealm (${loc.recommendedMaxRealm}).`,
      });
    }
  }

  // 3. Items sanity
  for (const item of ALL_ITEMS) {
    if (!item.name || !item.name.trim()) {
      issues.push({
        severity: 'INVALID',
        category: 'items',
        entityId: item.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'name',
        message: `Item "${item.id}" has empty name.`,
      });
    }
    if (typeof item.price !== 'number' || !Number.isFinite(item.price) || item.price < 0) {
      issues.push({
        severity: 'INVALID',
        category: 'items',
        entityId: item.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'price',
        message: `Item "${item.id}" has invalid price=${String(item.price)}.`,
      });
    }
    if (item.consumable?.teachTechniqueId && !techIds.has(item.consumable.teachTechniqueId)) {
      issues.push({
        severity: 'INVALID',
        category: 'items',
        entityId: item.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'consumable.teachTechniqueId',
        message: `Manual item "${item.id}" references missing technique "${item.consumable.teachTechniqueId}".`,
      });
    }
    if (item.consumable?.tameBeastId && !beastIds.has(item.consumable.tameBeastId)) {
      issues.push({
        severity: 'INVALID',
        category: 'items',
        entityId: item.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'consumable.tameBeastId',
        message: `Beast item "${item.id}" references missing beast "${item.consumable.tameBeastId}".`,
      });
    }
    if (item.setId && !setIds.has(item.setId)) {
      issues.push({
        severity: 'INVALID',
        category: 'items',
        entityId: item.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'setId',
        message: `Item "${item.id}" references missing equipment set "${item.setId}".`,
      });
    }
    if (item.minRealm !== undefined && (item.minRealm < 0 || item.minRealm > maxRealmIdx)) {
      issues.push({
        severity: 'INVALID',
        category: 'items',
        entityId: item.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'minRealm',
        message: `Item "${item.id}" minRealm=${item.minRealm} out of range [0, ${maxRealmIdx}].`,
      });
    }
  }

  // 4. Equipment sets integrity
  for (const eqSet of EQUIPMENT_SETS) {
    if (!Array.isArray(eqSet.pieceIds) || eqSet.pieceIds.length === 0) {
      issues.push({
        severity: 'INVALID',
        category: 'equipmentSets',
        entityId: eqSet.id,
        sourceFile: 'src/data/equipmentSetsData.ts',
        field: 'pieceIds',
        message: `Equipment set "${eqSet.id}" has no pieceIds.`,
      });
      continue;
    }
    for (const pid of eqSet.pieceIds) {
      if (!itemIds.has(pid)) {
        issues.push({
          severity: 'INVALID',
          category: 'equipmentSets',
          entityId: eqSet.id,
          sourceFile: 'src/data/equipmentSetsData.ts',
          field: 'pieceIds',
          message: `Equipment set "${eqSet.id}" references missing item "${pid}".`,
        });
      }
    }
  }

  // 5. Crafting & Synthesis recipes
  for (const rec of RECIPES) {
    if (!itemIds.has(rec.outputItemId)) {
      issues.push({
        severity: 'INVALID',
        category: 'recipes',
        entityId: rec.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'outputItemId',
        message: `Recipe "${rec.id}" outputItemId "${rec.outputItemId}" missing.`,
      });
    }
    for (const ing of rec.ingredients) {
      if (!itemIds.has(ing.itemId)) {
        issues.push({
          severity: 'INVALID',
          category: 'recipes',
          entityId: rec.id,
          sourceFile: 'src/data/gameData.ts',
          field: 'ingredients',
          message: `Recipe "${rec.id}" ingredient "${ing.itemId}" missing.`,
        });
      }
    }
  }
  for (const syn of SYNTHESIS_RECIPES) {
    if (!itemIds.has(syn.outputItemId)) {
      issues.push({
        severity: 'INVALID',
        category: 'synthesisRecipes',
        entityId: syn.id,
        sourceFile: 'src/data/synthesisRecipesData.ts',
        field: 'outputItemId',
        message: `Synthesis recipe "${syn.id}" outputItemId "${syn.outputItemId}" missing.`,
      });
    }
    for (const inp of syn.inputs) {
      if (!itemIds.has(inp.itemId)) {
        issues.push({
          severity: 'INVALID',
          category: 'synthesisRecipes',
          entityId: syn.id,
          sourceFile: 'src/data/synthesisRecipesData.ts',
          field: 'inputs',
          message: `Synthesis recipe "${syn.id}" input "${inp.itemId}" missing.`,
        });
      }
    }
  }

  // 6. Quests rewards
  for (const q of QUESTS) {
    if (Array.isArray(q.rewards?.items)) {
      for (const ri of q.rewards.items) {
        if (!itemIds.has(ri.itemId)) {
          issues.push({
            severity: 'INVALID',
            category: 'quests',
            entityId: q.id,
            sourceFile: 'src/data/gameData.ts',
            field: 'rewards.items',
            message: `Quest "${q.id}" reward item "${ri.itemId}" does not exist.`,
          });
        }
      }
    }
    if (q.minRealm !== undefined && (q.minRealm < 0 || q.minRealm > maxRealmIdx)) {
      issues.push({
        severity: 'INVALID',
        category: 'quests',
        entityId: q.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'minRealm',
        message: `Quest "${q.id}" minRealm=${q.minRealm} out of range [0, ${maxRealmIdx}].`,
      });
    }
  }

  // 7. Roaming Bosses
  for (const rb of ROAMING_BOSS_DEFS) {
    if (!allEnemyIds.has(rb.enemyId)) {
      issues.push({
        severity: 'INVALID',
        category: 'roamingBosses',
        entityId: rb.id,
        sourceFile: 'src/data/roamingBossesAndInnsData.ts',
        field: 'enemyId',
        message: `Roaming boss "${rb.id}" references missing enemy "${rb.enemyId}".`,
      });
    }
    for (const lid of rb.validLocationIds) {
      if (!locIds.has(lid)) {
        issues.push({
          severity: 'INVALID',
          category: 'roamingBosses',
          entityId: rb.id,
          sourceFile: 'src/data/roamingBossesAndInnsData.ts',
          field: 'validLocationIds',
          message: `Roaming boss "${rb.id}" validLocationId "${lid}" does not exist.`,
        });
      }
    }
    if (rb.guaranteedBreakthroughMatId && !itemIds.has(rb.guaranteedBreakthroughMatId)) {
      issues.push({
        severity: 'INVALID',
        category: 'roamingBosses',
        entityId: rb.id,
        sourceFile: 'src/data/roamingBossesAndInnsData.ts',
        field: 'guaranteedBreakthroughMatId',
        message: `Roaming boss "${rb.id}" guaranteed mat "${rb.guaranteedBreakthroughMatId}" does not exist.`,
      });
    }
    for (const mid of rb.bonusBreakthroughMatIds ?? []) {
      if (!itemIds.has(mid)) {
        issues.push({
          severity: 'INVALID',
          category: 'roamingBosses',
          entityId: rb.id,
          sourceFile: 'src/data/roamingBossesAndInnsData.ts',
          field: 'bonusBreakthroughMatIds',
          message: `Roaming boss "${rb.id}" bonus mat "${mid}" does not exist.`,
        });
      }
    }
    if (rb.exclusiveFoundationTreasureId && !itemIds.has(rb.exclusiveFoundationTreasureId)) {
      issues.push({
        severity: 'INVALID',
        category: 'roamingBosses',
        entityId: rb.id,
        sourceFile: 'src/data/roamingBossesAndInnsData.ts',
        field: 'exclusiveFoundationTreasureId',
        message: `Roaming boss "${rb.id}" exclusive treasure "${rb.exclusiveFoundationTreasureId}" does not exist.`,
      });
    }
    if (rb.upperSetId && !setIds.has(rb.upperSetId)) {
      issues.push({
        severity: 'INVALID',
        category: 'roamingBosses',
        entityId: rb.id,
        sourceFile: 'src/data/roamingBossesAndInnsData.ts',
        field: 'upperSetId',
        message: `Roaming boss "${rb.id}" upperSetId "${rb.upperSetId}" does not exist.`,
      });
    }
  }

  // 8. Sects, Special Orgs, NPCs, Inns
  for (const s of SECTS) {
    if (s.locationId && !locIds.has(s.locationId)) {
      issues.push({
        severity: 'INVALID',
        category: 'sects',
        entityId: s.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'locationId',
        message: `Sect "${s.id}" locationId "${s.locationId}" does not exist.`,
      });
    }
    if (Array.isArray(s.shopItems)) {
      for (const si of s.shopItems) {
        if (!itemIds.has(si.itemId)) {
          issues.push({
            severity: 'INVALID',
            category: 'sects',
            entityId: s.id,
            sourceFile: 'src/data/gameData.ts',
            field: 'shopItems',
            message: `Sect "${s.id}" shopItem "${si.itemId}" does not exist.`,
          });
        }
      }
    }
    if (s.sectSetId && !setIds.has(s.sectSetId)) {
      issues.push({
        severity: 'SUSPICIOUS',
        category: 'sects',
        entityId: s.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'sectSetId',
        message: `Sect "${s.id}" sectSetId "${s.sectSetId}" not found in EQUIPMENT_SETS.`,
      });
    }
    if (s.characteristicTechId && !techIds.has(s.characteristicTechId)) {
      issues.push({
        severity: 'SUSPICIOUS',
        category: 'sects',
        entityId: s.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'characteristicTechId',
        message: `Sect "${s.id}" characteristicTechId "${s.characteristicTechId}" not found in ALL_TECHNIQUES.`,
      });
    }
  }
  for (const org of SPECIAL_ORGANIZATIONS) {
    if (org.headquartersLocationId && !locIds.has(org.headquartersLocationId)) {
      issues.push({
        severity: 'INVALID',
        category: 'specialOrgs',
        entityId: org.id,
        sourceFile: 'src/data/specialOrganizationsData.ts',
        field: 'headquartersLocationId',
        message: `Special org "${org.id}" headquarters "${org.headquartersLocationId}" missing.`,
      });
    }
  }
  for (const inn of INN_DEFS) {
    if (!locIds.has(inn.locationId)) {
      issues.push({
        severity: 'INVALID',
        category: 'inns',
        entityId: inn.id,
        sourceFile: 'src/data/roamingBossesAndInnsData.ts',
        field: 'locationId',
        message: `Inn "${inn.id}" locationId "${inn.locationId}" missing.`,
      });
    }
    for (const iid of inn.shopItemIds ?? []) {
      if (!itemIds.has(iid)) {
        issues.push({
          severity: 'INVALID',
          category: 'inns',
          entityId: inn.id,
          sourceFile: 'src/data/roamingBossesAndInnsData.ts',
          field: 'shopItemIds',
          message: `Inn "${inn.id}" shopItem "${iid}" missing.`,
        });
      }
    }
  }
  for (const npc of INITIAL_NPCS) {
    if (!locIds.has(npc.locationId)) {
      issues.push({
        severity: 'INVALID',
        category: 'npcs',
        entityId: npc.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'locationId',
        message: `NPC "${npc.id}" locationId "${npc.locationId}" missing.`,
      });
    }
    if (npc.techniqueId && !techIds.has(npc.techniqueId)) {
      issues.push({
        severity: 'SUSPICIOUS',
        category: 'npcs',
        entityId: npc.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'techniqueId',
        message: `NPC "${npc.id}" techniqueId "${npc.techniqueId}" missing.`,
      });
    }
    for (const fsItem of npc.forSale ?? []) {
      if (!itemIds.has(fsItem.itemId)) {
        issues.push({
          severity: 'INVALID',
          category: 'npcs',
          entityId: npc.id,
          sourceFile: 'src/data/gameData.ts',
          field: 'forSale',
          message: `NPC "${npc.id}" forSale item "${fsItem.itemId}" missing.`,
        });
      }
    }
  }

  // 9. Secret Realms & Ancient Ruins
  for (const sr of SECRET_REALMS) {
    if (sr.locationId && !locIds.has(sr.locationId)) {
      issues.push({
        severity: 'INVALID',
        category: 'secretRealms',
        entityId: sr.id,
        sourceFile: 'src/data/phase4Data.ts',
        field: 'locationId',
        message: `Secret realm "${sr.id}" locationId "${sr.locationId}" missing.`,
      });
    }
    if (sr.bossEnemyId && !allEnemyIds.has(sr.bossEnemyId)) {
      issues.push({
        severity: 'INVALID',
        category: 'secretRealms',
        entityId: sr.id,
        sourceFile: 'src/data/phase4Data.ts',
        field: 'bossEnemyId',
        message: `Secret realm "${sr.id}" bossEnemyId "${sr.bossEnemyId}" missing.`,
      });
    }
    for (const eid of sr.enemyPool ?? []) {
      if (!allEnemyIds.has(eid)) {
        issues.push({
          severity: 'INVALID',
          category: 'secretRealms',
          entityId: sr.id,
          sourceFile: 'src/data/phase4Data.ts',
          field: 'enemyPool',
          message: `Secret realm "${sr.id}" enemyPool "${eid}" missing.`,
        });
      }
    }
    for (const rw of sr.rareRewards ?? []) {
      if (!itemIds.has(rw.itemId)) {
        issues.push({
          severity: 'INVALID',
          category: 'secretRealms',
          entityId: sr.id,
          sourceFile: 'src/data/phase4Data.ts',
          field: 'rareRewards',
          message: `Secret realm "${sr.id}" rareReward "${rw.itemId}" missing.`,
        });
      }
    }
    if (sr.minRealm < 0 || sr.minRealm > maxRealmIdx) {
      issues.push({
        severity: 'INVALID',
        category: 'secretRealms',
        entityId: sr.id,
        sourceFile: 'src/data/phase4Data.ts',
        field: 'minRealm',
        message: `Secret realm "${sr.id}" minRealm=${sr.minRealm} out of range [0, ${maxRealmIdx}].`,
      });
    }
  }
  for (const ru of ANCIENT_RUINS) {
    if (ru.locationId && !locIds.has(ru.locationId)) {
      issues.push({
        severity: 'INVALID',
        category: 'ancientRuins',
        entityId: ru.id,
        sourceFile: 'src/data/phase4Data.ts',
        field: 'locationId',
        message: `Ruin "${ru.id}" locationId "${ru.locationId}" missing.`,
      });
    }
    if (ru.guardianEnemyId && !allEnemyIds.has(ru.guardianEnemyId)) {
      issues.push({
        severity: 'INVALID',
        category: 'ancientRuins',
        entityId: ru.id,
        sourceFile: 'src/data/phase4Data.ts',
        field: 'guardianEnemyId',
        message: `Ruin "${ru.id}" guardianEnemyId "${ru.guardianEnemyId}" missing.`,
      });
    }
    if (Array.isArray(ru.rewards?.items)) {
      for (const rw of ru.rewards.items) {
        if (rw.itemId && !itemIds.has(rw.itemId)) {
          issues.push({
            severity: 'INVALID',
            category: 'ancientRuins',
            entityId: ru.id,
            sourceFile: 'src/data/phase4Data.ts',
            field: 'rewards.items',
            message: `Ruin "${ru.id}" reward item "${rw.itemId}" missing.`,
          });
        }
      }
    }
  }

  // 10. Furnaces & Herb seeds & Techniques & Random Events
  for (const f of FURNACES) {
    if (!itemIds.has(f.itemId)) {
      issues.push({
        severity: 'INVALID',
        category: 'furnaces',
        entityId: f.itemId,
        sourceFile: 'src/data/phase4Data.ts',
        field: 'itemId',
        message: `Furnace itemId "${f.itemId}" missing.`,
      });
    }
  }
  for (const hs of HERB_SEEDS) {
    if (!itemIds.has(hs.seedItemId)) {
      issues.push({
        severity: 'INVALID',
        category: 'herbSeeds',
        entityId: hs.seedItemId,
        sourceFile: 'src/data/phase4Data.ts',
        field: 'seedItemId',
        message: `Herb seed "${hs.seedItemId}" missing.`,
      });
    }
    if (!itemIds.has(hs.herbItemId)) {
      issues.push({
        severity: 'INVALID',
        category: 'herbSeeds',
        entityId: hs.seedItemId,
        sourceFile: 'src/data/phase4Data.ts',
        field: 'herbItemId',
        message: `Herb seed "${hs.seedItemId}" herbItemId "${hs.herbItemId}" missing.`,
      });
    }
    if (hs.mutationItemId && !itemIds.has(hs.mutationItemId)) {
      issues.push({
        severity: 'INVALID',
        category: 'herbSeeds',
        entityId: hs.seedItemId,
        sourceFile: 'src/data/phase4Data.ts',
        field: 'mutationItemId',
        message: `Herb seed "${hs.seedItemId}" mutationItemId "${hs.mutationItemId}" missing.`,
      });
    }
  }
  for (const t of ALL_TECHNIQUES) {
    if (!t.name || !t.name.trim()) {
      issues.push({
        severity: 'INVALID',
        category: 'techniques',
        entityId: t.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'name',
        message: `Technique "${t.id}" has empty name.`,
      });
    }
  }
  for (const ev of RANDOM_EVENTS) {
    if (!Array.isArray(ev.choices) || ev.choices.length === 0) {
      issues.push({
        severity: 'SUSPICIOUS',
        category: 'events',
        entityId: ev.id,
        sourceFile: 'src/data/gameData.ts',
        field: 'choices',
        message: `Random event "${ev.id}" has no choices.`,
      });
    }
  }
  // Character creation options sanity
  if (ORIGINS.length === 0 || SPIRIT_ROOTS.length === 0 || TALENTS.length === 0 || PHYSIQUES.length === 0 || PERSONALITIES.length === 0) {
    issues.push({
      severity: 'INVALID',
      category: 'characterCreation',
      entityId: 'defaults',
      sourceFile: 'src/data/gameData.ts',
      message: 'One or more character creation pools (ORIGINS/SPIRIT_ROOTS/TALENTS/PHYSIQUES/PERSONALITIES) is empty.',
    });
  }

  // 11. Runtime readiness (ModuleRegistry + Governance)
  const modReg = createAppModuleRegistry();
  const modGraph = modReg.validateDependencyGraph();
  const gov = getSharedGovernanceService();
  const govVal = gov.registry.validateRegistry();

  const invalidCount = issues.filter((i) => i.severity === 'INVALID').length;
  const suspiciousCount = issues.filter((i) => i.severity === 'SUSPICIOUS').length;
  const unverifiedCount = issues.filter((i) => i.severity === 'UNVERIFIED').length;

  const canStartNewGame = invalidCount === 0 && modGraph.ok && govVal.valid;

  return {
    ok: canStartNewGame,
    canStartNewGame,
    generatedAtIso: new Date().toISOString(),
    inventory: getCanonicalDatasetInventory(),
    counts: {
      invalidCount,
      suspiciousCount,
      unverifiedCount,
      totalIssues: issues.length,
    },
    runtimeReadiness: {
      modulesRegistered: modReg.listIds().length,
      moduleGraphValid: modGraph.ok,
      governanceRulesTotal: govVal.totalRules,
      governanceRegistryValid: govVal.valid,
    },
    issues,
  };
}
