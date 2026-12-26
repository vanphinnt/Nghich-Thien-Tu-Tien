// ============================================================================
// THIÊN ĐẠO V1.1 – FULL SOURCE INVENTORY REGISTRY
// Exhaustive, truthful inventory of every item/supply creation & commit path
// verified directly against the current repository source code.
// Never reports 100% coverage unless every verified path is truly governed.
// ============================================================================

export type SourceControlStatus =
  | 'governed'
  | 'audit_only'
  | 'legacy'
  | 'bypass'
  | 'unknown';

export interface SupplySourceInventoryEntry {
  id: string;
  category:
    | 'shop_catalog'
    | 'shop_purchase'
    | 'sect_treasury'
    | 'merchant_guild'
    | 'inn_shop'
    | 'npc_inventory'
    | 'npc_trade'
    | 'quest_reward'
    | 'boss_drop'
    | 'roaming_boss_drop'
    | 'combat_drop'
    | 'event_reward'
    | 'secret_realm'
    | 'ancient_ruin'
    | 'treasure_node'
    | 'auction'
    | 'crafting'
    | 'synthesis'
    | 'cave_garden'
    | 'equipment_ops'
    | 'living_world_idle'
    | 'narrative_origin'
    | 'narrative_dialogue'
    | 'save_migration'
    | 'starter_items';
  label: string;
  filePath: string;
  symbol: string;
  sourceType: string;
  status: SourceControlStatus;
  /** Whether this path is eligible for selective strict enforcement after integration tests. */
  strictEligible: boolean;
  notes: string;
}

/**
 * Verified canonical source inventory as of Thiên Đạo V1.1.
 * Status meanings:
 *   - governed: passes through evaluateAndCommitItem() / GovernanceService BEFORE mutating game state
 *   - audit_only: audited by WorldAudit / ShopGovernanceAdapter, but generation function itself does not gate commit
 *   - legacy: pre-governance save v5 ownership preserved read-only
 *   - bypass: can add items without going through Governance pipeline
 *   - unknown: not yet verified
 */
export const SUPPLY_SOURCE_INVENTORY: readonly SupplySourceInventoryEntry[] = [
  {
    id: 'shop_catalog_ordinary',
    category: 'shop_catalog',
    label: 'Danh mục phường thị thường (generation)',
    filePath: 'src/data/shopCatalogData.ts',
    symbol: 'getLocationShopItems',
    sourceType: 'ordinary_shop',
    status: 'audit_only',
    strictEligible: false,
    notes: 'Giữ nguyên output deterministic để tương thích ngược; được kiểm toán qua ShopGovernanceAdapter & WorldAudit, còn lệnh mua buyItem đã governed trước commit.',
  },
  {
    id: 'shop_purchase_ordinary',
    category: 'shop_purchase',
    label: 'Mua hàng phường thị / cửa hàng',
    filePath: 'src/engine/simulation.ts',
    symbol: 'buyItem',
    sourceType: 'ordinary_shop',
    status: 'governed',
    strictEligible: true,
    notes: 'Truyền supplyContext (locationId, continentId, shopTier, worldDay) qua addItemToInventory -> evaluateAndCommitItem trước khi ghi inventory.',
  },
  {
    id: 'sect_treasury_catalog',
    category: 'sect_treasury',
    label: 'Danh mục Tàng Bảo Các tông môn (generation)',
    filePath: 'src/data/shopCatalogData.ts',
    symbol: 'getExpandedSectShopEntries',
    sourceType: 'sect_treasury',
    status: 'audit_only',
    strictEligible: false,
    notes: 'Giữ nguyên output hiện tại (có phát hiện 72 mục vượt trần sect.tier & huyet_nguyet thiếu tier trong WorldAudit); lệnh đổi buySectItem đã governed.',
  },
  {
    id: 'sect_treasury_purchase',
    category: 'sect_treasury',
    label: 'Đổi vật phẩm Tàng Bảo Các tông môn',
    filePath: 'src/engine/simulation.ts',
    symbol: 'buySectItem',
    sourceType: 'sect_treasury',
    status: 'governed',
    strictEligible: true,
    notes: 'Truyền supplyContext (sectId, sectTier, continentId, worldDay) qua addItemToInventory -> evaluateAndCommitItem trước commit.',
  },
  {
    id: 'merchant_guild_refresh',
    category: 'merchant_guild',
    label: 'Làm mới kho hàng Vạn Bảo Thương Minh',
    filePath: 'src/engine/specialOrganizations.ts',
    symbol: 'refreshVanBaoMarketGoods',
    sourceType: 'merchant_guild',
    status: 'governed',
    strictEligible: true,
    notes: 'Đánh giá từng candidate bằng GovernanceService với policy Vạn Bảo (isSecretStock, minOrgRank, continentOriginId) trước khi đưa vào merchantGoods.',
  },
  {
    id: 'merchant_guild_purchase',
    category: 'merchant_guild',
    label: 'Mua hàng Vạn Bảo Thương Minh',
    filePath: 'src/engine/specialOrganizations.ts',
    symbol: 'buySpecialOrgGood',
    sourceType: 'merchant_guild',
    status: 'governed',
    strictEligible: true,
    notes: 'Gọi addInventoryQty -> evaluateAndCommitItem trước khi cộng linh thạch/túi đồ (transaction-safe).',
  },
  {
    id: 'inn_shop_purchase',
    category: 'inn_shop',
    label: 'Mua hàng quán trọ (khách điếm)',
    filePath: 'src/engine/innEngine.ts',
    symbol: 'buyFromInnShop',
    sourceType: 'inn_shop',
    status: 'governed',
    strictEligible: true,
    notes: 'Truyền supplyContext (inn_shop, locationId, continentId) qua p4AddItem -> evaluateAndCommitItem.',
  },
  {
    id: 'npc_inventory_refresh',
    category: 'npc_inventory',
    label: 'Làm mới túi hàng NPC trong mô phỏng thế giới',
    filePath: 'src/engine/worldSimulation.ts',
    symbol: 'refreshNpcForSaleStock',
    sourceType: 'npc_inventory',
    status: 'governed',
    strictEligible: true,
    notes: 'Đánh giá candidate bằng GovernanceService (npc_inventory) trước khi thêm vào npc.forSale.',
  },
  {
    id: 'npc_inventory_gather',
    category: 'npc_inventory',
    label: 'NPC tự thu thập đưa vào forSale',
    filePath: 'src/engine/worldSimulation.ts',
    symbol: 'tickWorldSimulationDay',
    sourceType: 'npc_inventory',
    status: 'governed',
    strictEligible: true,
    notes: 'Đánh giá candidate từ gatherPool bằng GovernanceService trước khi nối vào npc.forSale.',
  },
  {
    id: 'npc_trade_purchase',
    category: 'npc_trade',
    label: 'Giao dịch mua đồ từ NPC',
    filePath: 'src/engine/simulation.ts',
    symbol: 'buyFromNpc',
    sourceType: 'npc_trade',
    status: 'governed',
    strictEligible: true,
    notes: 'Truyền supplyContext (npc_trade, sourceId=npc.id, locationId, continentId) qua addItemToInventory -> evaluateAndCommitItem.',
  },
  {
    id: 'quest_rewards',
    category: 'quest_reward',
    label: 'Trả thưởng nhiệm vụ',
    filePath: 'src/engine/questCore.ts',
    symbol: 'claimQuestRewardCore (helpers.addItem)',
    sourceType: 'quest_reward',
    status: 'governed',
    strictEligible: true,
    notes: 'Mọi item quest reward gọi qua addItemToInventory của simulation.ts nên đều đi qua evaluateAndCommitItem.',
  },
  {
    id: 'boss_drop_commit',
    category: 'boss_drop',
    label: 'Nhận rơi đồ Boss thường/chính',
    filePath: 'src/engine/simulation.ts',
    symbol: 'settleFinishedCombat (boss drops)',
    sourceType: 'boss_drop',
    status: 'governed',
    strictEligible: true,
    notes: 'Truyền supplyContext (boss_drop, sourceId=enemyDef.id, generationReason) qua addItemToInventory -> evaluateAndCommitItem.',
  },
  {
    id: 'roaming_boss_drop_commit',
    category: 'roaming_boss_drop',
    label: 'Nhận rơi đồ Boss lưu động',
    filePath: 'src/engine/simulation.ts',
    symbol: 'settleFinishedCombat (roaming boss)',
    sourceType: 'roaming_boss',
    status: 'governed',
    strictEligible: true,
    notes: 'Truyền supplyContext (roaming_boss, sourceId=rbDef.id, generationReason) qua addItemToInventory -> evaluateAndCommitItem.',
  },
  {
    id: 'combat_and_explore_drop',
    category: 'combat_drop',
    label: 'Rơi đồ quái thường & thu thập / thám hiểm',
    filePath: 'src/engine/simulation.ts',
    symbol: 'addItemToInventory (explore/gather/combat)',
    sourceType: 'random_drop',
    status: 'governed',
    strictEligible: false,
    notes: 'Đi qua addItemToInventory -> evaluateAndCommitItem; một số call-site cũ chưa truyền locationId chi tiết nên vẫn nên giữ audit mode trước khi strict.',
  },
  {
    id: 'world_event_rewards',
    category: 'event_reward',
    label: 'Phần thưởng sự kiện thế giới & đấu giá sự kiện',
    filePath: 'src/engine/simulation.ts',
    symbol: 'resolveEventChoice',
    sourceType: 'rare_event',
    status: 'governed',
    strictEligible: false,
    notes: 'Đi qua addItemToInventory -> evaluateAndCommitItem; còn một số nhánh sự kiện legacy dùng chung legacyEventSource nên giữ audit mặc định.',
  },
  {
    id: 'secret_realm_rewards',
    category: 'secret_realm',
    label: 'Phần thưởng bí cảnh (tầng, cơ duyên, thông quan)',
    filePath: 'src/engine/realmsRuins.ts',
    symbol: 'p4AddItem (secret_realm)',
    sourceType: 'secret_realm',
    status: 'governed',
    strictEligible: true,
    notes: 'Tất cả đi qua p4AddItem -> evaluateAndCommitItem với ngữ cảnh secret_realm.',
  },
  {
    id: 'ancient_ruin_and_nodes',
    category: 'ancient_ruin',
    label: 'Di tích cổ, điểm bí mật & truyền thừa Stage 12',
    filePath: 'src/engine/realmsRuins.ts',
    symbol: 'p4AddItem (ruin/node/inheritance)',
    sourceType: 'ancient_ruin',
    status: 'governed',
    strictEligible: true,
    notes: 'Đi qua p4AddItem -> evaluateAndCommitItem với ngữ cảnh nguồn đặc biệt tương ứng.',
  },
  {
    id: 'auction_generation',
    category: 'auction',
    label: 'Tạo lô vật phẩm Đấu Giá Hội',
    filePath: 'src/engine/livingWorld.ts',
    symbol: 'generateAuction',
    sourceType: 'auction',
    status: 'governed',
    strictEligible: true,
    notes: 'Đánh giá từng lô vật phẩm qua GovernanceService trước khi đưa vào AuctionState.lots.',
  },
  {
    id: 'auction_settlement',
    category: 'auction',
    label: 'Tất toán lô trúng thầu Đấu Giá Hội',
    filePath: 'src/engine/livingWorld.ts',
    symbol: 'settleAuction (livingWorld.addItemToInventory)',
    sourceType: 'auction',
    status: 'governed',
    strictEligible: true,
    notes: 'Đi qua addItemToInventory nội bộ đã nối evaluateAndCommitItem trước commit.',
  },
  {
    id: 'deep_crafting',
    category: 'crafting',
    label: 'Luyện đan, luyện khí, vẽ phù, trận pháp',
    filePath: 'src/engine/deepCrafting.ts',
    symbol: 'p4AddItem (crafting)',
    sourceType: 'crafting',
    status: 'governed',
    strictEligible: true,
    notes: 'Đi qua p4AddItem -> evaluateAndCommitItem với ngữ cảnh crafting.',
  },
  {
    id: 'synthesis_engine',
    category: 'synthesis',
    label: 'Hợp thành vật phẩm',
    filePath: 'src/engine/synthesisEngine.ts',
    symbol: 'performSynthesisAction',
    sourceType: 'synthesis',
    status: 'governed',
    strictEligible: true,
    notes: 'Truyền supplyContext (synthesis, sourceId=recipeId) qua p4AddItem -> evaluateAndCommitItem.',
  },
  {
    id: 'cave_herb_garden',
    category: 'cave_garden',
    label: 'Thu hoạch dược viên & đột biến linh thảo',
    filePath: 'src/engine/caveAbode.ts',
    symbol: 'p4AddItem (harvestHerbPlot)',
    sourceType: 'cave_garden',
    status: 'governed',
    strictEligible: true,
    notes: 'Đi qua p4AddItem -> evaluateAndCommitItem.',
  },
  {
    id: 'equipment_unsocket',
    category: 'equipment_ops',
    label: 'Tháo bảo thạch khảm nạm trả về túi đồ',
    filePath: 'src/engine/equipmentFoundation.ts',
    symbol: 'p4AddItem (unsocketStone)',
    sourceType: 'equipment_unsocket',
    status: 'governed',
    strictEligible: true,
    notes: 'Đi qua p4AddItem -> evaluateAndCommitItem.',
  },
  {
    id: 'living_world_disciple_tasks',
    category: 'living_world_idle',
    label: 'Đệ tử thu thập / luyện đan / luyện khí / thám hiểm / hộ động phủ',
    filePath: 'src/engine/livingWorld.ts',
    symbol: 'tickDisciples / addItemToInventory',
    sourceType: 'disciple_task',
    status: 'governed',
    strictEligible: false,
    notes: 'Đi qua livingWorld.addItemToInventory -> evaluateAndCommitItem (chưa có continentId từng đệ tử ở một số nhánh nên giữ audit mặc định).',
  },
  {
    id: 'narrative_origin_items',
    category: 'narrative_origin',
    label: 'Vật phẩm khởi nguyên nhân vật',
    filePath: 'src/engine/narrativeEngine.ts',
    symbol: 'applyOriginAndFate',
    sourceType: 'starter_origin',
    status: 'governed',
    strictEligible: true,
    notes: 'Đã chuyển từ inventory.push trực tiếp sang evaluateAndCommitItem.',
  },
  {
    id: 'narrative_dialogue_rewards',
    category: 'narrative_dialogue',
    label: 'Phần thưởng lựa chọn hội thoại NPC',
    filePath: 'src/engine/narrativeEngine.ts',
    symbol: 'executeDialogueChoice',
    sourceType: 'narrative_dialogue',
    status: 'governed',
    strictEligible: true,
    notes: 'Đã chuyển từ inventory.push trực tiếp sang evaluateAndCommitItem.',
  },
  {
    id: 'monster_loot_roller',
    category: 'combat_drop',
    label: 'Bộ quay rơi đồ yêu thú / Boss (candidate generator)',
    filePath: 'src/engine/monsterLoot.ts',
    symbol: 'rollEnemyLootDrops',
    sourceType: 'loot_generator',
    status: 'audit_only',
    strictEligible: false,
    notes: 'Chỉ sinh candidate array (không commit trực tiếp vào inventory); commit xảy ra ở simulation.ts qua addItemToInventory.',
  },
  {
    id: 'starter_items',
    category: 'starter_items',
    label: 'Trang bị và bí tịch khởi đầu',
    filePath: 'src/engine/simulation.ts',
    symbol: 'createInitialGame',
    sourceType: 'starter_grant',
    status: 'governed',
    strictEligible: true,
    notes: 'Đi qua addItemToInventory -> evaluateAndCommitItem.',
  },
  {
    id: 'save_v5_legacy_restore',
    category: 'save_migration',
    label: 'Khôi phục / migration bản lưu schema v5',
    filePath: 'src/engine/storage.ts',
    symbol: 'migrateSave / normalizePlayer',
    sourceType: 'legacy_save_v5',
    status: 'legacy',
    strictEligible: false,
    notes: 'Bảo toàn tài sản legacy của người chơi (không xóa, không thu hồi, không tự đẩy vào nguồn cung mới).',
  },
];

export interface SourceInventorySummary {
  totalPaths: number;
  governed: number;
  auditOnly: number;
  legacy: number;
  bypass: number;
  unknown: number;
  strictEligible: number;
  /** Percentage of non-legacy paths that are governed (0..100). */
  coveragePct: number;
  /** Paths that are not governed (audit_only / bypass / unknown). */
  uncontrolledPaths: SupplySourceInventoryEntry[];
}

export function summarizeSourceInventory(
  entries: readonly SupplySourceInventoryEntry[] = SUPPLY_SOURCE_INVENTORY
): SourceInventorySummary {
  let governed = 0;
  let auditOnly = 0;
  let legacy = 0;
  let bypass = 0;
  let unknown = 0;
  let strictEligible = 0;
  const uncontrolledPaths: SupplySourceInventoryEntry[] = [];

  for (const e of entries) {
    if (e.strictEligible) strictEligible += 1;
    switch (e.status) {
      case 'governed':
        governed += 1;
        break;
      case 'audit_only':
        auditOnly += 1;
        uncontrolledPaths.push(e);
        break;
      case 'legacy':
        legacy += 1;
        break;
      case 'bypass':
        bypass += 1;
        uncontrolledPaths.push(e);
        break;
      case 'unknown':
        unknown += 1;
        uncontrolledPaths.push(e);
        break;
    }
  }

  const activeDenominator = entries.length - legacy;
  const coveragePct =
    activeDenominator > 0 ? Number(((governed / activeDenominator) * 100).toFixed(1)) : 0;

  return {
    totalPaths: entries.length,
    governed,
    auditOnly,
    legacy,
    bypass,
    unknown,
    strictEligible,
    coveragePct,
    uncontrolledPaths,
  };
}
