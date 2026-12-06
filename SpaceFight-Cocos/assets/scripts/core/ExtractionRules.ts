/**
 * P0 · 失败代价与「贪战 vs 保命」取舍。
 *
 * 设计目标（对齐 yy 对「这游戏没有输 / 没有决策」的批评）：
 * - 满血返航与过去逐值一致（keepRatio = 1），确保老存档与既有测试不受影响。
 * - 船体越残，返航能保住的货越少 —— 逼玩家在「见好就收」与「再贪一波」之间做真实决策。
 * - 死亡有明确代价：丢掉全部非保货物 + 按波次扣星港券（救援费）。
 * - 纯逻辑、无 cc 依赖、确定性，全部可单测。
 */
import type { CargoItem } from './LootAndCargoSystem';

export type HullTier = 'healthy' | 'damaged' | 'critical';

export interface ExtractionTerms {
  readonly tier: HullTier;
  /** 返航可保留的货值比例（0~1）。 */
  readonly keepRatio: number;
  /** 按当前货值折算的丢失货值。 */
  readonly lostValue: number;
  /** 死亡时的额外扣券（救援费）；返航恒为 0。 */
  readonly ticketPenalty: number;
  /** 是否允许紧急返航（残血才需要，满血也允许但无意义）。 */
  readonly canEmergencyExtract: boolean;
}

export const EXTRACTION_TUNING = {
  /** 船体比例 >= 此值视为健康，返航保留全部货物（向后兼容）。 */
  healthyAt: 0.55,
  /** 船体比例 >= 此值视为受损，低于则视为危急。 */
  damagedAt: 0.28,
  /** 受损返航保留比例。 */
  damagedKeep: 0.8,
  /** 危急返航保留比例。 */
  criticalKeep: 0.55,
  /** 死亡救援费：每波扣券。 */
  deathTicketPerWave: 8,
  /** 死亡救援费上限。 */
  deathTicketCap: 120,
} as const;

function finite(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** 按船体血量比例分档。maxHealth<=0 或非法输入按危急处理（最保守）。 */
export function hullTier(hullRatio: number): HullTier {
  const ratio = clamp01(finite(hullRatio, 0));
  if (ratio >= EXTRACTION_TUNING.healthyAt) return 'healthy';
  if (ratio >= EXTRACTION_TUNING.damagedAt) return 'damaged';
  return 'critical';
}

/**
 * 计算一趟远征的撤离条款。
 * @param hullRatio 当前船体比例（health / maxHealth）
 * @param cargoValue 本趟已结算货值
 * @param wave 当前波次（仅死亡扣券用）
 * @param dead 是否战毁（true = 死亡，丢失全部货物并扣救援费）
 */
export function extractionTerms(
  hullRatio: number,
  cargoValue: number,
  wave = 1,
  dead = false,
): ExtractionTerms {
  const tier = hullTier(hullRatio);
  const value = Math.max(0, finite(cargoValue, 0));
  const waves = Math.max(1, Math.floor(finite(wave, 1)));
  if (dead) {
    const penalty = Math.min(
      EXTRACTION_TUNING.deathTicketCap,
      waves * EXTRACTION_TUNING.deathTicketPerWave,
    );
    return {
      tier,
      keepRatio: 0,
      lostValue: value,
      ticketPenalty: penalty,
      canEmergencyExtract: false,
    };
  }
  const keepRatio = tier === 'healthy'
    ? 1
    : tier === 'damaged' ? EXTRACTION_TUNING.damagedKeep : EXTRACTION_TUNING.criticalKeep;
  return {
    tier,
    keepRatio,
    lostValue: Math.round(value * (1 - keepRatio) * 100) / 100,
    ticketPenalty: 0,
    canEmergencyExtract: tier !== 'healthy',
  };
}

/**
 * 对一批货物按撤离条款筛选实际能带走的清单。
 * 受保护物品（保险/已装备/关键物/首次发现）永远保留 —— 与 LootAndCargoSystem 的保护口径一致。
 */
export function partitionCargo(
  items: readonly CargoItem[],
  keepRatio: number,
): { kept: CargoItem[]; lost: CargoItem[] } {
  const ratio = clamp01(finite(keepRatio, 1));
  const kept: CargoItem[] = [];
  const lost: CargoItem[] = [];
  for (const item of items) {
    const protectedItem = item.insured || item.equipped || item.key || item.keyItem || item.firstDiscovery;
    if (protectedItem) {
      kept.push(item);
      continue;
    }
    // 确定性抽样：用 id 的字符和决定去留，保证同一批货物结果可复现。
    const hash = hashString(item.id);
    if ((hash % 1000) / 1000 < ratio) kept.push(item);
    else lost.push(item);
  }
  return { kept, lost };
}

function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
