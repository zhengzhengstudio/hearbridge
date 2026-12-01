/**
 * 冲刺手感内核（boost feel）。
 *
 * 参考「冲刺为什么爽，游戏偷偷做了 5 件事」：
 *  1. 先停一下：起手 0.05s 全局微停顿（hit-stop），让"那一下"有重量。
 *  2. 方向晚锁：起手 5 帧内不锁定冲刺方向，玩家补的方向仍然算数。
 *  3. 三重反馈：震屏 + 镜头 FOV 拉伸 + 手柄强震（音效由 GameAudio 层给）。
 *  4. 冲完不急停：boost 松开后仍维持 boost 速度 0.15s，再回落到巡航。
 *  5. 墙角让路：贴着碰撞体时给一点容差，沿切向滑过去而不是硬停。
 *
 * 本模块不依赖 cc / DOM，纯数据与纯函数，可独立单测。
 * 关键约束：不 boost 时的速度曲线必须与改造前逐值一致（现有 176 条仿真测试兜底）。
 */

export type BoostPhase = 'idle' | 'windup' | 'cruise' | 'tail';

export interface BoostFeelState {
  /** 当前阶段 */
  phase: BoostPhase;
  /** 本阶段剩余秒数 */
  phaseRemaining: number;
  /** 上一次 boost 是否按住（按下沿检测） */
  wasHeld: boolean;
  /** 起手方向锁定的剩余帧数（在这期间允许改方向） */
  directionLockFrames: number;
  /** 本局冲刺次数 */
  launches: number;
  /** 本局完美擦角次数（墙角让路触发） */
  cornerAssists: number;
}

export interface BoostFeelTuning {
  /** 起手微停顿秒数（视频：全世界停 0.05s） */
  windupSeconds: number;
  /** 起手方向晚锁帧数（视频：5 帧内方向还能改） */
  directionLockFrames: number;
  /** 冲完维持 boost 速度的秒数（视频：240 维持 0.15s） */
  tailSeconds: number;
  /** 尾段速度相对 boost 速度的比例（视频：240→160，先维持满速再平滑回落） */
  tailSpeedRatio: number;
  /** 三重反馈：震屏秒数（视频：0.2s） */
  shakeSeconds: number;
  /** 三重反馈：镜头 FOV 拉伸额外度数 */
  fovPunch: number;
  /** 墙角让路容差（世界单位，对应视频的几像素） */
  cornerTolerance: number;
}

export const BOOST_FEEL_TUNING: Readonly<BoostFeelTuning> = {
  windupSeconds: 0.05,
  directionLockFrames: 5,
  tailSeconds: 0.15,
  tailSpeedRatio: 1,
  shakeSeconds: 0.2,
  fovPunch: 3.2,
  cornerTolerance: 0.45,
};

export function createBoostFeelState(): BoostFeelState {
  return {
    phase: 'idle',
    phaseRemaining: 0,
    wasHeld: false,
    directionLockFrames: 0,
    launches: 0,
    cornerAssists: 0,
  };
}

export interface BoostStepResult {
  /** 本帧是否刚好起手（供仿真发 boost-burst 事件 → HUD/音频/镜头三重反馈） */
  started: boolean;
  /** 本帧是否处于起手停顿（位移冻结） */
  frozen: boolean;
  /** 本帧目标速度是否吃 boost 速度（含尾段维持） */
  boostActive: boolean;
  /** 本帧速度倍率（尾段从 boost 平滑回落到巡航） */
  speedRatio: number;
  /** 本帧方向输入是否仍算数（晚锁窗口内为 true） */
  directionStillOpen: boolean;
}

/**
 * 推进冲刺状态机。
 * @param state 会被原地更新（仿真内部对象）
 * @param held boost 键是否按住
 * @param dt 步长秒数
 * @param tuning 手感参数
 */
export function stepBoostFeel(
  state: BoostFeelState,
  held: boolean,
  dt: number,
  tuning: Readonly<BoostFeelTuning> = BOOST_FEEL_TUNING,
): BoostStepResult {
  const step = Math.max(0, dt);
  const pressed = held && !state.wasHeld;
  const released = !held && state.wasHeld;
  // 尾段内重按：直接回爆发，不重复 0.05s 起手停顿（视频的连点手感）。
  const resumeFromTail = pressed && state.phase === 'tail';
  state.wasHeld = held;

  if (resumeFromTail) {
    state.phase = 'cruise';
    state.phaseRemaining = 0;
    state.directionLockFrames = 0;
    return {
      started: false,
      frozen: false,
      boostActive: true,
      speedRatio: 1,
      directionStillOpen: false,
    };
  }

  if (pressed) {
    // 只要能量够就起手；起手停顿用 phaseRemaining 表达，仿真据此冻结位移。
    state.phase = 'windup';
    state.phaseRemaining = tuning.windupSeconds;
    state.directionLockFrames = tuning.directionLockFrames;
    state.launches += 1;
    return {
      started: true,
      frozen: true,
      boostActive: false,
      speedRatio: 1,
      directionStillOpen: true,
    };
  }

  if (state.phase === 'windup') {
    state.phaseRemaining = Math.max(0, state.phaseRemaining - step);
    state.directionLockFrames = Math.max(0, state.directionLockFrames - 1);
    if (state.phaseRemaining <= 0) {
      state.phase = 'cruise';
    }
    return {
      started: false,
      frozen: true,
      boostActive: false,
      speedRatio: 1,
      directionStillOpen: state.directionLockFrames > 0,
    };
  }

  if (state.phase === 'cruise') {
    state.directionLockFrames = Math.max(0, state.directionLockFrames - 1);
    if (released || !held) {
      state.phase = 'tail';
      state.phaseRemaining = tuning.tailSeconds;
      return {
        started: false,
        frozen: false,
        boostActive: true,
        speedRatio: tuning.tailSpeedRatio,
        directionStillOpen: false,
      };
    }
    return {
      started: false,
      frozen: false,
      boostActive: true,
      speedRatio: 1,
      directionStillOpen: state.directionLockFrames > 0,
    };
  }

  if (state.phase === 'tail') {
    state.phaseRemaining = Math.max(0, state.phaseRemaining - step);
    if (held) {
      // 尾段内重新按下：直接回到爆发，不重复起手停顿（避免连点卡顿）。
      state.phase = 'cruise';
      state.directionLockFrames = 0;
      return {
        started: false,
        frozen: false,
        boostActive: true,
        speedRatio: 1,
        directionStillOpen: false,
      };
    }
    const progress = tuning.tailSeconds > 0
      ? state.phaseRemaining / tuning.tailSeconds
      : 0;
    if (state.phaseRemaining <= 0) state.phase = 'idle';
    return {
      started: false,
      frozen: false,
      boostActive: true,
      // 尾段全程维持 boost 速度（视频的"留 160 给你"），归零后仿真自然回巡航。
      speedRatio: tuning.tailSpeedRatio + (1 - tuning.tailSpeedRatio) * progress,
      directionStillOpen: false,
    };
  }

  return {
    started: false,
    frozen: false,
    boostActive: false,
    speedRatio: 1,
    directionStillOpen: false,
  };
}

/**
 * 墙角让路：贴着球形碰撞体冲刺时，把位置的径向分量夹在容差内，
 * 让切向位移保留（沿墙滑过去），而不是把整段冲刺硬吃掉。
 *
 * 只改"超出碰撞半径的部分"，未贴墙时返回原位置，保证既有数值不变。
 */
export function cornerAssistPosition(
  position: { x: number; y: number; z: number },
  center: { x: number; y: number; z: number },
  radius: number,
  tolerance: number,
  active: boolean,
): { position: { x: number; y: number; z: number }; assisted: boolean } {
  const dx = position.x - center.x;
  const dy = position.y - center.y;
  const dz = position.z - center.z;
  const distance = Math.hypot(dx, dy, dz);
  const safeRadius = Math.max(0.001, radius);
  if (distance >= safeRadius || distance <= 0.000001) {
    return { position, assisted: false };
  }
  const scale = safeRadius / distance;
  const projected = {
    x: center.x + dx * scale,
    y: center.y + dy * scale,
    z: center.z + dz * scale,
  };
  // 未冲刺 / 容差为 0：完全沿用旧的硬夹回逻辑。
  if (!active || tolerance <= 0) {
    return { position: projected, assisted: false };
  }
  // 冲刺中：允许贴到 radius - tolerance，切向分量照常保留 → 擦角而过。
  const assistedRadius = Math.max(0.001, safeRadius - tolerance);
  const assistScale = assistedRadius / distance;
  return {
    position: {
      x: center.x + dx * assistScale,
      y: center.y + dy * assistScale,
      z: center.z + dz * assistScale,
    },
    assisted: true,
  };
}

export interface BoostFeelSnapshot {
  phase: BoostPhase;
  phaseRemaining: number;
  frozen: boolean;
  boostActive: boolean;
  launches: number;
  cornerAssists: number;
  directionStillOpen: boolean;
}

export function boostFeelSnapshot(
  state: BoostFeelState,
  result?: BoostStepResult,
): BoostFeelSnapshot {
  return {
    phase: state.phase,
    phaseRemaining: Math.max(0, state.phaseRemaining),
    frozen: result?.frozen ?? state.phase === 'windup',
    boostActive: result?.boostActive ?? state.phase === 'cruise',
    launches: state.launches,
    cornerAssists: state.cornerAssists,
    directionStillOpen: result?.directionStillOpen ?? state.directionLockFrames > 0,
  };
}
