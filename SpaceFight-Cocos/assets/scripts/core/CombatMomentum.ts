/**
 * 战斗势能（黑悟空式蓄势 / 精准闪避）纯逻辑内核。
 *
 * - 蓄势：按住蓄势键累积，松开后短时间窗口内下一发命中伤害放大。
 *   蓄势期间移速下降、持续耗能 —— 有代价的强攻选择，而不是白嫖倍率。
 * - 精准闪避：闪避键给短暂无敌帧；若在威胁临界窗口内触发，
 *   进入「完美闪避」：敌方整体减速 + 下一次反击伤害放大。
 *
 * 本模块不依赖 cc / DOM，纯数据与纯函数，可独立单测。
 */

export interface MomentumState {
  /** 蓄势进度 0..1 */
  charge: number;
  /** 是否正在蓄势 */
  charging: boolean;
  /** 蓄势释放后的加成窗口剩余秒数 */
  chargeWindow: number;
  /** 闪避无敌帧剩余秒数 */
  dodgeRemaining: number;
  /** 闪避冷却剩余秒数 */
  dodgeCooldown: number;
  /** 完美闪避带来的敌方减速剩余秒数 */
  slowRemaining: number;
  /** 完美闪避反击窗口是否就绪 */
  counterReady: boolean;
  /** 本局完美闪避次数 */
  perfectDodges: number;
  /** 本局闪避次数 */
  dodges: number;
}

export interface MomentumTuning {
  /** 蓄满所需秒数 */
  chargeSeconds: number;
  /** 低于该进度松开不产生加成窗口 */
  minRelease: number;
  /** 满蓄伤害倍率（线性插值到 1） */
  maxDamageScale: number;
  /** 蓄势期间每秒能量消耗 */
  chargeEnergyPerSecond: number;
  /** 蓄势期间移速倍率 */
  chargeSpeedScale: number;
  /** 释放加成窗口秒数 */
  chargeWindowSeconds: number;
  /** 无敌帧秒数 */
  dodgeSeconds: number;
  /** 闪避冷却秒数 */
  dodgeCooldownSeconds: number;
  /** 完美闪避判定：威胁将在该秒数内命中 */
  perfectWindowSeconds: number;
  /** 完美闪避减速秒数 */
  slowSeconds: number;
  /** 完美闪避期间敌人速度倍率 */
  slowScale: number;
  /** 完美闪避反击伤害倍率 */
  counterDamageScale: number;
}

export const MOMENTUM_TUNING: Readonly<MomentumTuning> = {
  chargeSeconds: 1.1,
  minRelease: 0.35,
  maxDamageScale: 2.1,
  chargeEnergyPerSecond: 9,
  chargeSpeedScale: 0.62,
  chargeWindowSeconds: 0.85,
  dodgeSeconds: 0.36,
  dodgeCooldownSeconds: 1.9,
  perfectWindowSeconds: 0.28,
  slowSeconds: 1.4,
  slowScale: 0.42,
  counterDamageScale: 1.85,
};

export function createMomentumState(): MomentumState {
  return {
    charge: 0,
    charging: false,
    chargeWindow: 0,
    dodgeRemaining: 0,
    dodgeCooldown: 0,
    slowRemaining: 0,
    counterReady: false,
    perfectDodges: 0,
    dodges: 0,
  };
}

export interface MomentumStepResult {
  /** 本步移速倍率（蓄势减速 + 完美闪避期间敌人变慢不改玩家速度） */
  playerSpeedScale: number;
  /** 本步应消耗的能量 */
  energyDrain: number;
  /** 本步刚刚完成一次蓄势释放，进度值 0..1 */
  releasedCharge: number;
}

/**
 * 每步推进蓄势与各类计时。
 * @param state 会被原地更新（战斗状态属于仿真内部对象）
 * @param chargeHeld 蓄势键是否按住
 * @param energy 当前能量，能量见底时蓄势自动中断
 * @param dt 步长秒数
 */
export function stepMomentum(
  state: MomentumState,
  chargeHeld: boolean,
  energy: number,
  dt: number,
  tuning: Readonly<MomentumTuning> = MOMENTUM_TUNING,
): MomentumStepResult {
  const step = Math.max(0, dt);
  let releasedCharge = 0;
  const wasCharging = state.charging;

  state.dodgeRemaining = Math.max(0, state.dodgeRemaining - step);
  state.dodgeCooldown = Math.max(0, state.dodgeCooldown - step);
  state.slowRemaining = Math.max(0, state.slowRemaining - step);
  state.chargeWindow = Math.max(0, state.chargeWindow - step);

  if (chargeHeld && energy > 0) {
    state.charging = true;
    state.charge = Math.min(1, state.charge + step / Math.max(0.01, tuning.chargeSeconds));
  } else {
    state.charging = false;
    if (wasCharging && state.charge >= tuning.minRelease) {
      releasedCharge = state.charge;
      state.chargeWindow = tuning.chargeWindowSeconds;
    }
    state.charge = 0;
  }

  return {
    playerSpeedScale: state.charging ? tuning.chargeSpeedScale : 1,
    energyDrain: state.charging ? tuning.chargeEnergyPerSecond * step : 0,
    releasedCharge,
  };
}

export interface DodgeResult {
  accepted: boolean;
  perfect: boolean;
  reason: 'ok' | 'cooldown' | 'already-dodging';
}

/**
 * 触发闪避。
 * @param state 会被原地更新
 * @param threatImminent 是否存在「即将在完美窗口内命中」的威胁
 */
export function triggerDodge(
  state: MomentumState,
  threatImminent: boolean,
  tuning: Readonly<MomentumTuning> = MOMENTUM_TUNING,
): DodgeResult {
  if (state.dodgeRemaining > 0) {
    return { accepted: false, perfect: false, reason: 'already-dodging' };
  }
  if (state.dodgeCooldown > 0) {
    return { accepted: false, perfect: false, reason: 'cooldown' };
  }
  state.dodges += 1;
  state.dodgeRemaining = tuning.dodgeSeconds;
  state.dodgeCooldown = tuning.dodgeCooldownSeconds;
  const perfect = threatImminent;
  if (perfect) {
    state.perfectDodges += 1;
    state.slowRemaining = tuning.slowSeconds;
    state.counterReady = true;
  }
  return { accepted: true, perfect, reason: 'ok' };
}

/** 敌方速度倍率：完美闪避期间整体减速。 */
export function enemySpeedScale(
  state: MomentumState,
  tuning: Readonly<MomentumTuning> = MOMENTUM_TUNING,
): number {
  return state.slowRemaining > 0 ? tuning.slowScale : 1;
}

/** 敌方射速倍率：与位移同步减速，否则"时缓"只慢移动不慢开火会很假。 */
export function enemyFireRateScale(
  state: MomentumState,
  tuning: Readonly<MomentumTuning> = MOMENTUM_TUNING,
): number {
  return state.slowRemaining > 0 ? tuning.slowScale : 1;
}

/** 玩家承伤倍率：无敌帧内完全免伤。 */
export function incomingDamageScale(state: MomentumState): number {
  return state.dodgeRemaining > 0 ? 0 : 1;
}

export interface OutgoingDamage {
  scale: number;
  /** 是否刚刚消耗了完美闪避反击窗口（供 HUD 飘字） */
  counterConsumed: boolean;
  /** 本次是否吃到蓄势窗口（供 HUD 飘字） */
  chargeUsed: boolean;
}

/**
 * 计算本次玩家攻击的伤害倍率，并消耗已触发的窗口。
 * 蓄势与反击可叠加（这是高手操作的上限，不是 bug）。
 */
export function outgoingDamageScale(
  state: MomentumState,
  tuning: Readonly<MomentumTuning> = MOMENTUM_TUNING,
): OutgoingDamage {
  let scale = 1;
  let chargeUsed = false;
  if (state.chargeWindow > 0) {
    const progress = state.chargeWindow / Math.max(0.01, tuning.chargeWindowSeconds);
    // 用释放时记录的强度不可得，这里按窗口剩余比例衰减，保证「越快打出越强」。
    scale *= 1 + (tuning.maxDamageScale - 1) * Math.min(1, progress);
    state.chargeWindow = 0;
    chargeUsed = true;
  }
  let counterConsumed = false;
  if (state.counterReady) {
    scale *= tuning.counterDamageScale;
    state.counterReady = false;
    counterConsumed = true;
  }
  return { scale, counterConsumed, chargeUsed };
}

/** 是否存在即将命中的威胁：供仿真判断完美闪避，纯函数便于单测。 */
export function isThreatImminent(
  projectiles: ReadonlyArray<{ position: { x: number; y: number; z: number }; velocity: { x: number; y: number; z: number } }>,
  playerPosition: { x: number; y: number; z: number },
  radius: number,
  tuning: Readonly<MomentumTuning> = MOMENTUM_TUNING,
): boolean {
  for (const projectile of projectiles) {
    const dx = playerPosition.x - projectile.position.x;
    const dy = playerPosition.y - projectile.position.y;
    const dz = playerPosition.z - projectile.position.z;
    const range = Math.hypot(dx, dy, dz);
    const speed = Math.hypot(projectile.velocity.x, projectile.velocity.y, projectile.velocity.z);
    if (speed <= 0.001 || range <= 0.001) continue;
    // closing 是「朝向玩家的接近速度」（世界单位/秒），不是距离投影。
    // dx 已经是「玩家 - 弹丸」，因此速度朝向玩家时点积为正，无需取负。
    const closing = (dx * projectile.velocity.x + dy * projectile.velocity.y + dz * projectile.velocity.z) / range;
    if (closing <= 0 || speed <= 0) continue;
    if (range - radius <= closing * tuning.perfectWindowSeconds) return true;
  }
  return false;
}

export interface MomentumSnapshot {
  charge: number;
  charging: boolean;
  chargeWindow: number;
  dodgeReady: boolean;
  dodgeCooldown: number;
  counterReady: boolean;
  slowRemaining: number;
  perfectDodges: number;
}

export function momentumSnapshot(state: MomentumState): MomentumSnapshot {
  return {
    charge: state.charge,
    charging: state.charging,
    chargeWindow: state.chargeWindow,
    dodgeReady: state.dodgeCooldown <= 0 && state.dodgeRemaining <= 0,
    dodgeCooldown: state.dodgeCooldown,
    counterReady: state.counterReady,
    slowRemaining: state.slowRemaining,
    perfectDodges: state.perfectDodges,
  };
}
