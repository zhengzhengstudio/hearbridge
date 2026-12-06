/**
 * P3 · 可持续内容循环（随机合同 / 每日悬赏）。
 *
 * 现状：CONTRACTS 固定 3 条，领完 claimed 永久消失，驱动断裂。
 * 本内核用确定性种子按「趟数 + 日序号」滚动生成新合同，接单→出击→交付→刷新，
 * 形成无限循环。固定新手合同仍在前 3 趟保留，不破坏老玩家引导。
 *
 * 纯逻辑、确定性、可单测；不依赖 cc 与存档实现。
 */
import type { ContractDef, ContractKind } from './StationSystem';

export const CONTRACT_LOOP_TUNING = {
  /** 固定合同全部领完后，每完成这么多趟补一批新合同。 */
  refreshEveryTrips: 3,
  /** 每批补充的合同数。 */
  batchSize: 3,
  /** 滚动合同的基础报酬（乘种类系数）。 */
  baseReward: 70,
  /** 目标量随批次的增长系数（越往后越难）。 */
  goalGrowthPerBatch: 0.18,
  /** 悬赏（reward 加成）触发的种子阈值比例。 */
  bountyThreshold: 0.82,
} as const;

const KIND_CYCLE: readonly ContractKind[] = ['purge', 'delivery', 'escort'];
const KIND_GOAL: Readonly<Record<ContractKind, number>> = { purge: 8, delivery: 200, escort: 4 };
const KIND_REWARD: Readonly<Record<ContractKind, number>> = { purge: 1.35, delivery: 1.15, escort: 1 };

function hash32(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  return hash >>> 0;
}

export interface RolledContract extends ContractDef {
  /** 是否悬赏合同（报酬 ×1.5，HUD 显示悬赏标记）。 */
  readonly bounty: boolean;
  /** 生成批次，用于文案区分「第 N 批委托」。 */
  readonly batch: number;
}

/**
 * 滚动生成一批合同。
 * @param seed 存档价格种子（保证同一存档同一批可复现）
 * @param batch 批次序号（0 起）
 */
export function rollContracts(seed: number, batch: number): RolledContract[] {
  const safeSeed = Number.isFinite(seed) ? Math.floor(seed) : 7;
  const safeBatch = Math.max(0, Math.floor(Number.isFinite(batch) ? batch : 0));
  const growth = 1 + safeBatch * CONTRACT_LOOP_TUNING.goalGrowthPerBatch;
  const result: RolledContract[] = [];
  for (let index = 0; index < CONTRACT_LOOP_TUNING.batchSize; index += 1) {
    const hash = hash32(`${safeSeed}:${safeBatch}:${index}`);
    const kind = KIND_CYCLE[(hash + index) % KIND_CYCLE.length];
    const jitter = (hash % 7) - 3; // -3..3，让目标量小幅浮动，避免每批一模一样
    const goal = Math.max(1, Math.round((KIND_GOAL[kind] + jitter) * growth));
    const bounty = (hash % 1000) / 1000 >= CONTRACT_LOOP_TUNING.bountyThreshold;
    const reward = Math.round(
      CONTRACT_LOOP_TUNING.baseReward * KIND_REWARD[kind] * growth * (bounty ? 1.5 : 1),
    );
    result.push({
      id: `loop-${safeBatch}-${index}`,
      kind,
      goal,
      reward,
      titleKey: bounty ? 'station.contract.loop.bounty' : 'station.contract.loop.title',
      descKey: `station.contract.${kind}.desc`,
      bounty,
      batch: safeBatch,
    });
  }
  return result;
}

/** 当前应处于第几批：固定合同领完后，按趟数推进。 */
export function currentBatch(trips: number, fixedContractsClaimed: boolean): number {
  if (!fixedContractsClaimed) return 0;
  const t = Math.max(0, Math.floor(Number.isFinite(trips) ? trips : 0));
  return Math.floor(t / CONTRACT_LOOP_TUNING.refreshEveryTrips);
}

/** 是否该刷新一批新合同（批次推进了）。 */
export function shouldRefresh(lastBatch: number, trips: number, fixedContractsClaimed: boolean): boolean {
  return currentBatch(trips, fixedContractsClaimed) > lastBatch;
}
