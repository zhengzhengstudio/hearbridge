import { sys } from 'cc';

const KEY = 'spacefight.economy.v1';

export interface PlayerEconomySnapshot {
  readonly starportTickets: number;
  readonly cargoExpansion: number;
  readonly tractorCalibration: number;
  readonly shieldExpansion: number;
  readonly ownedSkins: readonly string[];
  readonly receipts: readonly string[];
}

const DEFAULT_PROFILE: PlayerEconomySnapshot = {
  starportTickets: 360,
  cargoExpansion: 0,
  tractorCalibration: 0,
  shieldExpansion: 0,
  ownedSkins: ['graphite', 'rescue', 'void', 'azure', 'desert'],
  receipts: [],
};

export type StoreItemId = 'cargo-expansion' | 'tractor-calibration' | 'frontier-livery' | 'shield-expansion';

export function loadEconomy(): PlayerEconomySnapshot {
  try {
    const parsed = JSON.parse(sys.localStorage.getItem(KEY) || '{}') as Partial<PlayerEconomySnapshot>;
    return {
      starportTickets: Math.max(0, Math.floor(parsed.starportTickets ?? DEFAULT_PROFILE.starportTickets)),
      cargoExpansion: Math.max(0, Math.min(2, Math.floor(parsed.cargoExpansion || 0))),
      tractorCalibration: Math.max(0, Math.min(3, Math.floor(parsed.tractorCalibration || 0))),
      shieldExpansion: Math.max(0, Math.min(3, Math.floor(parsed.shieldExpansion || 0))),
      ownedSkins: Array.from(new Set([...(parsed.ownedSkins || []), ...DEFAULT_PROFILE.ownedSkins])),
      receipts: (parsed.receipts || []).slice(-24),
    };
  } catch (_) {
    return { ...DEFAULT_PROFILE, ownedSkins: [...DEFAULT_PROFILE.ownedSkins], receipts: [] };
  }
}

/**
 * 一趟远征的星港券结算。
 *
 * 旧实现把货值除以 5、且货值为 0 时一券不发：站内维修/补给/改装与商城却一直在扣券，
 * 余额只会单调递减，玩到后期买不起维修就再也打不动（测试反馈的「只出不入」）。
 * 货值按 ÷2 折算；有货物或击杀时保底，空跑不发券。
 * receipt 仍做幂等，重复返航不会重复发券。
 */
export const CARGO_VALUE_DIVISOR = 2;
export const MIN_EXPEDITION_PAYOUT = 30;

export function expeditionPayout(cargoValue: number, kills = 0): number {
  cargoValue = Number.isFinite(cargoValue) ? Math.max(0, cargoValue) : 0;
  kills = Number.isFinite(kills) ? Math.max(0, kills) : 0;
  if (!(cargoValue > 0 || kills > 0)) return 0;
  const cargo = Math.max(0, Math.round(cargoValue / CARGO_VALUE_DIVISOR));
  const combat = Math.max(0, Math.round(kills * 6));
  return Math.max(MIN_EXPEDITION_PAYOUT, cargo + combat);
}

export function awardStarportTickets(value: number, receipt: string, kills = 0): PlayerEconomySnapshot {
  const profile = loadEconomy();
  if (!receipt || profile.receipts.includes(receipt)) return profile;
  const payout = expeditionPayout(value, kills);
  if (!payout) return profile;
  return save({
    ...profile,
    starportTickets: profile.starportTickets + payout,
    receipts: [...profile.receipts, receipt].slice(-24),
  });
}

export function buyStoreItem(item: StoreItemId): { ok: boolean; profile: PlayerEconomySnapshot } {
  const profile = loadEconomy();
  const price = storePrice(item, profile);
  if (price < 0 || profile.starportTickets < price) return { ok: false, profile };
  let next: PlayerEconomySnapshot = { ...profile, starportTickets: profile.starportTickets - price };
  if (item === 'cargo-expansion') next = { ...next, cargoExpansion: profile.cargoExpansion + 1 };
  if (item === 'tractor-calibration') next = { ...next, tractorCalibration: profile.tractorCalibration + 1 };
  if (item === 'shield-expansion') next = { ...next, shieldExpansion: profile.shieldExpansion + 1 };
  if (item === 'frontier-livery') next = { ...next, ownedSkins: [...profile.ownedSkins, 'hazard'] };
  return { ok: true, profile: save(next) };
}

/**
 * 站内服务扣券：供 CombatSimulation 的经济适配器调用，读写与商城同一份存档。
 * 余额不足或 receipt 重复时不生效，返回 ok:false。
 */
export function spendStarportTickets(amount: number, receipt: string): { ok: boolean; profile: PlayerEconomySnapshot } {
  const profile = loadEconomy();
  const price = Math.max(1, Math.round(amount));
  if (!receipt || profile.receipts.includes(receipt) || profile.starportTickets < price) {
    return { ok: false, profile };
  }
  return {
    ok: true,
    profile: save({
      ...profile,
      starportTickets: profile.starportTickets - price,
      receipts: [...profile.receipts, receipt].slice(-24),
    }),
  };
}

/**
 * 通用发券：站内交易/任务/设施奖励使用，区别于带远征公式的 awardStarportTickets。
 * 同样用 receipt 做幂等，重复调用不会重复入账。
 */
export function grantTickets(amount: number, receipt: string): { ok: boolean; profile: PlayerEconomySnapshot } {
  const profile = loadEconomy();
  const value = Math.max(0, Math.round(amount));
  if (!receipt || profile.receipts.includes(receipt)) return { ok: false, profile };
  return {
    ok: true,
    profile: save({
      ...profile,
      starportTickets: profile.starportTickets + value,
      receipts: [...profile.receipts, receipt].slice(-24),
    }),
  };
}

export function storePrice(item: StoreItemId, profile = loadEconomy()): number {
  if (item === 'cargo-expansion') return profile.cargoExpansion >= 2 ? -1 : [180, 320][profile.cargoExpansion];
  if (item === 'tractor-calibration') return profile.tractorCalibration >= 3 ? -1 : [120, 220, 360][profile.tractorCalibration];
  if (item === 'shield-expansion') return profile.shieldExpansion >= 3 ? -1 : [140, 260, 420][profile.shieldExpansion];
  return profile.ownedSkins.includes('hazard') ? -1 : 260;
}

function save(profile: PlayerEconomySnapshot): PlayerEconomySnapshot {
  sys.localStorage.setItem(KEY, JSON.stringify(profile));
  return profile;
}
