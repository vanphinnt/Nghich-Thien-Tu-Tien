import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CURRENCY_RULES,
  RESOURCE_RULES,
  GovernanceService,
  buildCurrencyTransition,
  buildResourceTransition,
  createDefaultRuleRegistry,
  evaluateCurrencyTransition,
  evaluateResourceTransition,
  runEconomyAudit,
} from '../index';

function makeStrictService(): GovernanceService {
  return new GovernanceService({
    registry: createDefaultRuleRegistry(),
    mode: 'strict',
    enableCache: false,
    recordAudit: false,
  });
}

test('K1 Economy: currency rules block negative non-signed balances, allow signed karma, reject NaN/Infinity/fractional', () => {
  const svc = makeStrictService();
  assert.equal(CURRENCY_RULES.length, 6);

  // Valid spiritStones debit
  const ok = evaluateCurrencyTransition(
    svc,
    buildCurrencyTransition({
      currency: 'spiritStones',
      before: 100,
      delta: -40,
      sourceType: 'shop_purchase',
      sourceId: 'pham_nhan_thanh',
      expectedTotalPrice: 40,
    })
  );
  assert.equal(ok.status, 'pass');
  assert.equal(ok.accepted, true);

  // Negative spiritStones after debit -> BLOCK
  const neg = evaluateCurrencyTransition(
    svc,
    buildCurrencyTransition({
      currency: 'spiritStones',
      before: 20,
      delta: -50,
      sourceType: 'shop_purchase',
      sourceId: 'pham_nhan_thanh',
    })
  );
  assert.equal(neg.accepted, false);
  assert.ok(neg.violations.some((v) => v.ruleId === 'economy.currency_non_negative'));

  // Signed karma negative IS allowed!
  const karmaOk = evaluateCurrencyTransition(
    svc,
    buildCurrencyTransition({
      currency: 'karma',
      before: 0,
      delta: -25,
      sourceType: 'event_reward',
      sourceId: 'ma_dao_choice',
    })
  );
  assert.equal(karmaOk.accepted, true);

  // NaN delta -> BLOCK
  const nanRes = evaluateCurrencyTransition(
    svc,
    buildCurrencyTransition({
      currency: 'spiritStones',
      before: 100,
      delta: Number.NaN,
      sourceType: 'shop_purchase',
      sourceId: 'bad',
    })
  );
  assert.equal(nanRes.accepted, false);
  assert.ok(nanRes.violations.some((v) => v.ruleId === 'economy.currency_delta_valid'));

  // Fractional currency -> BLOCK
  const fracRes = evaluateCurrencyTransition(
    svc,
    buildCurrencyTransition({
      currency: 'sectContrib',
      before: 100,
      delta: 12.5,
      sourceType: 'quest_reward',
      sourceId: 'q_test',
    })
  );
  assert.equal(fracRes.accepted, false);
  assert.ok(fracRes.violations.some((v) => v.ruleId === 'economy.currency_precision_valid'));

  // Mismatched balance (before + delta !== after) -> BLOCK
  const balRes = evaluateCurrencyTransition(svc, {
    entityType: 'currency_transition',
    direction: 'credit',
    currency: 'reputation',
    before: 10,
    delta: 5,
    after: 25,
    sourceType: 'quest_reward',
    sourceId: 'q_test',
  });
  assert.equal(balRes.accepted, false);
  assert.ok(balRes.violations.some((v) => v.ruleId === 'economy.balance_integrity'));
});

test('K1 Economy: resource rules enforce conservation, positive qty, and no duplicate credit', () => {
  const svc = makeStrictService();
  assert.equal(RESOURCE_RULES.length, 5);

  const ok = evaluateResourceTransition(
    svc,
    buildResourceTransition({
      operation: 'convert',
      sourceType: 'crafting',
      sourceId: 'rec_1',
      inputs: [{ itemId: 'linh_thao', qty: 2 }],
      outputs: [{ itemId: 'hoi_xuan_dan', qty: 1 }],
    })
  );
  assert.equal(ok.accepted, true);

  // Missing inputs on convert -> conservation violation
  const noInput = evaluateResourceTransition(
    svc,
    buildResourceTransition({
      operation: 'convert',
      sourceType: 'crafting',
      sourceId: 'rec_free',
      inputs: [],
      outputs: [{ itemId: 'hoi_xuan_dan', qty: 1 }],
    })
  );
  assert.equal(noInput.accepted, false);
  assert.ok(noInput.violations.some((v) => v.ruleId === 'economy.resource_conservation'));

  // Duplicate credit via seenTransactionIds
  const dup = evaluateResourceTransition(
    svc,
    buildResourceTransition({
      operation: 'create',
      sourceType: 'quest_reward',
      sourceId: 'q_dup',
      idempotencyKey: 'q_dup_key',
      seenTransactionIds: new Set(['q_dup_key']),
      inputs: [],
      outputs: [{ itemId: 'hoi_xuan_dan', qty: 1 }],
    })
  );
  assert.equal(dup.accepted, false);
  assert.ok(dup.violations.some((v) => v.ruleId === 'economy.duplicate_credit'));
});

test('K1 Economy: static economyAudit inspects all items, recipes, synthesis, salvage, and Vạn Bảo goods cleanly', () => {
  const eco = runEconomyAudit();
  assert.ok(eco.itemsPriceChecked > 1000);
  assert.ok(eco.craftingRecipesChecked > 0);
  assert.ok(eco.synthesisRecipesChecked > 0);
  assert.ok(eco.salvageChecked > 0);
  assert.ok(eco.vanBaoGoodsChecked > 0);
  assert.equal(eco.priceAnomalies, 0);
  assert.equal(eco.blocked, 0);
});
