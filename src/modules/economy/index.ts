// ============================================================================
// ECONOMY MODULE – PUBLIC API & MANIFEST
// ============================================================================

import type { DomainModuleManifest } from '../contracts';
import {
  advanceAuction,
  generateAuction,
  getPlayerReservedAuctionStones,
  placeAuctionBid,
  settleAuctionNow,
  startAuctionNow,
} from './auction';

export {
  advanceAuction,
  generateAuction,
  getPlayerReservedAuctionStones,
  placeAuctionBid,
  settleAuctionNow,
  startAuctionNow,
};

export const economyModuleApi = {
  generateAuction,
  getPlayerReservedAuctionStones,
  startAuctionNow,
  placeAuctionBid,
  advanceAuction,
  settleAuctionNow,
} as const;

export const ECONOMY_MODULE_MANIFEST: DomainModuleManifest<typeof economyModuleApi> = {
  id: 'economy',
  version: '1.0.0',
  displayName: 'Economy & Auction House Module',
  ownership: [
    'WorldState.auction',
    'WorldState.auctionRound',
    'WorldState.recentAuctionItemIds',
  ],
  allowedDependencies: ['inventory', 'crafting', 'sects'],
  governanceGates: [
    {
      gateId: 'economy.auction_supply_and_escrow',
      description: 'Filters auction lots via governSupplyPoolCandidate and commits settlements via EconomicLedger.',
      enforcedBy: 'tiendao_governance',
      domains: ['economy', 'items', 'shops'],
    },
  ],
  api: economyModuleApi,
};
