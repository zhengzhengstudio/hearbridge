/**
 * P1 · 敌人可读 + 编队配合。
 *
 * 设计目标（对齐 yy 对「敌人不可读、没有配合、先打谁不成立」的批评）：
 * - 每种 role 有强区分的威胁优先级 / 颜色 / 标记形状，玩家一眼能认出「这架必须优先打」。
 * - 一组敌人按职能编队：压制(pressure) + 包抄(flank) + 补刀(finish) + 增益(support)，
 *   而不是各自为战的 separation。
 * - 全部纯逻辑、确定性、可单测；不改变既有 EnemyBehaviorSystem 的距离带与数值。
 */
import type { EnemyRole } from './EnemyBehaviorSystem';

/** 战术职能：编队里各机承担的角色。 */
export type SquadFunction = 'pressure' | 'flank' | 'finish' | 'support';

export interface RoleReadout {
  /** 优先击落序号：1 最高。 */
  readonly priority: number;
  /** 威胁等级，供 HUD 决定红/橙/黄提示强度。 */
  readonly threat: 'high' | 'medium' | 'low';
  /** 标记形状语义名（HUD 据此画三角/菱形/方块/十字）。 */
  readonly shape: 'diamond' | 'triangle' | 'square' | 'cross' | 'hex';
  /** 颜色十六进制（HUD 直接取用）。 */
  readonly color: string;
  /** 本地化文案 key。 */
  readonly labelKey: string;
}

/**
 * 可读性表：支援机与轰炸机威胁最高（一个给全场加益、一个远程重炮），
 * 必须让玩家先认出它们，才有「先打谁」的决策。
 */
export const ROLE_READOUT: Readonly<Record<EnemyRole, RoleReadout>> = {
  support: { priority: 1, threat: 'high', shape: 'cross', color: '#48e0a0', labelKey: 'enemy.role.support' },
  bomber: { priority: 2, threat: 'high', shape: 'hex', color: '#ff6b5e', labelKey: 'enemy.role.bomber' },
  elite: { priority: 3, threat: 'high', shape: 'diamond', color: '#ffd34d', labelKey: 'enemy.role.elite' },
  suppressor: { priority: 4, threat: 'medium', shape: 'square', color: '#ff9f43', labelKey: 'enemy.role.suppressor' },
  interceptor: { priority: 5, threat: 'low', shape: 'triangle', color: '#7ec8ff', labelKey: 'enemy.role.interceptor' },
};

/** 威胁排序：数字越小越该先打。并列时按 role 字母序保证稳定。 */
export function threatOrder(roles: readonly EnemyRole[]): EnemyRole[] {
  return [...roles].sort((a, b) => {
    const pa = ROLE_READOUT[a]?.priority ?? 99;
    const pb = ROLE_READOUT[b]?.priority ?? 99;
    if (pa !== pb) return pa - pb;
    return a.localeCompare(b);
  });
}

/** 一组敌人里最该优先击落的 role（空组返回 null）。 */
export function highestThreatRole(roles: readonly EnemyRole[]): EnemyRole | null {
  return threatOrder(roles)[0] ?? null;
}

export interface SquadAssignment {
  readonly id: string;
  readonly role: EnemyRole;
  readonly squadFunction: SquadFunction;
}

/**
 * 给一组敌人分配编队职能，形成「压制 + 包抄 + 补刀（+ 增益）」的协同。
 *
 * - 支援机固定 support（给友军增益，逼玩家先拆）。
 * - 其余按位置轮转 pressure→flank→finish，保证小队里三种职能都出现。
 * - 顺序由 seed 决定的起始偏移打乱，避免每局编队一模一样；但同 seed 可复现。
 */
export function assignSquadFunctions(
  enemies: readonly { readonly id: string; readonly role: EnemyRole }[],
  seed = 0,
): SquadAssignment[] {
  const rotation: SquadFunction[] = ['pressure', 'flank', 'finish'];
  const offset = ((seed | 0) >>> 0) % rotation.length;
  let cursor = 0;
  return enemies.map((enemy) => {
    let squadFunction: SquadFunction;
    if (enemy.role === 'support') {
      squadFunction = 'support';
    } else if (enemy.role === 'bomber' || enemy.role === 'elite') {
      // 远程重炮与精英负责补刀：玩家若放任它们，输出最高。
      squadFunction = 'finish';
    } else {
      squadFunction = rotation[(cursor + offset) % rotation.length];
      cursor += 1;
    }
    return { id: enemy.id, role: enemy.role, squadFunction };
  });
}

/**
 * 编队增益：场上每有一架支援机，其他敌机的有效射速获得加成（上限 30%）。
 * 这是「先打谁」的机制回报 —— 拆掉支援机，整队火力立刻下降。
 */
export function squadFireRateMultiplier(assignments: readonly SquadAssignment[]): number {
  const supporters = assignments.filter((a) => a.squadFunction === 'support').length;
  if (supporters <= 0) return 1;
  return Math.min(1.3, 1 + supporters * 0.12);
}

/** 拆掉支援机后火力下降的百分比（给 HUD 做 +N%/-N% 反馈，恒为非负）。 */
export function supportDisruptionBonus(assignments: readonly SquadAssignment[]): number {
  return Math.round((squadFireRateMultiplier(assignments) - 1) * 100);
}

/** 供 HUD 选择标记颜色：非法 role 回退到拦截机。 */
export function readoutFor(role: EnemyRole | undefined): RoleReadout {
  return (role && ROLE_READOUT[role]) || ROLE_READOUT.interceptor;
}
