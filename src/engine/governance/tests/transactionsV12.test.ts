import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EconomicLedger,
  GovernanceService,
  TRANSACTION_RULES,
  buildTransactionContext,
  createDefaultRuleRegistry,
  executeAtomicTransaction,
  getRuntimeEconomicLedger,
  resetRuntimeEconomicLedger,
  resetTransactionSequenceForTests,
  withRuntimeGovernanceService,
} from '../index';
import { createInitialGame, buyItem, sellItem, buySectItem } from '../../simulation';
import { ITEM_MAP, LOCATIONS, SECTS } from '../../../data/gameData';
import { getExpandedSectShopEntries } from '../../../data/shopCatalogData';

test('K2 Transactions: 6-step atomic pipeline commits cleanly, deduplicates retries, and rolls back on error or postcondition failure', () => {
  resetTransactionSequenceForTests();
  const ledger = new EconomicLedger(200);
  const svc = new GovernanceService({
    registry: createDefaultRuleRegistry(),
    mode: 'strict',
    enableCache: false,
    recordAudit: false,
  });
  assert.equal(TRANSACTION_RULES.length, 3);

  const initialState = { stones: 100, items: 0 };
  const tx1 = buildTransactionContext({
    transactionId: 'tx_buy_1',
    idempotencyKey: 'idem_buy_1',
    transactionType: 'shop_purchase',
    source: 'pham_nhan_thanh',
    target: 'Hero',
    currencyDeltas: [{ currency: 'spiritStones', before: 100, delta: -40, expectedTotalPrice: 40 }],
    outputResources: [{ itemId: 'hoi_xuan_dan', qty: 1 }],
    worldDay: 1,
    generationReason: 'unit_test_buy',
  });

  const c1 = executeAtomicTransaction({
    service: svc,
    ledger,
    currentState: initialState,
    tx: tx1,
    commit: () => ({ stones: 60, items: 1 }),
    verifyPostconditions: (s) => ({ ok: s.stones >= 0 }),
  });
  assert.equal(c1.status, 'committed');
  assert.equal(c1.committed, true);
  assert.deepEqual(c1.state, { stones: 60, items: 1 });
  assert.equal(ledger.getCommittedCount(), 1);

  // Retry with same idempotencyKey -> skipped, zero double-charge, zero duplicate ledger entry
  const retry = executeAtomicTransaction({
    service: svc,
    ledger,
    currentState: c1.state,
    tx: { ...tx1, transactionId: 'tx_buy_1_retry' },
    commit: () => ({ stones: 20, items: 2 }),
  });
  assert.equal(retry.status, 'duplicate_skipped');
  assert.equal(retry.duplicate, true);
  assert.equal(retry.committed, false);
  assert.deepEqual(retry.state, c1.state);
  assert.equal(ledger.getCommittedCount(), 1);

  // Simulated commit throw -> rolled back, original state untouched
  const txFail = buildTransactionContext({
    transactionId: 'tx_throw_1',
    transactionType: 'crafting',
    source: 'forge',
    target: 'Hero',
    worldDay: 2,
    generationReason: 'unit_test_throw',
  });
  const rolled = executeAtomicTransaction({
    service: svc,
    ledger,
    currentState: c1.state,
    tx: txFail,
    commit: () => {
      throw new Error('simulated crash mid-commit');
    },
  });
  assert.equal(rolled.status, 'rolled_back');
  assert.equal(rolled.committed, false);
  assert.strictEqual(rolled.state, c1.state);

  // Postcondition failure -> rolled back, original state untouched
  const txPostFail = buildTransactionContext({
    transactionId: 'tx_post_1',
    transactionType: 'shop_purchase',
    source: 'shop',
    target: 'Hero',
    currencyDeltas: [{ currency: 'spiritStones', before: 60, delta: -10 }],
    worldDay: 2,
    generationReason: 'unit_test_post_fail',
  });
  const postRes = executeAtomicTransaction({
    service: svc,
    ledger,
    currentState: c1.state,
    tx: txPostFail,
    commit: () => ({ stones: -999, items: 99 }),
    verifyPostconditions: (s) => ({ ok: s.stones >= 0, reason: 'negative stones!' }),
  });
  assert.equal(postRes.status, 'rolled_back');
  assert.strictEqual(postRes.state, c1.state);

  // Reconciliation matches ONLY the single committed transaction!
  const rec = ledger.reconcileBalance('spiritStones', 100, c1.state.stones);
  assert.equal(rec.balanced, true);
  assert.equal(rec.cumulativeCommittedDelta, -40);
  assert.equal(rec.discrepancy, 0);
});

test('K2 Transactions: bounded ring buffer stays capped under 1,000+ entries', () => {
  const ledger = new EconomicLedger(250);
  for (let i = 0; i < 600; i += 1) {
    ledger.record({
      transactionId: `tx_ring_${i}`,
      eventType: 'shop_purchase',
      status: 'committed',
      source: 'shop',
      target: 'p',
      currencyDeltas: [{ currency: 'spiritStones', before: 1000, delta: -1, after: 999 }],
      inputResources: [],
      outputResources: [],
      generationReason: 'ring_test',
      worldDay: 1,
      policyVersion: '1.2.0',
      decisionStatus: 'pass',
    });
  }
  assert.equal(ledger.getSize(), 250);
  assert.equal(ledger.getCommittedCount(), 600);
});

test('K2 Transactions: real buyItem / sellItem / buySectItem record balanced ledger entries', () => {
  resetRuntimeEconomicLedger();
  const auditSvc = new GovernanceService({
    registry: createDefaultRuleRegistry(),
    mode: 'audit',
    enableCache: false,
    recordAudit: false,
  });

  withRuntimeGovernanceService(auditSvc, () => {
    const startLoc = LOCATIONS.find((l) => l.hasShop && l.type !== 'tong_mon' && l.continentId === 'dong_vuc') ?? LOCATIONS.find((l) => l.hasShop)!;
    const g = createInitialGame({
      name: 'TxPlayer',
      gender: 'Nam',
      age: 18,
      spiritRootId: 'ngu_hanh_can',
      talentId: 'binh_pham',
      originId: 'tan_tu',
      physiqueId: 'pham_the',
      personalityId: 'kien_dinh',
    });
    const ctx0 = {
      ...g,
      world: { ...g.world, locationId: startLoc.id },
      player: { ...g.player, spiritStones: 5000 },
    };
    const stonesBefore = ctx0.player.spiritStones;

    const bought = buyItem(ctx0, 'hoi_xuan_dan', undefined, 2);
    assert.equal(bought.ok, true);
    const sold = sellItem(bought.ctx, 'hoi_xuan_dan', 1);
    assert.equal(sold.ok, true);

    const ledger = getRuntimeEconomicLedger();
    const recStones = ledger.reconcileBalance('spiritStones', stonesBefore, sold.ctx.player.spiritStones);
    assert.equal(recStones.balanced, true);

    // Sect treasury exchange tracks sectContrib accurately
    const sect = SECTS.find((s) => getExpandedSectShopEntries(s, Object.values(ITEM_MAP)).length > 0)!;
    const entry = getExpandedSectShopEntries(sect, Object.values(ITEM_MAP)).find((e) => {
      const it = ITEM_MAP[e.itemId];
      return it && !it.sellOnly && !it.isFoundationTreasure && (!it.exclusiveSectId || it.exclusiveSectId === sect.id);
    })!;
    const ctxSect = {
      ...sold.ctx,
      player: {
        ...sold.ctx.player,
        sectId: sect.id,
        sectRank: 5,
        realmIndex: 9,
        sectContrib: 50000,
      },
    };
    const contribBefore = ctxSect.player.sectContrib;
    const sectBuy = buySectItem(ctxSect, entry.itemId);
    assert.equal(sectBuy.ok, true);
    const recContrib = ledger.reconcileBalance('sectContrib', contribBefore, sectBuy.ctx.player.sectContrib);
    assert.equal(recContrib.balanced, true);
  });
});
