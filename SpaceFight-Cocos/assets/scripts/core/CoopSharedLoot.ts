/**
 * 联机协同（共享战利品 + 远端位姿插值）纯逻辑内核。
 *
 * 中继只转发 presence，不提供权威击杀事件；因此共享战利品采用
 * 「远端真实 score 增量 → 本端协同补给」的可信折算，而不是凭空发奖：
 * - 只认单调递增的 score，回退/重连不重复计；
 * - 每个 (clientId, seq) 幂等，防止重帧/乱序刷分；
 * - 每趟共享补给设上限，避免异常数据放大。
 *
 * 远端 presence 只有 ~6Hz，直接用会看到僚机瞬移。
 * `stepRemotePose` 用指数趋近做位置/朝向平滑，速度/开火状态一并有值可用。
 *
 * 本模块不依赖 cc / DOM / WebSocket，纯数据与纯函数，可独立单测。
 */

export interface RemotePresenceLike {
  clientId?: string;
  seq: number;
  elapsed: number;
  score: number;
  position: { x: number; y: number; z: number };
  forward: { x: number; y: number; z: number };
  velocity?: { x: number; y: number; z: number };
  firing?: boolean;
  boosting?: boolean;
}

export interface CoopLootLedger {
  /** 每个远端上次已计入的 score */
  lastScore: Record<string, number>;
  /** 已结算过的 (clientId:seq)，防重复帧 */
  seen: string[];
  /** 本趟已发出的共享补给总值 */
  credited: number;
}

export function createCoopLootLedger(): CoopLootLedger {
  return { lastScore: {}, seen: [], credited: 0 };
}

export interface SharedLootConfig {
  /** 远端每分折算成本端货值的比例 */
  creditPerScore: number;
  /** 每趟共享补给上限 */
  maxPerSortie: number;
  /** seen 队列保留长度（防内存无限增长） */
  seenLimit: number;
}

export const SHARED_LOOT_CONFIG: Readonly<SharedLootConfig> = {
  creditPerScore: 0.42,
  maxPerSortie: 420,
  seenLimit: 128,
};

export interface SharedLootResult {
  ledger: CoopLootLedger;
  /** 本次应计入本端货舱的补给值 */
  credit: number;
  /** 触发原因（HUD 飘字用） */
  reason: 'kill-share' | 'duplicate' | 'reset' | 'capped' | 'none';
}

/**
 * 用远端 presence 结算共享补给。输入不可信数据，全部做有限性与单调性校验。
 */
export function reconcileSharedLoot(
  ledger: CoopLootLedger,
  presence: RemotePresenceLike | null,
  config: Readonly<SharedLootConfig> = SHARED_LOOT_CONFIG,
): SharedLootResult {
  if (!presence || !Number.isFinite(presence.score)) {
    return { ledger, credit: 0, reason: 'none' };
  }
  const clientId = presence.clientId || 'remote';
  const key = `${clientId}:${presence.seq}`;
  if (ledger.seen.includes(key)) {
    return { ledger, credit: 0, reason: 'duplicate' };
  }
  const seen = [...ledger.seen, key].slice(-config.seenLimit);
  const previous = ledger.lastScore[clientId];
  const next = { ...ledger, seen, lastScore: { ...ledger.lastScore } };

  if (typeof previous !== 'number' || !Number.isFinite(previous)) {
    // 第一次见到该远端：建立基线，不发补给（避免重连后旧分数一次性兑现）。
    next.lastScore[clientId] = presence.score;
    return { ledger: next, credit: 0, reason: 'reset' };
  }
  if (presence.score <= previous) {
    // 远端重开一局/分数回退：重置基线而不倒扣。
    next.lastScore[clientId] = presence.score;
    return { ledger: next, credit: 0, reason: 'reset' };
  }

  const raw = (presence.score - previous) * config.creditPerScore;
  const headroom = Math.max(0, config.maxPerSortie - ledger.credited);
  const credit = Math.min(headroom, Math.round(raw));
  next.lastScore[clientId] = presence.score;
  next.credited = ledger.credited + credit;
  return { ledger: next, credit, reason: credit < raw ? 'capped' : 'kill-share' };
}

export interface RemotePose {
  position: { x: number; y: number; z: number };
  forward: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  firing: boolean;
  boosting: boolean;
  /** 距上次收到帧的时间，用于 HUD 显示"信号弱" */
  sinceUpdate: number;
}

export function createRemotePose(presence: RemotePresenceLike): RemotePose {
  return {
    position: { ...presence.position },
    forward: normalizeVector(presence.forward),
    velocity: presence.velocity ? { ...presence.velocity } : { x: 0, y: 0, z: 0 },
    firing: presence.firing === true,
    boosting: presence.boosting === true,
    sinceUpdate: 0,
  };
}

function normalizeVector(vector: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
  const length = Math.hypot(vector.x, vector.y, vector.z);
  if (!Number.isFinite(length) || length < 0.0001) return { x: 0, y: 0, z: -1 };
  return { x: vector.x / length, y: vector.y / length, z: vector.z / length };
}

/**
 * 把最新 presence 应用到插值位姿。
 * @param smoothing 指数趋近系数（0..1），越大越跟手越小越顺滑
 */
export function applyRemoteFrame(
  pose: RemotePose,
  presence: RemotePresenceLike,
  smoothing = 0.55,
): RemotePose {
  const mix = Math.max(0, Math.min(1, smoothing));
  return {
    position: {
      x: pose.position.x + (presence.position.x - pose.position.x) * mix,
      y: pose.position.y + (presence.position.y - pose.position.y) * mix,
      z: pose.position.z + (presence.position.z - pose.position.z) * mix,
    },
    forward: normalizeVector({
      x: pose.forward.x + (presence.forward.x - pose.forward.x) * mix,
      y: pose.forward.y + (presence.forward.y - pose.forward.y) * mix,
      z: pose.forward.z + (presence.forward.z - pose.forward.z) * mix,
    }),
    velocity: presence.velocity
      ? {
        x: pose.velocity.x + (presence.velocity.x - pose.velocity.x) * mix,
        y: pose.velocity.y + (presence.velocity.y - pose.velocity.y) * mix,
        z: pose.velocity.z + (presence.velocity.z - pose.velocity.z) * mix,
      }
      : { x: 0, y: 0, z: 0 },
    firing: presence.firing === true,
    boosting: presence.boosting === true,
    sinceUpdate: 0,
  };
}

/** 每步推进：用已知速度做航位推算，填补 6Hz 帧间隔；超时后标记信号弱。 */
export function stepRemotePose(pose: RemotePose, dt: number): RemotePose {
  const step = Math.max(0, dt);
  return {
    ...pose,
    position: {
      x: pose.position.x + pose.velocity.x * step,
      y: pose.position.y + pose.velocity.y * step,
      z: pose.position.z + pose.velocity.z * step,
    },
    sinceUpdate: pose.sinceUpdate + step,
  };
}
