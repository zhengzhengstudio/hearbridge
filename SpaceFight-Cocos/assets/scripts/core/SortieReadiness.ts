/**
 * 出战整备：把站内探索成果折算成下一趟出击的实质增益。
 *
 * 设计背景：站内原本有「收集能量核心 / 限时巡检 / 易碎件货运」三套小玩法，
 * 但它们只各自发券，跟战斗完全割裂——玩家玩了半天，出击时没有任何变化，
 * 体感就是「玩法不够丰富、各玩各的」。本模块把三套成果统一折算成出战增益：
 * - 每收集一枚能量核心 → 火力 +8%（上限 5 枚 = +40%）
 * - 每完成一轮限时巡检 → 射速 +10%（武器冷却 ×0.9，上限 3 轮 = -27%）
 * - 交付易碎件货运 → 能耗 -18%（武器能耗 ×0.82）
 *
 * 增益走 CombatSimulation 的 activeUpgrades 通道，离港注入、返航清零，
 * 不产生任何永久数值膨胀，也不污染既有装配/经济系统。
 *
 * core 层不依赖 `cc`：纯数据入、纯数据出，可单测。
 */

/** 站内三项探索成果的只读快照。 */
export interface SortieReadinessInput {
  /** 本趟已收集的能量核心数（0..5）。 */
  readonly cores: number;
  /** 本趟已完成的全站巡检轮数（0..N）。 */
  readonly patrolRuns: number;
  /** 易碎件货运是否已交付。 */
  readonly freightDelivered: boolean;
}

/** 折算后的出战增益（倍率语义与 activeUpgrades 一致）。 */
export interface SortieReadiness {
  /** 伤害倍率，>=1。 */
  readonly damage: number;
  /** 武器冷却倍率，<1 表示射速更快。 */
  readonly fireRate: number;
  /** 武器能耗倍率，<1 表示更省能量。 */
  readonly energy: number;
  /** 是否已集齐全部核心（额外满整备标记）。 */
  readonly fullCore: boolean;
}

const CORE_DAMAGE_STEP = 0.08;
const MAX_CORES = 5;
const PATROL_FIRE_RATE_STEP = 0.9;
const MAX_PATROL_RUNS = 3;
const FREIGHT_ENERGY = 0.82;

function clampCount(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, Math.floor(value)));
}

/**
 * 把站内成果折算为出战增益。非法/缺省输入一律退化为「无增益」（全 1），
 * 保证离港流程永远拿得到一份安全、可乘的数值。
 */
export function computeSortieReadiness(input: Partial<SortieReadinessInput> | null): SortieReadiness {
  const cores = clampCount(input?.cores ?? 0, MAX_CORES);
  const runs = clampCount(input?.patrolRuns ?? 0, MAX_PATROL_RUNS);
  const freight = input?.freightDelivered === true;
  let damage = 1 + cores * CORE_DAMAGE_STEP;
  let fireRate = 1;
  for (let i = 0; i < runs; i += 1) fireRate *= PATROL_FIRE_RATE_STEP;
  const energy = freight ? FREIGHT_ENERGY : 1;
  return {
    damage: round4(damage),
    fireRate: round4(fireRate),
    energy: round4(energy),
    fullCore: cores >= MAX_CORES,
  };
}

/** 是否有任何实际增益（用于 HUD 决定是否展示整备提示）。 */
export function hasSortieReadiness(ready: SortieReadiness): boolean {
  return ready.damage > 1 || ready.fireRate < 1 || ready.energy < 1;
}

/** 整备摘要：站内实时预览与离港结算共用。 */
export function readinessSummary(ready: SortieReadiness, zh = true): string {
  if (!hasSortieReadiness(ready)) {
    return zh ? '未整备 · 出击为基准战力' : 'NO READINESS · BASELINE LOADOUT';
  }
  const parts: string[] = [];
  if (ready.damage > 1) {
    const pct = Math.round((ready.damage - 1) * 100);
    parts.push(zh ? `火力 +${pct}%` : `DMG +${pct}%`);
  }
  if (ready.fireRate < 1) {
    const pct = Math.round((1 / ready.fireRate - 1) * 100);
    parts.push(zh ? `射速 +${pct}%` : `ROF +${pct}%`);
  }
  if (ready.energy < 1) {
    const pct = Math.round((1 - ready.energy) * 100);
    parts.push(zh ? `能耗 -${pct}%` : `ENERGY -${pct}%`);
  }
  return parts.join(' · ');
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}
