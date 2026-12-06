/**
 * P2 · 站内空间化的「决策闭环」。
 *
 * 现状：站内终端已在空间里（走到任务板才能接单、走到货架才能交易），
 * 但「站内选择」与「下一趟飞什么」是断的 —— 接了 escort 合同，出击仍是玩家自己随便选预设。
 *
 * 本内核把两者接成闭环：
 * - 合同种类 → 任务预设：escort→护送 / purge→猎杀 / delivery→打捞。
 * - 在任务板接的单自动成为「本趟挂单」，离港即按挂单航线出击，交付后结算。
 * - 走到不同终端 / 接不同单，直接决定下一趟的敌人编成与目标，让「建筑内」真正参与玩法。
 *
 * 纯逻辑、确定性、可单测；用字符串字面量避免 core 依赖 game 层的 MissionPreset 类型。
 */
import type { ContractDef, ContractKind } from './StationSystem';

/** 与 game/CombatBootstrap 的 MissionPreset 对齐的字符串（不 import，避免反向依赖）。 */
export type DispatchPreset = 'salvage' | 'assault' | 'hunt' | 'survive' | 'defense' | 'escort';

/** 合同种类 → 出击航线（任务预设）。 */
export const CONTRACT_ROUTE: Readonly<Record<ContractKind, DispatchPreset>> = {
  escort: 'escort',
  purge: 'hunt',
  delivery: 'salvage',
};

/** 各航线的本地化播报 key（离港时 HUD 显示「本趟航线 · XXX」）。 */
export const ROUTE_BRIEF_KEY: Readonly<Record<DispatchPreset, string>> = {
  escort: 'station.route.escort',
  hunt: 'station.route.hunt',
  salvage: 'station.route.salvage',
  assault: 'station.route.assault',
  survive: 'station.route.survive',
  defense: 'station.route.defense',
};

export interface DispatchBrief {
  readonly contractId: string;
  readonly kind: ContractKind;
  readonly preset: DispatchPreset;
  readonly briefingKey: string;
  /** 目标提示：这趟为什么去（用于出击前的一句话说明）。 */
  readonly objectiveKey: string;
}

/** 由一份合同推导本趟出击简报。 */
export function briefForContract(contract: ContractDef): DispatchBrief {
  const preset = CONTRACT_ROUTE[contract.kind];
  return {
    contractId: contract.id,
    kind: contract.kind,
    preset,
    briefingKey: ROUTE_BRIEF_KEY[preset],
    objectiveKey: `station.contract.${contract.kind}.objective`,
  };
}

/**
 * 「当前挂单」：站内接单后记录，离港时消费。
 * 只存合同 id，实际定义从 StationSystem 查，避免存档里塞重复数据、兼容老存档。
 */
export interface DispatchState {
  readonly activeContractId: string | null;
  readonly lastPreset: DispatchPreset | null;
  readonly dispatches: number;
}

export const EMPTY_DISPATCH_STATE: DispatchState = {
  activeContractId: null,
  lastPreset: null,
  dispatches: 0,
};

export function parseDispatchState(raw: string | null): DispatchState {
  if (!raw) return EMPTY_DISPATCH_STATE;
  try {
    const parsed = JSON.parse(raw) as Partial<DispatchState>;
    const valid = new Set<string>(['salvage', 'assault', 'hunt', 'survive', 'defense', 'escort']);
    const preset = parsed.lastPreset;
    return {
      activeContractId: typeof parsed.activeContractId === 'string' ? parsed.activeContractId : null,
      lastPreset: preset && valid.has(preset) ? preset : null,
      dispatches: Math.max(0, Math.floor(typeof parsed.dispatches === 'number' && Number.isFinite(parsed.dispatches) ? parsed.dispatches : 0)),
    };
  } catch (_) {
    return EMPTY_DISPATCH_STATE;
  }
}

/** 在任务板接单：设为当前挂单。 */
export function setActiveContract(state: DispatchState, contractId: string): DispatchState {
  return { ...state, activeContractId: contractId };
}

/**
 * 离港消费挂单：返回本趟预设并清空挂单（一趟只能挂一单，避免重复出击同一单）。
 * 没有挂单时返回 null，交给上层沿用玩家手动选择。
 */
export function consumeDispatch(state: DispatchState): { state: DispatchState; brief: DispatchBrief | null } {
  if (!state.activeContractId) return { state, brief: null };
  return {
    state: {
      activeContractId: null,
      lastPreset: null,
      dispatches: state.dispatches + 1,
    },
    brief: null, // 具体 brief 需上层按 id 从合同表查；这里只负责消费状态。
  };
}

/** 记住上一趟实际飞的航线，供站内「航线记录」展示。 */
export function recordPreset(state: DispatchState, preset: DispatchPreset): DispatchState {
  return { ...state, lastPreset: preset };
}
