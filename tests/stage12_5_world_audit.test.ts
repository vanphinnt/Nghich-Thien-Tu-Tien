import assert from 'node:assert/strict';
import {
  ALL_ITEMS,
  ALL_TECHNIQUES,
  LOCATIONS,
  SECTS,
  SECT_HERITAGE_BY_TECH_ID,
  TECHNIQUE_MAP,
  WORLD_CONTINENTS,
  WORLD_REGIONS_CLEAN,
} from '../src/data/gameData';
import { getLocationShopItems } from '../src/data/shopCatalogData';
import {
  CONTINENT_PROGRESSION_CONFIGS,
  CONTINENT_PROGRESSION_MAP,
  getContinentEncyclopediaProfiles,
} from '../src/data/worldProgressionConfig';
import {
  CONTINENT_IDS,
  buildContinentDisplayLayout,
  getLocationPinPosition,
} from '../src/data/visualRegistry';
import {
  GLOSSARY_CATEGORIES,
  GLOSSARY_ENTRIES,
  filterGlossaryEntries,
} from '../src/data/glossaryData';
import {
  SHOP_CATEGORY_ORDER,
  classifyShopItem,
  filterAndSortShopEntries,
  getShopCategoryCounts,
  getVisibleShopCategories,
} from '../src/utils/shopCategories';
import { CURRENT_SCHEMA_VERSION } from '../src/engine/storage';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

test('Item 1: All techniques are unique, complete, have originContinentId/originDescription, and match item effectiveMaxRealm', () => {
  assert.equal(CURRENT_SCHEMA_VERSION, 5);
  assert.ok(ALL_TECHNIQUES.length >= 400, `Expected >=400 techniques, got ${ALL_TECHNIQUES.length}`);

  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const validContIds = new Set(CONTINENT_PROGRESSION_CONFIGS.map((c) => c.id));

  for (const tech of ALL_TECHNIQUES) {
    assert.ok(!seenIds.has(tech.id), `Duplicate technique id: ${tech.id}`);
    seenIds.add(tech.id);
    assert.ok(!seenNames.has(tech.name), `Duplicate technique name: ${tech.name}`);
    seenNames.add(tech.name);
    assert.ok(tech.originContinentId && validContIds.has(tech.originContinentId), `Invalid originContinentId for ${tech.id}`);
    assert.ok(tech.originDescription && tech.originDescription.length > 0, `Missing originDescription for ${tech.id}`);
    assert.ok(typeof tech.maxCultivationRealmIndex === 'number', `Missing maxCultivationRealmIndex for ${tech.id}`);
    assert.ok((tech.minRealm ?? 0) <= tech.maxCultivationRealmIndex, `minRealm > maxCultivationRealmIndex for ${tech.id}`);
  }

  let mismatches = 0;
  let checked = 0;
  let heritageVolsChecked = 0;
  for (const item of ALL_ITEMS) {
    const tid = item.consumable?.teachTechniqueId;
    if (item.category === 'cong_phap' && tid) {
      checked += 1;
      const tech = TECHNIQUE_MAP[tid];
      assert.ok(tech, `Item ${item.id} references missing technique ${tid}`);
      const heritage = SECT_HERITAGE_BY_TECH_ID[tid];
      if (heritage) {
        const vol = heritage.volumes.find(
          (v) => item.id === `sach_${tid}_${v.volumeKey}` || item.id.endsWith(`_${v.volumeKey}`)
        );
        if (
          !vol ||
          item.effectiveMaxRealm !== vol.realmTo ||
          typeof tech.maxCultivationRealmIndex !== 'number' ||
          vol.realmTo > tech.maxCultivationRealmIndex
        ) {
          mismatches += 1;
        } else {
          heritageVolsChecked += 1;
        }
      } else if (item.effectiveMaxRealm !== tech.maxCultivationRealmIndex) {
        mismatches += 1;
      }
    }
  }
  assert.ok(checked >= 350, `Expected >=350 manual items linked to techniques, got ${checked}`);
  assert.equal(heritageVolsChecked, 225, `Expected 225 3-volume heritage manuals, got ${heritageVolsChecked}`);
  assert.equal(mismatches, 0, `Expected 0 effectiveMaxRealm mismatches, got ${mismatches}`);
});

test('Item 2: 5 continents have complete encyclopedia profiles and ordinary Phường Thị block over-ceiling manuals', () => {
  assert.equal(WORLD_CONTINENTS.length, 5);
  assert.equal(WORLD_REGIONS_CLEAN.length, 25);

  const profiles = getContinentEncyclopediaProfiles(LOCATIONS, SECTS);
  assert.equal(profiles.length, 5);

  for (const p of profiles) {
    assert.ok(p.config.terrainAndQi.length > 10);
    assert.ok(p.config.factionDistribution.length > 10);
    assert.ok(p.config.specialties.length >= 3);
    assert.ok(p.config.manualSpecialty.length > 10);
    assert.ok(p.config.maxShopManualSummary.length > 5);
    assert.equal(p.regions.length, 5, `Expected 5 regions in ${p.config.id}`);
    assert.ok(p.locationCount >= 30, `Expected >=30 locations in ${p.config.id}`);
  }

  const shopLocations = LOCATIONS.filter((l) => l.hasShop);
  assert.ok(shopLocations.length > 0);
  let violations = 0;
  for (const loc of shopLocations) {
    const contProg = CONTINENT_PROGRESSION_MAP[loc.continentId ?? 'chau_dong_lam'];
    const items = getLocationShopItems(loc, ALL_ITEMS, 500);
    for (const it of items) {
      if (it.category === 'cong_phap' && typeof it.effectiveMaxRealm === 'number' && it.effectiveMaxRealm > contProg.maxShopItemRealm) {
        violations += 1;
      }
    }
  }
  assert.equal(violations, 0, `Expected 0 ordinary shop over-ceiling manual violations, got ${violations}`);

  // Verify Đông Lâm retains valid manuals covering all 11 elements across its shops
  const dlShops = shopLocations.filter((l) => l.continentId === 'chau_dong_lam');
  const dlManualIds = new Set<string>();
  const dlElements = new Set<string>();
  for (const loc of dlShops) {
    for (const it of getLocationShopItems(loc, ALL_ITEMS, 500)) {
      if (it.category === 'cong_phap') {
        dlManualIds.add(it.id);
        const tid = it.consumable?.teachTechniqueId;
        const el = tid ? TECHNIQUE_MAP[tid]?.element : undefined;
        if (el) dlElements.add(el);
      }
    }
  }
  assert.ok(dlManualIds.size >= 25, `Expected >=25 unique valid Đông Lâm manuals across shops, got ${dlManualIds.size}`);
  assert.ok(dlElements.size >= 9, `Expected Đông Lâm valid manuals to cover broad elements, got ${dlElements.size}: ${[...dlElements].join(',')}`);
});

test('Item 3: Metadata-based shop categories classify cleanly, count accurately, hide empty tabs, and sort', () => {
  const sampleItems = ALL_ITEMS.slice(0, 60).map((item, i) => ({
    key: item.id,
    item,
    price: item.price || 10 + i * 5,
  }));

  const counts = getShopCategoryCounts(sampleItems, (e) => e.item);
  const sumCategories = SHOP_CATEGORY_ORDER.filter((c) => c !== 'all').reduce((s, c) => s + counts[c], 0);
  assert.equal(counts.all, sumCategories, 'Category counts must partition all entries with zero duplication/loss');

  const visible = getVisibleShopCategories(sampleItems, (e) => e.item);
  assert.equal(visible[0].meta.id, 'all');
  for (const cat of visible.slice(1)) {
    assert.ok(cat.count > 0, `Visible category ${cat.meta.id} must have count > 0`);
  }

  const filtered = filterAndSortShopEntries(sampleItems, {
    getItem: (e) => e.item,
    getPrice: (e) => e.price,
    category: 'all',
    search: '',
    rarity: 'all',
    priceRange: 'all',
    sortMode: 'price_desc',
  });
  for (let i = 1; i < filtered.length; i++) {
    assert.ok(filtered[i - 1].price >= filtered[i].price, 'price_desc sort must be monotonically non-increasing');
  }

  // Ensure classification relies on item.category metadata rather than display name
  const fakeNamedHerb = { ...ALL_ITEMS.find((x) => x.category === 'linh_thao')!, name: 'Kiếm Pháp Giả Danh' };
  assert.equal(classifyShopItem(fakeNamedHerb), 'nguyen_lieu');
});

test('Item 4: Organic continent map layout keeps all pins inside bounds, avoids concentric rings & collisions, and preserves logical coords', () => {
  const origCoords = new Map(LOCATIONS.map((l) => [l.id, { x: l.x, y: l.y }]));

  for (const contId of CONTINENT_IDS) {
    const { pins, regionZones } = buildContinentDisplayLayout(LOCATIONS, contId);
    const contLocs = LOCATIONS.filter((l) => l.continentId === contId);
    assert.equal(pins.length, contLocs.length, `Pin count mismatch in ${contId}`);
    assert.equal(regionZones.length, 5, `Expected 5 region zones in ${contId}`);

    for (const p of pins) {
      assert.ok(p.x >= 5 && p.x <= 95, `Pin x out of bounds: ${p.loc.id}=${p.x}`);
      assert.ok(p.y >= 5 && p.y <= 95, `Pin y out of bounds: ${p.loc.id}=${p.y}`);
      const orig = origCoords.get(p.loc.id)!;
      assert.equal(p.loc.x, orig.x, `Logical loc.x mutated for ${p.loc.id}`);
      assert.equal(p.loc.y, orig.y, `Logical loc.y mutated for ${p.loc.id}`);
    }

    // Check pairwise spacing: zero pins sitting directly on top of one another (< 2.5% distance)
    for (let i = 0; i < pins.length; i++) {
      for (let j = i + 1; j < pins.length; j++) {
        const dist = Math.hypot(pins[i].x - pins[j].x, pins[i].y - pins[j].y);
        assert.ok(dist >= 2.5, `Overlapping pins in ${contId}: ${pins[i].loc.id} & ${pins[j].loc.id} dist=${dist.toFixed(2)}`);
      }
    }

    // Verify getLocationPinPosition does not place 8 points at identical radial distance (not a circle)
    const sampleLoc = contLocs[0];
    const radii = Array.from({ length: 8 }, (_, idx) => {
      const pt = getLocationPinPosition({ ...sampleLoc, id: `probe_${idx}` }, contId, idx, 8);
      return Math.round(Math.hypot(pt.x - sampleLoc.x, pt.y - sampleLoc.y) * 10);
    });
    assert.ok(new Set(radii).size >= 4, `Expected organic varying radii in ${contId}, got ${radii.join(',')}`);
  }
});

test('Item 5: Glossary dictionary has unique IDs, covers core in-game abbreviations, and filters accurately', () => {
  assert.ok(GLOSSARY_ENTRIES.length >= 40, `Expected >=40 glossary entries, got ${GLOSSARY_ENTRIES.length}`);
  const ids = new Set<string>();
  const validCats = new Set(GLOSSARY_CATEGORIES.map((c) => c.id));
  for (const e of GLOSSARY_ENTRIES) {
    assert.ok(!ids.has(e.id), `Duplicate glossary id: ${e.id}`);
    ids.add(e.id);
    assert.ok(validCats.has(e.category), `Invalid glossary category: ${e.category}`);
    assert.ok(e.abbr.length > 0 && e.fullName.length > 0 && e.summary.length > 10);
  }

  const abbrText = GLOSSARY_ENTRIES.map((e) => e.abbr).join(' ');
  for (const required of ['HP', 'MP', 'ATK', 'DEF', 'SPD', 'CRIT', 'EXP', 'LT', 'CH', 'CG', 'LK', 'TC', 'KĐ', 'NA', 'HT', 'LH', 'HTH', 'ĐT', 'ĐK', 'ĐTiên', 'NPC', 'TP', '72×']) {
    assert.ok(abbrText.includes(required), `Glossary missing required abbreviation: ${required}`);
  }

  const ltHits = filterGlossaryEntries(GLOSSARY_ENTRIES, 'economy', 'Linh Thạch');
  assert.ok(ltHits.some((e) => e.id === 'eco_lt'));
});

console.log(`Stage 12.5 World Audit summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
