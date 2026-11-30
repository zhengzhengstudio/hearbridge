/**
 * 武器协同（原神式元素反应）纯逻辑内核。
 *
 * 设计目标：让「带什么武器、按什么顺序打」产生可观察的因果，
 * 而不是像以前那样只有单一最优武器、命中只掉一个血条数字。
 *
 * 每把武器映射到一种元素；敌人身上会短暂残留上次命中的元素。
 * 用不同元素接续命中时按组合触发反应，给出额外伤害 / 溅射 / 减速 / 易伤 / 连锁。
 * 同元素接续只刷新持续时间，不触发反应（防止单把武器刷反应）。
 *
 * 本模块不依赖 cc / DOM，纯数据与纯函数，可独立单测。
 */

export type WeaponElement = 'kinetic' | 'thermal' | 'ion' | 'explosive';

export interface ElementState {
  element: WeaponElement;
  /** 剩余残留秒数 */
  remaining: number;
}

export type SynergyReactionId = 'overload' | 'superconduct' | 'chain' | 'shatter';

export interface SynergyReaction {
  id: SynergyReactionId;
  nameZh: string;
  nameEn: string;
  /** 额外伤害相对本次基础伤害的倍率 */
  bonusDamageScale: number;
  /** 溅射半径，0 表示单体 */
  splashRadius: number;
  /** 敌人减速倍率（1 = 不减速） */
  slowScale: number;
  /** 敌人易伤倍率（1 = 无易伤） */
  vulnerableScale: number;
  /** 连锁额外目标数 */
  chainCount: number;
  /** 状态持续秒数（减速/易伤） */
  duration: number;
}

export interface SynergyOutcome {
  state: ElementState;
  reaction: SynergyReaction | null;
  /** 本次命中应额外造成的伤害（已乘基础伤害） */
  bonusDamage: number;
}

/** 元素残留时长：够玩家切一次武器接上，又不会长到隔很久还算连招。 */
export const ELEMENT_DURATION = 4.2;

/** 主武器元素映射。未列出的 id 回退 kinetic（动能）。 */
export const PRIMARY_ELEMENTS: Readonly<Record<string, WeaponElement>> = {
  pulse: 'kinetic',
  rotary: 'kinetic',
  rail: 'kinetic',
  scatter: 'explosive',
  'missile-primary': 'explosive',
  plasma: 'thermal',
  beam: 'thermal',
  ion: 'ion',
};

/** 副武器元素映射。 */
export const SECONDARY_ELEMENTS: Readonly<Record<string, WeaponElement>> = {
  missile: 'explosive',
  torpedo: 'explosive',
  flak: 'explosive',
  swarm: 'explosive',
  mine: 'explosive',
  rocket: 'explosive',
};

export function elementForWeapon(weaponId: string): WeaponElement {
  return PRIMARY_ELEMENTS[weaponId] ?? SECONDARY_ELEMENTS[weaponId] ?? 'kinetic';
}

const REACTIONS: Readonly<Record<string, SynergyReaction>> = {
  // 热 + 爆：过载，范围爆炸 —— 视觉与收益都最明显。
  'explosive|thermal': {
    id: 'overload', nameZh: '过载', nameEn: 'OVERLOAD',
    bonusDamageScale: 0.85, splashRadius: 13, slowScale: 1, vulnerableScale: 1,
    chainCount: 0, duration: 0,
  },
  // 离子 + 动能：超导，减速 + 易伤 —— 为后续输出开窗口。
  'ion|kinetic': {
    id: 'superconduct', nameZh: '超导', nameEn: 'SUPERCONDUCT',
    bonusDamageScale: 0.4, splashRadius: 0, slowScale: 0.55, vulnerableScale: 1.3,
    chainCount: 0, duration: 3.2,
  },
  // 离子 + 热：连锁，电流跳到附近敌人。
  'ion|thermal': {
    id: 'chain', nameZh: '连锁', nameEn: 'CHAIN',
    bonusDamageScale: 0.5, splashRadius: 0, slowScale: 1, vulnerableScale: 1,
    chainCount: 2, duration: 0,
  },
  // 动能 + 爆破：碎裂，单体爆发。
  'explosive|kinetic': {
    id: 'shatter', nameZh: '碎裂', nameEn: 'SHATTER',
    bonusDamageScale: 0.65, splashRadius: 0, slowScale: 1, vulnerableScale: 1,
    chainCount: 0, duration: 0,
  },
};

function reactionKey(a: WeaponElement, b: WeaponElement): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** 纯查询：两种元素能否反应（供 HUD 预览，不改变状态）。 */
export function reactionFor(a: WeaponElement, b: WeaponElement): SynergyReaction | null {
  if (a === b) return null;
  return REACTIONS[reactionKey(a, b)] ?? null;
}

/**
 * 一次元素命中。返回新的残留状态与反应结果（不修改传入对象）。
 *
 * @param current 敌人当前残留元素（null 表示无）
 * @param incoming 本次命中的武器元素
 * @param baseDamage 本次命中的基础伤害，用于计算额外伤害
 */
export function applyElementHit(
  current: ElementState | null,
  incoming: WeaponElement,
  baseDamage: number,
): SynergyOutcome {
  const fresh: ElementState = { element: incoming, remaining: ELEMENT_DURATION };
  if (!current || current.remaining <= 0) {
    return { state: fresh, reaction: null, bonusDamage: 0 };
  }
  if (current.element === incoming) {
    // 同元素只续期：不让单把武器靠高频开火刷反应。
    return { state: { element: incoming, remaining: ELEMENT_DURATION }, reaction: null, bonusDamage: 0 };
  }
  const reaction = reactionFor(current.element, incoming);
  if (!reaction) {
    return { state: fresh, reaction: null, bonusDamage: 0 };
  }
  // 反应消耗残留：必须重新铺垫元素才能再触发，避免无限连。
  return {
    state: { element: incoming, remaining: ELEMENT_DURATION },
    reaction,
    bonusDamage: Math.max(0, baseDamage) * reaction.bonusDamageScale,
  };
}

/** 残留衰减，到点即清除。 */
export function decayElement(current: ElementState | null, dt: number): ElementState | null {
  if (!current) return null;
  const remaining = current.remaining - Math.max(0, dt);
  return remaining > 0 ? { element: current.element, remaining } : null;
}

export interface SynergySnapshot {
  /** 当前残留元素（供 HUD 显示"敌人身上挂着什么"） */
  element: WeaponElement | null;
  remaining: number;
  /** 本局触发过的反应次数 */
  triggers: number;
  /** 最近一次反应，供 HUD 飘字 */
  lastReaction: { id: SynergyReactionId; nameZh: string; nameEn: string } | null;
}

export function createSynergySnapshot(): SynergySnapshot {
  return { element: null, remaining: 0, triggers: 0, lastReaction: null };
}
