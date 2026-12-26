// ============================================================================
// THIÊN ĐẠO ĐỢT 3 & ĐỢT 4 – ARCHITECTURE BOUNDARY & INVARIANT TESTS
// Verifies:
//   1. Zero runtime value-import SCCs across all production files under src/
//   2. Zero Governance -> internal domain engine value imports
//   3. Zero SCC #2 back-edges (worldTime -> simulation/storage, storage -> simulation)
//   4. Single Governance singleton across index.ts, runtimeHook.ts, serviceProvider.ts
//   5. Valid ModuleRegistry DAG across all 12 modules + duplicate-registration guard
//   6. All 4 production Roaming Boss callers migrated to bossModuleApi
//   7. Schema v5 & Governance/DECE version invariants preserved
//   8. Roaming Boss rb4Layer rejection guard (no resolveRoamingBossDefeat side effect)
//      and respawn -> second defeat flow works deterministically
//   9. src/App.tsx decoupled from direct src/engine/* imports via src/app/application/*
//  10. src/modules/* never value-import UI (src/App.tsx, src/components/*)
//  11. Module-level DAG (inventory never imports crafting) + runtime DI ports active
//  12. Smoke checks across all 9 Đợt 4 extracted/manifested domain module APIs
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { CURRENT_SCHEMA_VERSION } from '../src/core/save/schema';
import { DECE_ENGINE_VERSION } from '../src/engine/governance/dece/deceTypes';
import {
  GOVERNANCE_ENGINE_VERSION,
  GOVERNANCE_RULESET_VERSION,
  GOVERNANCE_SUPPORTED_SAVE_SCHEMA,
  getGovernanceService,
} from '../src/engine/governance/index';
import { getRuntimeGovernanceService } from '../src/engine/governance/runtimeHook';
import { getSharedGovernanceService } from '../src/engine/governance/serviceProvider';
import { createInitialGame, finalizeCombatOutcome, startRoamingBossCombatAction } from '../src/engine/simulation';
import { CURRENT_SCHEMA_VERSION as STORAGE_SCHEMA_VERSION } from '../src/engine/storage';
import { ROAMING_BOSS_DEFS } from '../src/data/roamingBossesAndInnsData';
import { bossModuleApi } from '../src/modules/boss';
import { createAppModuleRegistry } from '../src/modules/bootstrap';
import { ModuleRegistry } from '../src/modules/registry';
import { ITEMS_MODULE_MANIFEST } from '../src/modules/items';
import {
  withRuntimeGovernanceService,
  type GovernanceMode,
} from '../src/engine/governance/index';
import { hasTimeAdvanceHandler } from '../src/core/runtime/timeAdvancePort';
import { ensureLivingWorldState } from '../src/engine/livingWorld';
import { hydrateLivingWorld } from '../src/modules/sects/hydrationPort';
import { createGovernanceServiceWithDefaultRules } from '../src/engine/governance/serviceProvider';
import { inventoryModuleApi } from '../src/modules/inventory';
import { equipmentModuleApi } from '../src/modules/equipment';
import { craftingModuleApi } from '../src/modules/crafting';
import { petsModuleApi } from '../src/modules/pets';
import { economyModuleApi } from '../src/modules/economy';
import { explorationModuleApi } from '../src/modules/exploration';
import { sectsModuleApi } from '../src/modules/sects';
import { questsModuleApi } from '../src/modules/quests';
import { combatModuleApi } from '../src/modules/combat';

function walkProdFiles(dir: string, out: string[] = []): string[] {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walkProdFiles(p, out);
    else if (/\.(ts|tsx)$/.test(ent.name) && !ent.name.endsWith('.test.ts') && !p.includes(`${path.sep}tests${path.sep}`)) {
      out.push(p.replace(/\\/g, '/'));
    }
  }
  return out;
}

function resolveImport(from: string, spec: string, fileSet: Set<string>): string | null {
  let base: string;
  if (spec.startsWith('@/')) base = path.normalize(spec.slice(2)).replace(/\\/g, '/');
  else if (spec.startsWith('.')) base = path.normalize(path.join(path.dirname(from), spec)).replace(/\\/g, '/');
  else return null;
  const cands = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`];
  for (const c of cands) {
    if (fileSet.has(c)) return c;
  }
  return null;
}

function parseValueImports(content: string): string[] {
  const valEdges: string[] = [];
  const clean = content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const re = /^\s*(import|export)\s+(type\s+)?([\s\S]*?)\s+from\s+["']([^"']+)["']/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean)) !== null) {
    if (Boolean(m[2])) continue;
    const clause = m[3].trim();
    const spec = m[4];
    const braceMatch = clause.match(/^\{([\s\S]*)\}$/);
    if (braceMatch) {
      const inner = braceMatch[1].split(',').map((s) => s.trim()).filter(Boolean);
      if (inner.length > 0 && inner.every((s) => /^type\s+/.test(s))) {
        continue;
      }
    }
    valEdges.push(spec);
  }
  const reSE = /^\s*import\s+["']([^"']+)["']/gm;
  while ((m = reSE.exec(clean)) !== null) valEdges.push(m[1]);
  return valEdges;
}

function tarjanSCC(nodes: string[], adj: Map<string, string[]>): string[][] {
  let idx = 0;
  const indices = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const sccs: string[][] = [];

  function strongConnect(v: string) {
    indices.set(v, idx);
    low.set(v, idx);
    idx += 1;
    stack.push(v);
    onStack.add(v);
    for (const w of adj.get(v) ?? []) {
      if (!indices.has(w)) {
        strongConnect(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v)!, indices.get(w)!));
      }
    }
    if (low.get(v) === indices.get(v)) {
      const comp: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        comp.push(w);
      } while (w !== v);
      if (comp.length > 1) sccs.push(comp.sort());
    }
  }

  for (const v of nodes) {
    if (!indices.has(v)) strongConnect(v);
  }
  return sccs.sort((a, b) => b.length - a.length);
}

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

const files = walkProdFiles('src').sort();
const fileSet = new Set(files);
const adj = new Map<string, string[]>();
for (const f of files) {
  const specs = parseValueImports(fs.readFileSync(f, 'utf8'));
  const resolved = new Set<string>();
  for (const s of specs) {
    const r = resolveImport(f, s, fileSet);
    if (r && r !== f) resolved.add(r);
  }
  adj.set(f, [...resolved]);
}

test('ARCH-01: Zero runtime value-import SCCs across src/', () => {
  const sccs = tarjanSCC(files, adj);
  assert.deepEqual(sccs, [], `Expected 0 runtime SCCs, found: ${JSON.stringify(sccs)}`);
});

test('ARCH-02: Governance never value-imports internal src/engine/* domain files', () => {
  const violations: string[] = [];
  for (const f of files) {
    if (!f.startsWith('src/engine/governance/')) continue;
    for (const target of adj.get(f) ?? []) {
      if (target.startsWith('src/engine/') && !target.startsWith('src/engine/governance/')) {
        violations.push(`${f} -> ${target}`);
      }
    }
  }
  assert.deepEqual(violations, [], `Governance->Domain violations: ${violations.join(', ')}`);
});

test('ARCH-03: SCC #2 decoupled (worldTime never imports simulation/storage; storage never imports simulation)', () => {
  const wtDeps = adj.get('src/engine/worldTime.ts') ?? [];
  assert.equal(wtDeps.includes('src/engine/simulation.ts'), false);
  assert.equal(wtDeps.includes('src/engine/storage.ts'), false);
  const stDeps = adj.get('src/engine/storage.ts') ?? [];
  assert.equal(stDeps.includes('src/engine/simulation.ts'), false);
  const simDeps = adj.get('src/engine/simulation.ts') ?? [];
  assert.equal(simDeps.includes('src/engine/storage.ts'), false);
});

test('ARCH-04: Single canonical Governance singleton shared across providers', () => {
  const g1 = getGovernanceService();
  const g2 = getRuntimeGovernanceService();
  const g3 = getSharedGovernanceService();
  assert.equal(g1, g2);
  assert.equal(g2, g3);
});

test('ARCH-05: ModuleRegistry validates DAG across 12 modules and rejects duplicate registration', () => {
  const reg = createAppModuleRegistry();
  assert.equal(reg.validateDependencyGraph().ok, true);
  assert.deepEqual(reg.listIds(), [
    'boss',
    'combat',
    'crafting',
    'cultivation',
    'economy',
    'equipment',
    'exploration',
    'inventory',
    'items',
    'pets',
    'quests',
    'sects',
  ]);
  const dup = new ModuleRegistry();
  dup.register(ITEMS_MODULE_MANIFEST);
  assert.throws(() => dup.register(ITEMS_MODULE_MANIFEST), /chống đăng ký trùng/);
});

test('ARCH-06: All 4 production Roaming Boss callers migrated to src/modules/boss', () => {
  const callers = [
    'src/engine/simulation.ts',
    'src/engine/storage.ts',
    'src/engine/innEngine.ts',
    'src/components/WorldMapPanel.tsx',
  ];
  for (const c of callers) {
    const content = fs.readFileSync(c, 'utf8');
    assert.equal(content.includes('roamingBossEngine'), false, `${c} still imports roamingBossEngine facade`);
    assert.equal(content.includes('bossModuleApi'), true, `${c} should use bossModuleApi`);
  }
  assert.equal(fs.existsSync('src/engine/roamingBossEngine.ts'), true, 'Compatibility facade must stay intact');
});

test('ARCH-07: Schema v5 & Governance/DECE version invariants preserved', () => {
  assert.equal(CURRENT_SCHEMA_VERSION, 5);
  assert.equal(STORAGE_SCHEMA_VERSION, 5);
  assert.equal(GOVERNANCE_SUPPORTED_SAVE_SCHEMA, 5);
  assert.equal(GOVERNANCE_ENGINE_VERSION, '1.3.0');
  assert.equal(GOVERNANCE_RULESET_VERSION, '1.3.0');
  assert.equal(DECE_ENGINE_VERSION, '1.0.0');
});

test('ARCH-08: Roaming Boss defeat mutation skipped if rb4Layer rejects, and respawn + 2nd kill works', () => {
  const rbDef = ROAMING_BOSS_DEFS[0];
  const g0 = createInitialGame({
    name: 'ArchTest',
    gender: 'Nam',
    age: 20,
    originId: 'tan_tu',
    spiritRootId: 'ngu_hanh_can',
    talentId: 'binh_pham',
    physiqueId: 'pham_the',
    personalityId: 'kien_dinh',
  });
  const safeWorld = bossModuleApi.ensureRoamingBossDefaults(g0.world);
  const st = safeWorld.roamingBosses![rbDef.id];
  const atBossCtx = {
    ...g0,
    world: { ...safeWorld, locationId: st.currentLocationId },
  };
  const started = startRoamingBossCombatAction(atBossCtx, rbDef.id);
  assert.equal(started.ok, true);
  assert.ok(started.combat);

  // Force strict Governance with an already-corrupted spawn instance (alive=false) so rb4Layer rejects
  const corruptedCtx = {
    ...started.ctx,
    world: {
      ...started.ctx.world,
      roamingBosses: {
        ...started.ctx.world.roamingBosses!,
        [rbDef.id]: {
          ...started.ctx.world.roamingBosses![rbDef.id],
          alive: false,
        },
      },
    },
  };
  const strictSvc = createGovernanceServiceWithDefaultRules({ mode: 'strict' as GovernanceMode });
  const rejected = withRuntimeGovernanceService(strictSvc, () =>
    finalizeCombatOutcome(corruptedCtx, { ...started.combat!, finished: true, result: 'win' })
  );
  // defeatedCount must NOT increment when rb4Layer rejects, and inCombat lock must be released
  assert.equal(rejected.world.roamingBosses![rbDef.id].defeatedCount, 0);
  assert.equal(rejected.world.roamingBosses![rbDef.id].inCombat, false);

  // Now test valid kill -> respawn -> second kill using bossModuleApi
  const kill1 = bossModuleApi.resolveRoamingBossDefeat(safeWorld, rbDef.id);
  assert.equal(kill1.world.roamingBosses![rbDef.id].defeatedCount, 1);
  assert.equal(kill1.world.roamingBosses![rbDef.id].alive, false);
  assert.ok(kill1.rewards.length >= 1);

  const afterRespawn = bossModuleApi.advanceRoamingBosses({
    ...kill1.world,
    day: kill1.respawnDay + 1,
  });
  assert.equal(afterRespawn.roamingBosses![rbDef.id].alive, true);

  const kill2 = bossModuleApi.resolveRoamingBossDefeat(afterRespawn, rbDef.id);
  assert.equal(kill2.world.roamingBosses![rbDef.id].defeatedCount, 2);
  assert.equal(kill2.world.roamingBosses![rbDef.id].alive, false);
  assert.ok(kill2.rewards.length >= 1);
});

test('ARCH-09: src/App.tsx has zero direct src/engine/* imports (uses src/app/application/*)', () => {
  const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
  const directEngineImports = appSrc.match(/from\s+['"]\.\/engine\/[^'"]+['"]/g) ?? [];
  assert.deepEqual(
    directEngineImports,
    [],
    `App.tsx still directly imports engine files: ${directEngineImports.join(', ')}`
  );
  const appServiceImports = appSrc.match(/from\s+['"]\.\/app\/application\/[^'"]+['"]/g) ?? [];
  assert.ok(appServiceImports.length >= 9, `Expected >= 9 application service imports in App.tsx, got ${appServiceImports.length}`);
});

test('ARCH-10: src/modules/* never value-import UI (src/App.tsx or src/components/*)', () => {
  const violations: string[] = [];
  for (const f of files) {
    if (!f.startsWith('src/modules/')) continue;
    for (const target of adj.get(f) ?? []) {
      if (target === 'src/App.tsx' || target.startsWith('src/components/')) {
        violations.push(`${f} -> ${target}`);
      }
    }
  }
  assert.deepEqual(violations, [], `Module->UI violations: ${violations.join(', ')}`);
});

test('ARCH-11: inventory never imports crafting; runtime DI ports (timeAdvance & livingWorldHydrator) registered', () => {
  const invViolations: string[] = [];
  for (const f of files) {
    if (!f.startsWith('src/modules/inventory/')) continue;
    for (const target of adj.get(f) ?? []) {
      if (target.startsWith('src/modules/crafting/')) {
        invViolations.push(`${f} -> ${target}`);
      }
    }
  }
  assert.deepEqual(invViolations, [], `inventory->crafting violations: ${invViolations.join(', ')}`);
  assert.equal(hasTimeAdvanceHandler(), true, 'timeAdvancePort handler should be registered by simulation.ts');

  const g0 = createInitialGame({
    name: 'PortTest',
    gender: 'Nam',
    age: 20,
    originId: 'tan_tu',
    spiritRootId: 'ngu_hanh_can',
    talentId: 'binh_pham',
    physiqueId: 'pham_the',
    personalityId: 'kien_dinh',
  });
  const save0 = {
    version: CURRENT_SCHEMA_VERSION,
    saveId: 'arch_test',
    label: 'Arch Test',
    savedAt: new Date().toISOString(),
    ...g0,
  };
  const hydratedA = hydrateLivingWorld(save0);
  const hydratedB = ensureLivingWorldState(save0);
  assert.equal(Object.keys(hydratedA.world.factions ?? {}).length, Object.keys(hydratedB.world.factions ?? {}).length);
});

test('ARCH-12: Domain module public APIs smoke-check (Đợt 4 extracted & manifested modules)', () => {
  const g0 = createInitialGame({
    name: 'DomainSmoke',
    gender: 'Nam',
    age: 20,
    originId: 'tan_tu',
    spiritRootId: 'ngu_hanh_can',
    talentId: 'binh_pham',
    physiqueId: 'pham_the',
    personalityId: 'kien_dinh',
  });

  // Inventory + pillQuality ownership
  assert.equal(typeof inventoryModuleApi.getItemQty(g0.player, 'linh_thach'), 'number');
  assert.equal(typeof inventoryModuleApi.addPillQuality, 'function');
  assert.equal(typeof inventoryModuleApi.prunePillQualityToInventory, 'function');

  // Equipment stats ownership
  const emptyExt = equipmentModuleApi.createEmptyExtendedStats();
  assert.equal(typeof emptyExt, 'object');
  assert.equal(typeof equipmentModuleApi.addExtendedStats, 'function');

  // Crafting formations + forged ownership
  assert.equal(typeof craftingModuleApi.getFormationAggregate(g0.player), 'object');
  assert.equal(typeof craftingModuleApi.getActiveFurnace(g0.player), 'object');

  // Pets + spirit sense + karma ownership
  assert.equal(petsModuleApi.getKarmaAlignment(0).factionAlignment, 'Trung lập');
  assert.ok(petsModuleApi.getBeastMaxSlots(g0.player.realmIndex) >= 1);

  // Economy auction ownership
  assert.equal(typeof economyModuleApi.getPlayerReservedAuctionStones(g0.world.auction), 'number');
  assert.equal(typeof economyModuleApi.generateAuction, 'function');

  // Sects faction ownership
  const factions = sectsModuleApi.createInitialFactions();
  assert.ok(Object.keys(factions).length > 0);

  // Exploration state + ruins ownership
  const expWorld = explorationModuleApi.ensureWorldExplorationState(g0.world);
  assert.ok(expWorld.explorationWorld);
  assert.equal(typeof explorationModuleApi.ensureRuinProgress, 'function');

  // Quests & Combat canonical manifests
  assert.equal(typeof questsModuleApi.evaluateSingleQuestProgress, 'function');
  assert.equal(typeof combatModuleApi.resolveDefenseAndDamage, 'function');

  // Verify every actual module-dir value dependency is declared in its manifest allowedDependencies
  const reg = createAppModuleRegistry();
  const undeclared: string[] = [];
  for (const id of reg.listIds()) {
    const manifest = reg.get(id);
    assert.ok(manifest, `Expected manifest for module ${id}`);
    const allowed = new Set(manifest.allowedDependencies);
    const prefix = `src/modules/${id}/`;
    for (const f of files) {
      if (!f.startsWith(prefix)) continue;
      for (const target of adj.get(f) ?? []) {
        const tm = target.match(/^src\/modules\/([^/]+)\//);
        if (tm && tm[1] !== id && !allowed.has(tm[1] as typeof id)) {
          undeclared.push(`${id} -> ${tm[1]} (${f})`);
        }
      }
    }
  }
  assert.deepEqual(undeclared, [], `Undeclared module dependencies: ${undeclared.join(', ')}`);
});

console.log(`\nALL ${passed} ARCHITECTURE BOUNDARY TESTS PASSED.`);
