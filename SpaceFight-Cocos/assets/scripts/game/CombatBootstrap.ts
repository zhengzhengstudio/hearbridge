import {
  _decorator,
  Camera,
  Color,
  Component,
  CurveRange,
  director,
  DirectionalLight,
  Vec4,
  game,
  GradientRange,
  Material,
  MeshRenderer,
  Node,
  ParticleSystem,
  Quat,
  SphereLight,
  sys,
  tween,
  primitives,
  utils,
  Vec3,
  view,
} from 'cc';
import { AIM_CONVERGENCE_DISTANCE, computeAimRay } from '../core/AimConvergence';
import { installNativeErrorHooks, nativeTrace } from '../platform/NativeDiagnostics';
import { hasQueryParam } from '../platform/UrlQuery';
import {
  appendRunLog,
  finishRunLog,
  installRunLogErrorHooks,
  startRunLog,
  type RunLogStorage,
} from '../platform/RunLog';
import {
  CombatSimulation,
  PRIMARY_OUTPOST_POSITION,
  type CombatSnapshot,
  type MissionDefinition,
  type OutpostService,
} from '../core/CombatSimulation';
import { neutralFlightCommand } from '../core/FlightCommand';
import type { FlightCommand } from '../core/FlightCommand';
import { WingmanPresenter } from './WingmanPresenter';
import {
  reconcileSharedLoot,
  createCoopLootLedger,
  type CoopLootLedger,
  type RemotePresenceLike,
} from '../core/CoopSharedLoot';
import { computeSortieReadiness, readinessSummary } from '../core/SortieReadiness';
import { bountyLoss, bountyPayout, gradeSortie } from '../core/PilotCareer';
import {
  clearBountyStake,
  readBountyStake,
  recordSortie,
  setBountyStake,
} from '../core/PilotCareerStore';
import { COMBAT_FEEL, PLAYER_HIT_TUNING } from '../core/FlightTuning';
import { BOOST_FEEL_TUNING } from '../core/BoostFeel';
import { resolveLoadout } from '../core/WeaponCatalog';
import type { CombatLoadout } from '../core/WeaponCatalog';
import { awardStarportTickets, grantTickets, loadEconomy, spendStarportTickets } from '../core/PlayerEconomy';
import {
  StationSystem,
  TRADE_GOODS,
  FACILITIES,
} from '../core/StationSystem';
import { CONTRACT_ROUTE, type DispatchPreset } from '../core/StationDispatch';
import {
  StationWalkSystem,
  walkFrameTime, viewRelativeMove, walkCameraPose,
  STATION_WALK_START,
  STATION_WALK_BOUNDS,
  STATION_WALK_TERMINALS,
  STATION_WALK_CORES,
  STATION_WALK_PATROL,
  type WalkTarget,
} from '../core/StationWalkSystem';
import { BrowserInputBridge } from '../input/BrowserInputBridge';
import { CocosInputBridge, NATIVE_SAFE_INSETS } from '../input/CocosInputBridge';
import { CocosGamepadBridge } from '../input/CocosGamepadBridge';
import { DesktopFlightInput } from '../input/DesktopFlightInput';
import {
  DEFAULT_GAMEPAD_CALIBRATION,
  GamepadFlightInput,
  normalizeGamepadCalibration,
} from '../input/GamepadFlightInput';
import { InputRouter } from '../input/InputRouter';
import {
  DEFAULT_INPUT_SETTINGS,
  loadInputSettings,
  saveInputSettings,
  type InputSettings,
} from '../input/InputSettings';
import { TouchFlightInput } from '../input/TouchFlightInput';
import {
  resolveGraphicsDecision,
  resolveRuntimePlatform,
  type CapabilityInput,
  type GraphicsSimulationState,
} from '../performance/CapabilityPolicy';
import {
  graphicsAdviceChannel,
  type GraphicsAdviceAction,
} from '../performance/GraphicsAdviceChannel';
import {
  GRAPHICS_PROFILES,
  resolveRenderScale,
  type GraphicsProfile,
  type GraphicsTier,
} from '../performance/GraphicsProfile';
import { resolveViewportLayout } from '../performance/DeviceFormFactor';
import type { DeviceFormFactor } from '../performance/DeviceFormFactor';
import { bootstrapPlatformBridge, dismissNativeLaunchScreen } from '../platform/PlatformBootstrap';
import type { DeviceSnapshot, PlatformBridge, PlatformName } from '../platform/PlatformBridge';
import {
  CoopPresenceBuffer,
  activeCoopTransport,
  type CoopMessage,
  type CoopPresence,
} from '../core/CoopNetwork';
import { CombatFeedbackPresenter } from './CombatFeedbackPresenter';
import { CombatVisuals } from './CombatVisuals';
import { ProjectilePresenter } from './ProjectilePresenter';
import { ShipPresenter } from './ShipPresenter';
import { WorldStreamer } from './WorldStreamer';
import { createWorldStreamProfile } from './WorldStreamProfile';
import {
  NativeCombatHud,
  type CoopHudBridge,
  type CoopHudState,
  type NativeHudActions,
  type StationHudBridge,
  type StationServiceId,
} from './NativeCombatHud';
import { GameAudio } from './GameAudio';
import { LootPresenter } from './LootPresenter';
import { WsCoopSession } from '../platform/WsCoopSession';

const { ccclass } = _decorator;

const GRAPHICS_PROMPT_PREFERENCE_KEY = 'spacefight.graphics.prompt.v1';
const GAMEPAD_CALIBRATION_KEY = 'spacefight.gamepad.v1';
// 站内自由转视角速率：与飞行 look 轴同语义（command.yaw/pitch 是归一化轴值），
// 乘 dt 积分。yaw 稍慢于战斗转向，避免舱内近距离转得发晕。
const WALK_LOOK_YAW_RATE = Math.PI * 2.6;
const WALK_LOOK_PITCH_RATE = Math.PI * 1.5;
const WALK_PITCH_LIMIT = 0.42;
const CAPABILITY_TIMEOUT_MS = 1200;

/** 运行日志存储：原生与网页都走 sys.localStorage，取不到时静默跳过，绝不影响启动。 */
function runLogStorage(): RunLogStorage | null {
  try {
    const storage = sys.localStorage as unknown as RunLogStorage;
    return storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function'
      ? storage : null;
  } catch {
    return null;
  }
}

function logStage(message: string, detail?: string): void {
  const storage = runLogStorage();
  if (storage) appendRunLog(storage, message, detail);
}

const UNKNOWN_DEVICE: DeviceSnapshot = {
  memoryGB: null,
  availableMemoryGB: null,
  lowRamDevice: null,
  emulator: null,
  logicalCores: null,
  gpuRenderer: null,
  viewportWidth: 0,
  viewportHeight: 0,
  pixelRatio: 1,
};

export type MissionPreset = 'salvage' | 'assault' | 'hunt' | 'survive' | 'defense' | 'escort' | 'tutorial';

/** 新手关四步：顺序不限，按「已完成条件数」推进，避免玩家先捡货后打靶被卡住。 */
const TUTORIAL_STEP_KEYS = [
  'tutorial.move', 'tutorial.target', 'tutorial.pickup', 'tutorial.return',
] as const;

/**
 * 六个任务预设的**玩法循环各不相同**（此前只有三个，且三者都是「打够 N 个敌人」，
 * 换汤不换药，打完就没事了）：
 * - salvage 采集：必须装满货舱再清场，逼玩家在贪战与带货之间取舍
 * - assault 歼灭：经典推进，熟悉者优先上手
 * - hunt    猎杀：只有击落精英才推进，杂兵无限补，逼出「优先处理威胁」的决策
 * - survive 存活：撑够时间即可，敌人持续增援，给玩家喘息与「苟住也是策略」的选项
 * - defense 守点：守住空间站，敌人靠近核心就掉进度，**逼玩家留在原地**而不是往前冲
 * - escort  护送：带一具运输船，挨打或被甩开都掉进度，逼玩家在清场与护送之间取舍
 */
const MISSION_PRESETS: Readonly<Record<MissionPreset, MissionDefinition>> = {
  // 新手教学：单架低血靶机 + 三箱不同类别物资，走完「移动 / 开火 / 回收 / 返航结算」
  // 正好演示一次完整的星港券闭环。可从设置里反复进入，不影响正式任务。
  tutorial: {
    id: 'first-flight-drill',
    seed: 1101,
    primaryEvent: 'intercept',
    enemies: [
      { id: 'drill-target-alpha', kind: 'scout', position: { x: 8, y: 2, z: -52 }, health: 24 },
    ],
    pickups: [
      { id: 'drill-currency', kind: 'energy', position: { x: 6, y: 0, z: -12 }, value: 20 },
      { id: 'drill-material', kind: 'scrap', position: { x: -10, y: 1, z: -28 }, value: 25 },
      { id: 'drill-loot', kind: 'loot', position: { x: 4, y: -1, z: -38 }, value: 30 },
    ],
    objective: { type: 'eliminate', requiredKills: 1 },
  },
  salvage: {
    id: 'shattered-lane-expedition',
    seed: 1337,
    primaryEvent: 'intercept',
    enemies: [
      {
        id: 'scout-alpha',
        kind: 'scout',
        position: { x: 18, y: 4, z: -92 },
        health: 42,
      },
      {
        id: 'suppressor-beta',
        kind: 'suppressor',
        position: { x: -34, y: -3, z: -118 },
        health: 54,
      },
      {
        id: 'bomber-gamma',
        kind: 'bomber',
        position: { x: 42, y: 9, z: -146 },
        health: 68,
      },
    ],
    pickups: [
      {
        id: 'energy-cache-alpha',
        kind: 'energy',
        position: { x: 14, y: 0, z: 8 },
        value: 25,
      },
      // 采集目标需要场上有足够战利品可捡，否则目标从一开始就不可能完成
      { id: 'salvage-cache-bravo', kind: 'loot', position: { x: -18, y: 2, z: -58 }, value: 32 },
      { id: 'salvage-cache-charlie', kind: 'loot', position: { x: 26, y: -3, z: -84 }, value: 28 },
      { id: 'salvage-cache-delta', kind: 'loot', position: { x: -8, y: 4, z: -104 }, value: 30 },
      // 维修包与护盾包：让「贪战」与「保命」成为可选项
      { id: 'salvage-repair', kind: 'repair', position: { x: 30, y: 1, z: -120 }, value: 28 },
      { id: 'salvage-shield', kind: 'shield', position: { x: -32, y: -2, z: -66 }, value: 34 },
      // 新补给：让货舱五类与四档稀有度在一趟打捞里就能见到。
      { id: 'salvage-credit', kind: 'credit', position: { x: 14, y: -4, z: -76 }, value: 26 },
      { id: 'salvage-relic', kind: 'relic', position: { x: -24, y: 3, z: -116 }, value: 58 },
    ],
    objective: { type: 'collect', requiredKills: 3, cargoRatio: 0.55 },
  },
  assault: {
    id: 'relay-breach',
    seed: 2407,
    primaryEvent: 'breach',
    enemies: [
      { id: 'guard-alpha', kind: 'suppressor', position: { x: -30, y: 5, z: -82 }, health: 58 },
      { id: 'guard-beta', kind: 'scout', position: { x: 28, y: -4, z: -96 }, health: 46 },
      { id: 'gunship-delta', kind: 'gunship', position: { x: 4, y: 10, z: -136 }, health: 88 },
      { id: 'bomber-epsilon', kind: 'bomber', position: { x: 46, y: 2, z: -158 }, health: 74 },
    ],
    pickups: [
      { id: 'relay-scrap', kind: 'scrap', position: { x: -12, y: 0, z: -48 }, value: 38 },
      { id: 'relay-energy', kind: 'energy', position: { x: 22, y: 2, z: -70 }, value: 28 },
      { id: 'relay-alloy', kind: 'alloy', position: { x: -26, y: 3, z: -92 }, value: 44 },
    ],
    objective: { type: 'eliminate', requiredKills: 4 },
  },
  hunt: {
    id: 'black-signal-hunt',
    seed: 9413,
    primaryEvent: 'hunt',
    enemies: [
      { id: 'hunter-escort-alpha', kind: 'scout', position: { x: -42, y: 6, z: -108 }, health: 50 },
      { id: 'hunter-escort-beta', kind: 'suppressor', position: { x: 38, y: -5, z: -124 }, health: 62 },
      { id: 'black-signal-ace', kind: 'boss', position: { x: 0, y: 14, z: -176 }, health: 180 },
    ],
    pickups: [
      { id: 'ace-data-core', kind: 'data', position: { x: 0, y: 4, z: -132 }, value: 64 },
      { id: 'ace-epic-core', kind: 'core', position: { x: 12, y: 8, z: -158 }, value: 92 },
    ],
    // 猎杀目标：progress 只认精英击落，escort 打的再多也不涨
    objective: { type: 'hunt', requiredKills: 4, eliteKind: 'gunship' },
  },
  survive: {
    id: 'silent-drift-holdout',
    seed: 3151,
    primaryEvent: 'intercept',
    enemies: [
      { id: 'holdout-scout', kind: 'scout', position: { x: 24, y: 5, z: -96 }, health: 40 },
      { id: 'holdout-suppressor', kind: 'suppressor', position: { x: -28, y: -4, z: -110 }, health: 56 },
    ],
    pickups: [
      { id: 'holdout-energy', kind: 'energy', position: { x: 12, y: 0, z: 6 }, value: 30 },
      { id: 'holdout-repair', kind: 'repair', position: { x: -16, y: 2, z: -74 }, value: 28 },
      { id: 'holdout-shield', kind: 'shield', position: { x: 20, y: -2, z: -88 }, value: 34 },
    ],
    // 存活目标：撑够 60 秒，敌人持续增援，不要求清场
    objective: { type: 'survive', surviveSeconds: 60 },
  },
  defense: {
    id: 'outpost-siege-guard',
    seed: 5279,
    primaryEvent: 'breach',
    enemies: [
      { id: 'siege-raider', kind: 'fighter', position: { x: -36, y: 6, z: -104 }, health: 52 },
      { id: 'siege-gunship', kind: 'gunship', position: { x: 38, y: -5, z: -128 }, health: 90 },
      { id: 'siege-bomber', kind: 'bomber', position: { x: 4, y: 10, z: -150 }, health: 76 },
    ],
    pickups: [
      { id: 'siege-repair', kind: 'repair', position: { x: 34, y: 1, z: -96 }, value: 28 },
      { id: 'siege-shield', kind: 'shield', position: { x: -30, y: -3, z: -100 }, value: 34 },
    ],
    // 守点目标：核心就是空间站，敌人靠近就掉进度
    objective: {
      type: 'defense',
      surviveSeconds: 60,
      defensePoint: { x: 22, y: -6, z: -72 },
      defenseRadius: 40,
    },
  },
  escort: {
    id: 'convoy-escort-run',
    seed: 8191,
    primaryEvent: 'intercept',
    enemies: [
      { id: 'raider-alpha', kind: 'scout', position: { x: -22, y: 4, z: -88 }, health: 44 },
      { id: 'raider-beta', kind: 'fighter', position: { x: 26, y: -3, z: -104 }, health: 56 },
      { id: 'raider-gunship', kind: 'gunship', position: { x: -8, y: 9, z: -142 }, health: 92 },
    ],
    pickups: [
      { id: 'convoy-energy', kind: 'energy', position: { x: 10, y: 0, z: 4 }, value: 30 },
      { id: 'convoy-repair', kind: 'repair', position: { x: -14, y: 2, z: -70 }, value: 28 },
    ],
    // 护送目标：运输船跟着玩家走，它挨打或被甩开都掉进度
    objective: {
      type: 'escort',
      surviveSeconds: 60,
      escortStart: { x: 10, y: 1, z: -14 },
      escortFollowDistance: 46,
    },
  },
};

const MISSION_PRESET_IDS: readonly MissionPreset[] = [
  'salvage', 'assault', 'hunt', 'survive', 'defense', 'escort', 'tutorial',
];

function readBrowserMissionPreset(): MissionPreset {
  const preset = browserDataset()?.missionPreset;
  return MISSION_PRESET_IDS.includes(preset as MissionPreset)
    ? (preset as MissionPreset)
    : 'salvage';
}

function constantCurve(value: number): CurveRange {
  const curve = new CurveRange();
  curve.mode = CurveRange.Mode.Constant;
  curve.constant = value;
  return curve;
}

function constantColor(value: Color): GradientRange {
  const gradient = new GradientRange();
  gradient.mode = GradientRange.Mode.Color;
  gradient.color = value;
  return gradient;
}

function cockpitMaterial(color: Color): Material | null {
  try {
    const material = new Material();
    material.initialize({ effectName: 'builtin-unlit' });
    material.setProperty('mainColor', color);
    return material;
  } catch (error) {
    console.warn('[SpaceFight cockpit] unlit material unavailable', error);
    return null;
  }
}

function browserDataset(): DOMStringMap | undefined {
  if (sys.isNative || typeof document === 'undefined') return undefined;
  return document.body?.dataset;
}

function dispatchBrowserEvent(name: string, detail?: unknown): void {
  if (sys.isNative || typeof window === 'undefined' || typeof CustomEvent === 'undefined') return;
  window.dispatchEvent(new CustomEvent(name, detail === undefined ? undefined : { detail }));
}

function readBrowserLoadout(): CombatLoadout | undefined {
  const dataset = browserDataset();
  if (!dataset) return undefined;
  const {
    loadoutShip,
    loadoutWeapon,
    loadoutSecondary,
    loadoutDevice,
    loadoutCore,
    loadoutEngine,
    loadoutShield,
    loadoutUtility,
    loadoutBoost,
    loadoutSkin,
  } = dataset;
  if (!loadoutWeapon || !loadoutDevice || !loadoutCore) return undefined;
  return {
    ship: loadoutShip,
    weapon: loadoutWeapon,
    device: loadoutDevice,
    core: loadoutCore,
    secondary: loadoutSecondary,
    engine: loadoutEngine,
    shield: loadoutShield,
    utility: loadoutUtility,
    boost: loadoutBoost,
    skin: loadoutSkin,
  } as CombatLoadout;
}

function prefersTouchControls(): boolean {
  if (sys.isNative) return sys.isMobile;
  return typeof window !== 'undefined' && (
    window.matchMedia('(pointer: coarse)').matches
    || window.navigator.maxTouchPoints > 0
    || (
      window.innerWidth <= 900
      && window.innerHeight <= 540
      && window.innerWidth > window.innerHeight
    )
  );
}

function requestedGraphicsTier(): GraphicsTier | undefined {
  const tier = browserDataset()?.graphicsTier;
  return tier === 'low' || tier === 'high' ? tier : undefined;
}

function benchmarkFrameMs(): number | null {
  const value = Number(browserDataset()?.graphicsBenchmarkFrameMs);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function runtimePlatform(): PlatformName | null {
  const candidate = (globalThis as unknown as {
    __SPACEFIGHT_PLATFORM__?: unknown;
  }).__SPACEFIGHT_PLATFORM__;
  return resolveRuntimePlatform(candidate, sys) || null;
}

function browserStorage(): Storage | undefined {
  return typeof localStorage === 'undefined' ? undefined : localStorage;
}

export class CombatBootstrap extends Component {
  private readonly stationSystem: StationSystem | null = this.createStationSystem();
  private simulation = this.createSimulation();
  private snapshot: CombatSnapshot = this.simulation.step({}, 0);
  private shipPresenter: ShipPresenter | null = null;
  /** 联机僚机渲染器：让 coopRemote 真正可见，而不是只存不用。 */
  private wingmanPresenter: WingmanPresenter | null = null;
  private projectilePresenter: ProjectilePresenter | null = null;
  private combatFeedbackPresenter: CombatFeedbackPresenter | null = null;
  /** 贴图视觉层：星空 / 火球 / 炮口火光 / 命中火花 */
  private combatVisuals: CombatVisuals | null = null;
  private lootPresenter: LootPresenter | null = null;
  private gameAudio: GameAudio | null = null;
  private worldStreamer: WorldStreamer | null = null;
  private cameraNode: Node | null = null;
  private cockpitInterior: Node | null = null;
  private speedParticles: ParticleSystem | null = null;
  private damageLight: SphereLight | null = null;
  private keyLight: DirectionalLight | null = null;
  private worldRoot: Node | null = null;
  private platform: PlatformBridge | null = null;
  private graphicsTier: GraphicsTier = 'high';
  private graphicsProfile: GraphicsProfile = GRAPHICS_PROFILES.high;
  /** 当前设备形态；网页端由 shell 连续派发，原生端首帧自行推断。 */
  private viewportFormFactor: DeviceFormFactor | null = null;
  private graphicsPrepared = false;
  private initialized = false;
  private pausedByLaunchGate = false;
  private inputRouter: InputRouter | null = null;
  private browserInput: BrowserInputBridge | null = null;
  private cocosInput: CocosInputBridge | null = null;
  private gamepadInput: GamepadFlightInput | null = null;
  /** 桌面输入源：需要每帧同步战斗阶段，供决策阶段按键复用。 */
  private desktopInput: DesktopFlightInput | null = null;
  private gamepadBridge: CocosGamepadBridge | null = null;
  private nativeHud: NativeCombatHud | null = null;
  private nativeInputSettings: InputSettings = { ...DEFAULT_INPUT_SETTINGS };
  private browserEventsAttached = false;
  private hudDispatchElapsed = 0;
  private pendingBrowserCombatEvents: CombatSnapshot['combatEvents'] = [];
  private togglePauseRequested = false;
  private browserPauseRequested = false;
  private browserDockRequested = false;
  private browserDockLoadout: CombatLoadout | undefined;
  private dockedAtOutpost = false;
  /** 本趟是否挂了高危悬赏（出击时读押金，返航/失败时结算）。 */
  private bountyActive = false;
  /** 失败远征是否已结算过（防止每帧重复扣押金/重复计入生涯）。 */
  private defeatSettled = false;
  private pendingCalibrationShield = 0;
  /** 站内玩法系统：任务板 / 交易 / 设施 / 校准改装，存档与经济端口在此注入。 */
  private readonly stationBridge: StationHudBridge | null = this.stationSystem
    ? this.createStationBridge(this.stationSystem)
    : null;
  /** 站内 3D 自由行走：摇杆驱动化身在舱内飞，靠近终端按开火键交互，顺路收集能量核心。 */
  private readonly stationWalk = new StationWalkSystem();
  /** 行走化身所在节点（挂在前哨站内场景里，随 StationInterior 一起移动）。 */
  private walkAvatar: Node | null = null;
  private walkAvatarGlow: Node | null = null;
  private walkFreightBox: Node | null = null;
  /** 五个能量核心的可视节点，收集后隐藏。 */
  private readonly walkCoreNodes = new Map<number, Node>();
  /** 三个限时巡检信标的可视节点，按序点亮。 */
  private readonly walkPatrolNodes = new Map<number, Node>();
  private walkPatrolIdle: Material | null = null;
  private walkPatrolActive: Material | null = null;
  /** 终端指示光柱，靠近时点亮。 */
  private readonly walkTerminalNodes = new Map<WalkTarget, Node>();
  private walkTerminalIdle: Material | null = null;
  private walkTerminalActive: Material | null = null;
  private walkInterior: Node | null = null;
  private walkAnimationTime = 0;
  private readonly walkBankRotation = new Quat();
  private walkNotice = '';
  private walkNoticeTime = 0;
  private mechanicRecoveryPending = false;
  private walkBonusPaid = false;
  private walkActive = false;
  private walkOrigin: Vec3 | null = null;
  private walkSyncElapsed = 0;
  /** 机头朝向（跟随最后一次移动方向），无输入时保持。 */
  private walkFacingX = 0;
  private walkFacingZ = -1;
  /**
   * 站内相机机位：0=第三人称跟随、1=高角度俯视、2=驾驶舱第一人称。
   * 用「视角」键（cameraToggle）边沿循环切换；每帧 updateWalkCamera 只重算当前机位，
   * 不再把镜头硬锁死在单一跟随位，玩家在站内也能转视角。
   */
  private walkCameraMode = 0;
  /**
   * 站内自由视角偏航（弧度）。与「机头朝向 walkFacing」解耦：
   * yaw/pitch 来自鼠标/右摇杆/触屏滑动，站着不动也能原地环顾四周；
   * yaw=0 面向 -z。此前只认移动方向，停下来镜头就锁死一个角度。
   */
  private walkViewYaw = 0;
  private walkViewPitch = 0;
  /** HUD 行走桥接：只读当前状态，HUD 不持有 StationWalkSystem。 */
  private readonly walkBridge: import('../game/NativeCombatHud').WalkHudBridge = {
    isWalking: () => this.walkActive,
    nearLabel: () => this.walkNearLabel(),
    terminalRows: () => this.walkTerminalRows(),
  };
  /**
   * 返航闩锁：轻点一次「返航」即开始返航并持续到完成，不再要求一直按住。
   * 之前必须按住 2.4s 且挨打会重置进度，在碎石/敌机连续擦碰时进度被永久冻结，
   * 表现为「返航没反应、没有动画、进不了前哨」。主动开火/加速/推进下一波会取消返航。
   */
  private returnLatched = false;
  private currentMissionPreset: MissionPreset = readBrowserMissionPreset();
  private tutorialActive = false;
  private tutorialStep = 0;
  private tutorialStartPosition: { x: number; y: number; z: number } | null = null;
  private previousHealth = this.snapshot.player.health + this.snapshot.player.shield;
  private readonly touchOptimized = prefersTouchControls();

  // Reactive camera feel: recoil punch on firing, shake on impact damage.
  private recoilOffset = new Vec3();
  private recoilElapsed = 1;
  private recoilDuration = 1;
  private recoilDirection = new Vec3();
  private shakeOffset = new Vec3();
  private shakeElapsed = 1;
  private shakeDuration = 1;
  private shakeStrength = 0;
  private hitStopElapsed = 0;
  private hitStopRemaining = 0;
  /**
   * 玩家视觉宽限计时（毫秒）。战斗开始后用仿真时间累计；若玩家模型在宽限内仍未就绪，
   * 则退化为 fallback 机体继续推进，避免原生端模型加载失败/超时导致战斗被永久冻结。
   */
  private combatVisualWaitMs = 0;
  /** FOV 冲击（度）：开火 / 受击 / 击毁时短暂推近，给命中一点「顶」的感觉 */
  private fovPunch = 0;
  private lastCameraEventId = 0;
  private coopPresenceBuffer = new CoopPresenceBuffer();
  private coopSeq = 0;
  private coopStreamElapsed = 0;
  private coopRemote: CoopPresence | null = null;
  /** 本帧输入命令缓存：联机 presence 要用真实开火/推进状态，不能写死 false。 */
  private coopCommand: FlightCommand | null = null;
  /** 联机共享战利品账本：远端真实击杀分数折算的本端协同补给，幂等防刷。 */
  private coopLootLedger: CoopLootLedger = createCoopLootLedger();
  private coopSupportValue = 0;
  private coopSignalHandler: ((message: CoopMessage) => void) | null = null;
  /** 记录上一次绑定过 onMessage 的 transport：换连接必须重新绑定，否则第二局收不到 presence。 */
  private lastCoopTransport: ReturnType<typeof activeCoopTransport> = null;
  private coopSession: WsCoopSession | null = null;
  /** 联机邀请码 / 应答码，供 HUD 显示与「复制邀请码」使用。 */
  private coopCode = '';
  /** 当前联机对手的显示名（HUD 展示用）。 */
  private coopPeerName = '';
  /**
   * 联机入口桥：统一 WebSocket 中继，全端（Android / HarmonyOS / web / 桌面）可用，
   * 不再依赖 WebRTC / 网页壳 / DOM 事件。host 生成房间码，join 接收房间码
   * （HUD 输入框传入，web 端缺输入框时回退到 prompt）。
   */
  private readonly coopBridge: CoopHudBridge = {
    available: true,
    host: () => this.startCoopHost(),
    join: (code?: string) => {
      if (code && code.trim()) this.startCoopJoinWithCode(code.trim().toUpperCase());
      else this.startCoopJoin();
    },
    close: () => this.coopSession?.close(),
    copyCode: () => {
      if (typeof navigator !== 'undefined' && (navigator as Navigator).clipboard?.writeText) {
        void (navigator as Navigator).clipboard.writeText(this.coopCode);
      }
    },
  };
  /** 前哨服务 / 返回主页 / 联机入口统一从这里接进 native HUD。 */
  private readonly hudActions: NativeHudActions = {
    onReturnHome: () => this.returnHome(),
    onStationService: (service) => this.applyStationService(service),
    onStartTutorial: () => this.startTutorial(),
    coop: this.coopBridge,
    station: this.stationBridge ?? undefined,
    walk: this.walkBridge,
    onEnterWalk: () => this.enterStationWalk(),
  };

  protected onLoad(): void {
    const storage = runLogStorage();
    if (storage) {
      startRunLog(storage, { platform: sys.isNative ? '本机客户端' : '网页版' });
      installRunLogErrorHooks(storage);
    }
    console.info('[SpaceFight boot] scene loaded');
    nativeTrace('boot: scene loaded');
    logStage('场景已载入');
    this.initializePlatformRuntime();
    if (sys.isNative) {
      try {
        this.initializeCocosInput();
      } catch (error: unknown) {
        console.error('[SpaceFight boot] native input unavailable; startup will retry before combat', error);
        this.cocosInput = null;
        this.inputRouter = null;
      }
    } else {
      this.initializeBrowserRuntime();
    }
  }

  protected start(): void {
    console.info('[SpaceFight boot] combat bootstrap starting');
    nativeTrace('boot: combat bootstrap starting');
    if (!sys.isNative) this.initializeBrowserRuntime();
    void this.initialize().catch((error: unknown) => {
      console.error('SpaceFight combat initialization failed', error);
      logStage('初始化失败', error instanceof Error ? error.message : '未知错误');
      this.nativeHud?.showBootError(error instanceof Error ? error.message : 'unknown error');
      dispatchBrowserEvent('spacefight:engine-error');
    });
  }

  private initializeBrowserRuntime(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    const launchGate = document.getElementById('LaunchGate');
    if (!launchGate) {
      return;
    }
    this.pausedByLaunchGate = browserDataset()?.playing !== 'true';
    if (!this.browserEventsAttached) {
      window.addEventListener('spacefight:fullscreen-enter', this.handleFullscreenEnter);
      window.addEventListener('spacefight:fullscreen-exit', this.handleFullscreenExit);
      // 网页覆盖层的"离港"按钮触发，与游戏内离港逻辑统一走 leaveOutpost。
      window.addEventListener('spacefight:outpost-exit', this.handleOutpostExit);
      window.addEventListener('spacefight:mechanic-briefing', this.acceptMechanicRecovery);
      window.addEventListener('spacefight:toggle-pause', this.handleTogglePause);
      window.addEventListener('spacefight:pause', this.handleBrowserPause);
      window.addEventListener('spacefight:dock-request', this.handleBrowserDock);
      window.addEventListener('spacefight:loadout-change', this.handleLoadoutChange);
      window.addEventListener('spacefight:mission-change', this.handleMissionChange);
      window.addEventListener('spacefight:restart', this.handleRestart);
      window.addEventListener('spacefight:bounty-order', this.handleBountyOrder);
      window.addEventListener('spacefight:graphics-tier', this.handleGraphicsTier);
      window.addEventListener('spacefight:viewport-layout', this.handleViewportLayout);
      window.addEventListener('spacefight:input-settings', this.handleInputSettings);
      window.addEventListener('spacefight:gamepad-calibration', this.handleInputSettings);
      window.addEventListener('spacefight:graphics-advice-action', this.handleGraphicsAdviceAction);
      this.browserEventsAttached = true;
    }
    this.initializeBrowserInput();
  }

  protected update(deltaTime: number): void {
    this.cocosInput?.refreshInteractionState();
    // 暂停/恢复必须最先处理：任意覆盖面板打开时下面的闸门会直接 return，
    // 旧版把 togglePauseRequested 的消费放在 return 之后，导致暂停后「继续战斗」
    // 永远消费不到、仿真永不推进 —— 游戏彻底冻死。这里绕过闸门直接翻转仿真暂停。
    if (this.togglePauseRequested || this.browserPauseRequested) {
      const paused = this.browserPauseRequested || !this.snapshot.paused;
      this.togglePauseRequested = false;
      this.browserPauseRequested = false;
      if (this.initialized) {
        this.inputRouter?.releaseAll();
        this.snapshot = this.simulation.setPaused(paused);
        this.dispatchCombatState(0, true);
      }
      return;
    }
    if (
      this.pausedByLaunchGate
      || browserDataset()?.orientationBlocked === 'true'
      || !this.initialized
      || !this.shipPresenter
      || this.nativeHud?.isLoadoutOpen()
    ) {
      return;
    }

    // 站内 3D 自由行走：消费摇杆驱动化身，冻结战斗仿真。
    // 靠近终端弹出的 2D 面板打开时暂停行走（等价战斗里打开面板冻结仿真）。
    if (this.walkActive) {
      this.updateStationWalk(deltaTime, this.nativeHud?.isStationOpen() === true);
      return;
    }

    // 玩家视觉宽限：模型未在宽限内加载成功时，退化为 fallback 机体后继续推进。
    // 否则原生端一旦玩家模型加载失败/超时，仿真会被 isPlayerVisualReady 闸门永久冻住
    // （表现为「一点 Deploy 就定格、飞船和敌机都不动」）。
    const PLAYER_VISUAL_GRACE_MS = 5000;
    this.combatVisualWaitMs += deltaTime * 1000;
    if (!this.shipPresenter.isPlayerVisualReady()) {
      if (this.combatVisualWaitMs < PLAYER_VISUAL_GRACE_MS) {
        this.shipPresenter.sync(this.snapshot);
        return;
      }
      this.shipPresenter.ensureFallbackVisual();
    }

    const command = this.inputRouter?.consumeCommand() || neutralFlightCommand();
    this.coopCommand = command;
    const dockRequested = this.browserDockRequested;
    this.browserDockRequested = false;
    // 返航闩锁：点一下即持续返航（不必一直按住，松手也不会中断）。
    // 主动开火 / 加速 / 推进下一波视为「不返航了」，取消闩锁，避免误锁死。
    if (command.returnRequested) this.returnLatched = true;
    if (command.primaryFire || command.boost || command.advanceRequested) this.returnLatched = false;
    command.returnRequested = command.returnRequested || this.returnLatched;
    if (!this.snapshot.paused && this.snapshot.mission.status !== 'failed'
      && (command.returnRequested || dockRequested) && this.snapshot.navigation.canDock) {
      this.enterOutpost();
      return;
    }
    // 命中停顿：命中 / 破盾 / 击毁的瞬间把模拟冻结一小会儿（deltaTime 传 0 即不推进）。
    // 之前 hitStopRemaining 只被递减、从未用于暂停 —— 「打到了」完全没有实感。
    const frozen = this.hitStopRemaining > 0;
    this.snapshot = this.simulation.step(command, frozen ? 0 : deltaTime);
    // 把当前阶段回灌给输入层：决策阶段里空格/Enter 才是"继续深入"，
    // 其他阶段保持纯射击语义，避免改动主武器手感。
    this.desktopInput?.setSnapshotPhase(this.snapshot.expedition.phase);
    // 失败结算：远征失败也要计入生涯（断连胜、评级封顶 B），挂了悬赏则扣押金。
    // 只结算一次，receipt 幂等双保险。
    if (this.snapshot.mission.status === 'failed' && !this.defeatSettled) {
      this.settleDefeat();
    }
    // 已停靠时不要每帧重复入港：否则 serviceAtOutpost / 发券 / 事件会被反复触发。
    if (this.snapshot.mission.status === 'complete' && !this.dockedAtOutpost) {
      this.enterOutpost();
      return;
    }
    if (!sys.isNative && this.snapshot.combatEvents.length > 0) {
      this.pendingBrowserCombatEvents.push(...this.snapshot.combatEvents);
      this.pendingBrowserCombatEvents = this.pendingBrowserCombatEvents.slice(-24);
    }
    this.syncCoopNetwork(deltaTime);
    this.dispatchCombatFeedback(this.snapshot);
    this.triggerCameraFeel(this.snapshot, deltaTime);
    this.cocosInput?.refreshInteractionState();
    this.dispatchCombatState(deltaTime);
    this.shipPresenter.sync(this.snapshot);
    // 联机僚机：把远端 presence 驱动的可视机同步到场景（断线自动隐藏）。
    this.wingmanPresenter?.sync(this.coopRemote, deltaTime);
    this.projectilePresenter?.sync(this.snapshot);
    this.combatFeedbackPresenter?.sync(this.snapshot);
    this.combatVisuals?.sync(this.snapshot, deltaTime);
    this.lootPresenter?.sync(this.snapshot, deltaTime);
    this.gameAudio?.sync(this.snapshot);
    this.worldStreamer?.update(this.shipPresenter.player.worldPosition, deltaTime);
    this.updateCamera(this.snapshot);
    this.updateDamageFeedback(this.snapshot);
    if (this.speedParticles) {
      this.speedParticles.rateOverTime.constant = command.boost
        ? this.graphicsBoostParticleRate()
        : this.graphicsParticleRate();
    }
  }

  protected onDestroy(): void {
    const storage = runLogStorage();
    if (storage) finishRunLog(storage, 'normal', '正常退出');
    graphicsAdviceChannel.clear();
    this.cocosInput?.detach();
    this.cocosInput = null;
    this.gamepadBridge?.detach();
    this.gamepadBridge = null;
    this.gamepadInput = null;
    this.nativeHud?.destroy();
    this.nativeHud = null;
    this.gameAudio?.destroy();
    this.combatVisuals?.dispose();
    this.combatVisuals = null;
    this.gameAudio = null;
    // WorldStreamer 自建了材质与运行时网格，Cocos 不会随节点销毁自动释放。
    this.worldStreamer?.dispose();
    this.worldStreamer = null;
    if (typeof window === 'undefined') {
      this.inputRouter = null;
      return;
    }
    window.removeEventListener('spacefight:fullscreen-enter', this.handleFullscreenEnter);
    window.removeEventListener('spacefight:fullscreen-exit', this.handleFullscreenExit);
    window.removeEventListener('spacefight:outpost-exit', this.handleOutpostExit);
    window.removeEventListener('spacefight:mechanic-briefing', this.acceptMechanicRecovery);
    window.removeEventListener('spacefight:toggle-pause', this.handleTogglePause);
    window.removeEventListener('spacefight:pause', this.handleBrowserPause);
    window.removeEventListener('spacefight:dock-request', this.handleBrowserDock);
    window.removeEventListener('spacefight:loadout-change', this.handleLoadoutChange);
    window.removeEventListener('spacefight:mission-change', this.handleMissionChange);
    window.removeEventListener('spacefight:restart', this.handleRestart);
    window.removeEventListener('spacefight:bounty-order', this.handleBountyOrder);
    window.removeEventListener('spacefight:graphics-tier', this.handleGraphicsTier);
    window.removeEventListener('spacefight:viewport-layout', this.handleViewportLayout);
    window.removeEventListener('spacefight:input-settings', this.handleInputSettings);
    window.removeEventListener('spacefight:gamepad-calibration', this.handleInputSettings);
    window.removeEventListener('spacefight:graphics-advice-action', this.handleGraphicsAdviceAction);
    this.coopSession?.close();
    this.coopSession = null;
    this.browserEventsAttached = false;
    this.browserInput?.detach();
    this.browserInput = null;
    this.inputRouter = null;
  }

  private readonly handleFullscreenEnter = (): void => {
    this.leaveOutpost();
    this.pausedByLaunchGate = false;
    void this.shipPresenter?.enableHighQuality(this.graphicsTier).catch((error: unknown) => {
      console.warn('SpaceFight high-quality models remain unavailable', error);
    });
  };

  private readonly handleFullscreenExit = (): void => {
    this.pausedByLaunchGate = true;
    this.browserDockRequested = false;
    this.inputRouter?.releaseAll();
  };

  // 网页覆盖层的"离港"按钮通过派发该事件触发，统一走 leaveOutpost，
  // 与游戏内 R 键离港共用同一套逻辑（含 pausedByLaunchGate 复位）。
  private readonly handleOutpostExit = (): void => {
    this.leaveOutpost();
  };

  private readonly handleTogglePause = (): void => {
    this.togglePauseRequested = true;
  };

  private readonly handleBrowserPause = (): void => {
    if (!this.dockedAtOutpost) this.browserPauseRequested = true;
  };

  private readonly handleBrowserDock = (): void => {
    if (browserDataset()?.playing === 'true' && !this.dockedAtOutpost) this.browserDockRequested = true;
  };

  private readonly handleLoadoutChange = (event: Event): void => {
    const loadout = (event as CustomEvent<CombatLoadout>).detail || readBrowserLoadout();
    if (browserDataset()?.playing === 'true') {
      if (this.dockedAtOutpost) this.browserDockLoadout = loadout;
      return;
    }
    // 走 resetSimulation 而不是裸 createSimulation：后者会沿用旧任务预设、
    // 也不会同步各 presenter 的回收/重绘，导致换装配后画面残留上一局的对象。
    this.resetSimulation(loadout, this.currentMissionPreset);
    this.shipPresenter?.sync(this.snapshot);
    this.nativeHud?.syncCombat(this.snapshot);
    this.dispatchCombatState(0, true);
  };

  private readonly handleMissionChange = (): void => {
    if (browserDataset()?.playing === 'true') return;
    const preset = readBrowserMissionPreset();
    if (preset === 'tutorial') {
      this.startTutorial();
      this.dispatchCombatState(0, true);
      return;
    }
    this.stopTutorial();
    // 必须把当前选择写回字段：handleRestart / applyNativeLoadout / applyNativeEconomy
    // 都读它，漏同步会让「重新出击」回落到 salvage 或永远停在教学关。
    this.currentMissionPreset = preset;
    const dataset = browserDataset();
    if (dataset && dataset.missionPreset === 'tutorial') dataset.missionPreset = preset;
    this.resetSimulation(readBrowserLoadout(), preset);
    this.shipPresenter?.sync(this.snapshot);
    this.nativeHud?.syncCombat(this.snapshot);
    this.dispatchCombatState(0, true);
  };

  private readonly applyNativeLoadout = (loadout: CombatLoadout): void => {
    this.resetSimulation(loadout, this.currentMissionPreset);
    if (this.dockedAtOutpost) this.snapshot = this.simulation.serviceAtOutpost();
    this.shipPresenter?.sync(this.snapshot);
    this.nativeHud?.syncCombat(this.snapshot);
  };

  private readonly applyNativeMission = (preset: MissionPreset): void => {
    if (preset === 'tutorial') {
      this.startTutorial();
      return;
    }
    this.stopTutorial();
    this.currentMissionPreset = preset;
    // 不能传 undefined：原生端 readBrowserLoadout() 恒为 undefined，会把玩家
    // 自定义装配静默重置成默认配置。
    this.resetSimulation(this.snapshot.loadout, preset);
    this.shipPresenter?.sync(this.snapshot);
    this.nativeHud?.syncCombat(this.snapshot);
  };

  private readonly applyNativeEconomy = (): void => {
    this.resetSimulation(this.snapshot.loadout, this.currentMissionPreset);
    this.shipPresenter?.sync(this.snapshot);
    this.nativeHud?.syncCombat(this.snapshot);
  };

  /** 从设置进入新手教学：切到 tutorial 预设、重置战局并开启四步实时引导。 */
  private readonly startTutorial = (): void => {
    this.currentMissionPreset = 'tutorial';
    const dataset = browserDataset();
    if (dataset) dataset.missionPreset = 'tutorial';
    this.tutorialActive = true;
    this.tutorialStep = 0;
    this.tutorialStartPosition = null;
    this.resetSimulation(this.snapshot.loadout, 'tutorial');
    this.shipPresenter?.sync(this.snapshot);
    this.nativeHud?.syncCombat(this.snapshot);
    this.publishTutorialStep();
  };

  private readonly stopTutorial = (): void => {
    if (!this.tutorialActive) return;
    this.tutorialActive = false;
    this.nativeHud?.clearTutorialStep();
    dispatchBrowserEvent('spacefight:tutorial-step', { clear: true });
  };

  /**
   * 教学进度按「已完成条件数」推进，不强制顺序：玩家先捡货再打靶也不会卡在某一步。
   * 四步分别对应移动、击落靶机、回收物资、返航结算（最后一步正好看到星港券入账）。
   */
  private updateTutorialStep(): void {
    if (!this.tutorialActive) return;
    const state = this.snapshot;
    if (!this.tutorialStartPosition) {
      this.tutorialStartPosition = { ...state.player.position };
    }
    const start = this.tutorialStartPosition;
    const position = state.player.position;
    const moved = Math.hypot(
      position.x - start.x, position.y - start.y, position.z - start.z,
    ) > 6;
    const done = [
      moved,
      state.mission.kills >= 1,
      state.player.pickupsCollected >= 1,
      state.navigation.docked,
    ].filter(Boolean).length;
    if (done === this.tutorialStep) return;
    this.tutorialStep = done;
    this.publishTutorialStep();
  }

  private publishTutorialStep(): void {
    const total = TUTORIAL_STEP_KEYS.length;
    const done = Math.min(this.tutorialStep, total);
    const key = TUTORIAL_STEP_KEYS[Math.min(done, total - 1)];
    this.nativeHud?.setTutorialStep(Math.min(done + 1, total), total, key);
    dispatchBrowserEvent('spacefight:tutorial-step', {
      current: Math.min(done + 1, total),
      total,
      key,
      complete: done >= total,
    });
  }

  /**
   * 统一 WebSocket 联机入口：所有端（Android / HarmonyOS / web / 桌面）共用一套中继，
   * 不再依赖 WebRTC / 网页壳 / DOM 事件。host 生成房间码，guest 输入房间码加入，
   * 服务器按房间码配对并转发 CoopMessage（详见 WsCoopSession / server.js /coop）。
   */
  private genCoopRoomCode(): string {
    const pool = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 去除易混字符
    const target = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
    const source = target?.getRandomValues
      ? target.getRandomValues(new Uint8Array(6))
      : Array.from({ length: 6 }, () => (Math.random() * 256) | 0);
    let code = '';
    for (const byte of Array.from(source as Iterable<number>)) code += pool[byte % pool.length];
    return code;
  }

  private localCoopName(): string {
    return 'Pilot';
  }

  private ensureCoopSession(): WsCoopSession {
    if (this.coopSession) return this.coopSession;
    const session = new WsCoopSession({
      onRoomCode: (code) => {
        this.coopCode = code;
        this.nativeHud?.setCoopState('hosting', undefined, code);
      },
      onPeerJoin: (peer) => {
        this.coopPeerName = peer.name;
        this.nativeHud?.setCoopState('connected', `与 ${peer.name}（${peer.platform}）联机中`, this.coopCode);
      },
      onConnected: () => this.nativeHud?.setCoopState('connected', undefined, this.coopCode),
      onState: (state, detail) => this.nativeHud?.setCoopState(state, detail, this.coopCode),
      onUnavailable: () => {
        // 服务端多次连不上：关掉入口，别让玩家点一个永远转圈的按钮。
        this.coopBridge.available = false;
        this.wingmanPresenter?.clear();
        this.nativeHud?.setCoopBridgeAvailable(false);
      },
    });
    // presence 帧由 syncCoopNetwork 通过 activeCoopTransport 直接接收，这里仅保底。
    session.onMessage(() => {});
    this.coopSession = session;
    return session;
  }

  private startCoopHost(): void {
    this.coopSession?.close();
    const room = this.genCoopRoomCode();
    const session = this.ensureCoopSession();
    session.host(room, this.localCoopName());
  }

  private startCoopJoinWithCode(code: string): void {
    this.coopSession?.close();
    const session = this.ensureCoopSession();
    session.join(code, this.localCoopName());
  }

  /** 原生端无 window.prompt，HUD 会传入房间码；web 端缺输入框时回退到 prompt。 */
  private startCoopJoin(): void {
    if (typeof window !== 'undefined' && typeof window.prompt === 'function') {
      const value = window.prompt('输入房间码加入联机');
      if (value && value.trim()) this.startCoopJoinWithCode(value.trim().toUpperCase());
      return;
    }
    this.nativeHud?.setCoopState('error', '请先输入房间码');
  }

  /** 站内玩法系统：用本机存储存档，经济与商城共用同一份星港券。 */
  private createStationSystem(): StationSystem | null {
    try {
      const storage = sys.localStorage;
      if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') return null;
      return new StationSystem(storage, {
        getTickets: () => loadEconomy().starportTickets,
        spendTickets: (amount, receipt) => spendStarportTickets(amount, receipt).ok,
        grantTickets: (amount, receipt) => grantTickets(amount, receipt).ok,
      });
    } catch {
      return null;
    }
  }

  /** 把 StationSystem 适配成 HUD 用的只读快照 + 派发接口（HUD 不直接持有实例）。 */
  private createStationBridge(system: StationSystem): StationHudBridge {
    return {
      snapshot: () => system.snapshot(),
      tickets: () => loadEconomy().starportTickets,
      acceptContract: (id) => {
        const result = system.acceptContract(id);
        // P2 站内派单闭环：接单即锁定本趟出击航线（接护送单→飞护送、清剿单→飞猎杀、货运单→飞打捞）。
        // 只改选中的预设与浏览器 dataset，不重置仿真，保留站内损伤/整备状态；离港/重新出击即按此航线。
        if (result.ok) {
          const def = system.allContractDefs().find((c) => c.id === id);
          if (def) {
            const route = CONTRACT_ROUTE[def.kind] as MissionPreset;
            this.currentMissionPreset = route;
            const dataset = browserDataset();
            if (dataset) dataset.missionPreset = route;
            this.nativeHud?.showContractDispatch?.(def.kind, route);
          }
        }
        return result;
      },
      claimContract: (id) => system.claimContract(id),
      buy: (good, qty) => system.buy(good, qty),
      sell: (good, qty) => system.sell(good, qty),
      interactFacility: (id) => system.interactFacility(id),
      completeRefit: (accuracy) => {
        const before = system.shieldCapacityBonus();
        const result = system.completeRefit(accuracy);
        if (result.ok) this.pendingCalibrationShield += system.shieldCapacityBonus() - before;
        return result;
      },
      contractDefs: () => system.allContractDefs(),
      tradeGoods: () => TRADE_GOODS,
      facilityDefs: () => FACILITIES,
      market: () => system.market(),
    };
  }

  /** 前哨站内服务：返航不再自动回满三量，玩家花星港券决定修哪一项。 */
  private readonly applyStationService = (service: StationServiceId): void => {
    if (!this.dockedAtOutpost) return;
    this.snapshot = this.simulation.serviceStation(service as OutpostService);
    this.gameAudio?.sync(this.snapshot);
    this.nativeHud?.syncCombat(this.snapshot);
    this.dispatchCombatState(0, true);
  };

  /** 站内「返回主页」：保持停靠态，主页点「进入战场」时再走 leaveOutpost 离港。 */
  private readonly returnHome = (): void => {
    this.nativeHud?.showPreflight();
  };

  /** 停靠观景机位：站在舱内往走廊深处看，不放到舱外（舱外会被外壳/舱壁挡成纯色块）。 */
  private focusOutpostInterior(): void {
    if (!this.cameraNode) return;
    if (this.walkInterior?.isValid) {
      this.cameraNode.setWorldPosition(this.walkLocal(0, 2.2, 1.1));
      this.cameraNode.lookAt(this.walkLocal(0, -2.4, -0.6));
    } else {
      // 兜底：内景节点还没就绪时，用一个大致朝向站点的机位，绝不长时间停在舱外。
      const target = new Vec3(PRIMARY_OUTPOST_POSITION.x, PRIMARY_OUTPOST_POSITION.y, PRIMARY_OUTPOST_POSITION.z);
      this.cameraNode.setWorldPosition(new Vec3(target.x, target.y + 1.2, target.z + 4.0));
      this.cameraNode.lookAt(new Vec3(target.x, target.y - 0.4, target.z - 1.0));
    }
    const camera = this.cameraNode.getComponent(Camera);
    if (camera) camera.fov = 64;
  }

  private resetSimulation(loadout = readBrowserLoadout(), preset = readBrowserMissionPreset()): void {
    this.shipPresenter?.setPlayerShipKind(resolveLoadout(loadout).ship);
    this.simulation = this.createSimulation(loadout, preset);
    this.pendingCalibrationShield = 0;
    this.snapshot = this.simulation.step({}, 0);
    this.previousHealth = this.snapshot.player.health + this.snapshot.player.shield;
    this.inputRouter?.releaseAll();
    this.projectilePresenter?.recycleAll();
    this.combatFeedbackPresenter?.recycleAll();
    this.combatVisuals?.recycleAll();
    this.lootPresenter?.recycleAll();
    this.pendingBrowserCombatEvents = [];
  }

  private enterOutpost(): void {
    // 幂等：status 在停靠期间仍是 complete，旧版每帧重跑结算/发券/事件。
    if (this.dockedAtOutpost) return;
    this.returnLatched = false;
    this.inputRouter?.releaseAll();
    this.projectilePresenter?.recycleAll();
    this.combatFeedbackPresenter?.recycleAll();
    this.combatVisuals?.recycleAll();
    this.pendingBrowserCombatEvents = [];
    this.dockedAtOutpost = true;
    this.browserDockLoadout = undefined;
    this.mechanicRecoveryPending = false;
    this.walkBonusPaid = false;
    this.worldStreamer?.update(new Vec3(PRIMARY_OUTPOST_POSITION.x, PRIMARY_OUTPOST_POSITION.y, PRIMARY_OUTPOST_POSITION.z));
    const recoveredCargo = this.snapshot.cargo;
    this.snapshot = this.simulation.serviceAtOutpost();
    // 结算必须让玩家「看得见入账」：旧版静默发券且货值 ÷5，玩家只看到买东西在扣钱，
    // 体感就是星港券只出不入。现在按货值 + 击杀发券（含保底），并把 +N 推给 HUD。
    // 联机协同补给：远端真实击杀折算的货值并入本趟收益，返航后清零避免跨趟累积。
    const cargoValue = this.snapshot.navigation.securedCargoValue + this.coopSupportValue;
    this.coopSupportValue = 0;
    this.coopLootLedger = createCoopLootLedger();
    const kills = this.snapshot.mission.kills;
    const balanceBefore = loadEconomy().starportTickets;
    const receipt = `${this.snapshot.mission.id}:${this.snapshot.tick}:${this.snapshot.player.score}`;
    // 高危悬赏：成功撤离 → 收益 ×1.8（用带 bounty 标记的新 receipt 发券，独立幂等）。
    const payoutBase = bountyPayout(cargoValue, this.bountyActive);
    const balanceAfter = awardStarportTickets(
      payoutBase,
      this.bountyActive ? `${receipt}:bounty` : receipt,
      kills,
    );
    const gain = balanceAfter.starportTickets - balanceBefore;
    this.nativeHud?.showTicketSettlement(gain);
    // 远征评级：按真实战绩算 S/A/B/C，计入生涯存档并弹结算面板（王者局后评级）。
    const score = gradeSortie({
      kills,
      cargoValue,
      wave: this.snapshot.mission.wave,
      hullRatio: this.snapshot.player.maxHealth > 0 ? this.snapshot.player.health / this.snapshot.player.maxHealth : 0,
      shieldRatio: this.snapshot.player.maxShield > 0 ? this.snapshot.player.shield / this.snapshot.player.maxShield : 0,
      bounty: this.bountyActive,
      extracted: true,
    });
    const career = recordSortie(score, {
      kills, cargoValue, wave: this.snapshot.mission.wave, extracted: true,
    }, `${receipt}:career`);
    this.nativeHud?.showSortieRating(score, career.stats, career.unlocked, this.bountyActive);
    clearBountyStake();
    this.bountyActive = false;
    // 站内玩法：一趟远征结束推进合约进度（按击杀 / 货值 / 趟数），并刷新交易行情，
    // 让低买高卖的价差随返航变化。只在这里（返航结算）调用一次，绝不放进每帧循环。
    if (this.stationSystem) {
      this.stationSystem.recordTrip({ kills, cargoValue });
      this.stationSystem.refreshMarket();
    }
    dispatchBrowserEvent('spacefight:tickets-awarded', {
      amount: gain, cargoValue, kills, balance: balanceAfter.starportTickets,
    });
    this.gameAudio?.sync(this.snapshot);
    this.lootPresenter?.sync(this.snapshot, 0);
    this.shipPresenter?.sync(this.snapshot);
    this.nativeHud?.syncCombat(this.snapshot);
    // 站内 3D 场景早已建好，相机必须真正切过去，否则「返航进站」只是换了一张 2D 结算图。
    this.focusOutpostInterior();
    if (sys.isNative) {
      this.nativeHud?.enterOutpost();
      this.cocosInput?.refreshInteractionState();
      return;
    }
    this.pausedByLaunchGate = true;
    dispatchBrowserEvent('spacefight:outpost-entered', {
      cargo: recoveredCargo,
      mission: { ...this.snapshot.mission },
      player: { ...this.snapshot.player },
      navigation: { ...this.snapshot.navigation },
    });
  }

  /** 远征失败只结算一次：断连胜、评级封顶 B、高危悬赏押金扣 70%（安全箱保底 30%）。 */
  private settleDefeat(): void {
    this.defeatSettled = true;
    const kills = this.snapshot.mission.kills;
    const cargoValue = this.snapshot.navigation.securedCargoValue;
    const wave = this.snapshot.mission.wave;
    const score = gradeSortie({
      kills, cargoValue, wave,
      hullRatio: this.snapshot.player.maxHealth > 0 ? this.snapshot.player.health / this.snapshot.player.maxHealth : 0,
      shieldRatio: this.snapshot.player.maxShield > 0 ? this.snapshot.player.shield / this.snapshot.player.maxShield : 0,
      bounty: this.bountyActive,
      extracted: false,
    });
    const receipt = `${this.snapshot.mission.id}:${this.snapshot.tick}:defeat`;
    recordSortie(score, { kills, cargoValue, wave, extracted: false }, `${receipt}:career`);
    if (this.bountyActive) {
      const stake = readBountyStake();
      const loss = bountyLoss(stake);
      if (loss > 0) {
        // 押金损失走经济系统的通用扣券，receipt 防重复。
        spendStarportTickets(loss, `${receipt}:bounty-loss`);
        this.nativeHud?.showBountyLoss(loss);
      }
    }
    clearBountyStake();
    this.bountyActive = false;
    this.nativeHud?.showSortieRating(score, undefined, [], this.bountyActive, false);
  }

  private readonly leaveOutpost = (): void => {
    // 从 3D 站内行走态离港：先收起化身/提示层，恢复正常战斗相机与 HUD。
    if (this.walkActive) this.exitStationWalk();
    // 战斗（含从主页/机库部署）开始即重置玩家视觉宽限计时，
    // 让宽限从"这一局"起算，而非沿用上一局的累计值。
    this.combatVisualWaitMs = 0;
    this.returnLatched = false;
    // 本趟结算只在停靠期间有效；离港后清掉，否则下趟进站前打开面板仍显示旧「+N」。
    this.nativeHud?.clearTicketSettlement();
    // 从暂停面板回主页再部署时，dockedAtOutpost 为 false 会在下面直接 return；
    // 必须先把仿真暂停解掉，否则新一局开场就是静止战场。
    if (this.snapshot.paused) this.snapshot = this.simulation.setPaused(false);
    if (!this.dockedAtOutpost) {
      this.updateCamera(this.snapshot);
      return;
    }
    this.dockedAtOutpost = false;
    this.defeatSettled = false;
    // 高危悬赏：押金在下单时已写入，这里读取本趟是否挂单；失败结算会扣押金。
    this.bountyActive = readBountyStake() > 0;
    // 离港必须解除启动闸门，否则战斗主循环会一直停在暂停分支，
    // 玩家"离港"后游戏仍冻结 —— 表现为进哨站后无法离开太空。
    this.pausedByLaunchGate = false;
    if (this.browserDockLoadout) {
      const next = resolveLoadout(this.browserDockLoadout);
      if (JSON.stringify(next) !== JSON.stringify(this.snapshot.loadout)) {
        this.resetSimulation(next, this.currentMissionPreset);
      }
      this.browserDockLoadout = undefined;
    }
    // 出战整备：把本趟站内收集的核心 / 巡检轮数 / 货运交付折算成出击增益。
    // 必须在 exitStationWalk（不 reset 数据）之后、离开离港流程前读取。
    const readiness = this.currentSortieReadiness();
    const sortieInput = {
      cores: this.stationWalk.collectedCores().size,
      patrolRuns: this.stationWalk.patrolProgress().completedRuns,
      freightDelivered: this.stationWalk.freightStage === 'done',
    };
    this.snapshot = this.simulation.departOutpost(
      this.pendingCalibrationShield, this.mechanicRecoveryPending, sortieInput,
    );
    this.mechanicRecoveryPending = false;
    this.pendingCalibrationShield = 0;
    // 整备提示：HUD 战斗状态栏展示本趟战力变化，与站内预览共用文案。
    if (readinessSummary(readiness)) {
      this.nativeHud?.showSortieReadiness(readiness);
    }
    this.previousHealth = this.snapshot.player.health + this.snapshot.player.shield;
    this.inputRouter?.releaseAll();
    this.projectilePresenter?.recycleAll();
    this.combatFeedbackPresenter?.recycleAll();
    this.combatVisuals?.recycleAll();
    this.shipPresenter?.sync(this.snapshot);
    this.nativeHud?.syncCombat(this.snapshot);
    this.dispatchCombatState(0, true);
  };

  // ==================== 站内 3D 自由行走 ====================

  private readonly acceptMechanicRecovery = (): void => {
    if (!this.dockedAtOutpost) return;
    const alreadyAccepted = this.mechanicRecoveryPending;
    this.mechanicRecoveryPending = true;
    const message = alreadyAccepted
      ? this.st('机务 R-7：货箱信标已设好，离港后往右前方找。', 'R-7: Beacon set. Look ahead and right after launch.')
      : this.st('机务 R-7：离港后回收右前方的遗失货箱，带它返航。', 'R-7: Recover the crate ahead and right, then bring it home.');
    this.walkNotice = message;
    this.walkNoticeTime = 5;
    dispatchBrowserEvent('spacefight:mechanic-briefed', { message });
    if (this.walkActive) this.pushWalkHud();
  };

  /**
   * 进入站内自由行走：把玩家飞船化作舱内可操控的化身，相机切到舱内跟随视角。
   * 3D 场景（StationInterior）早已由 WorldStreamer 建好，这里复用它，不再"只可远观"。
   */
  private enterStationWalk(): void {
    if (this.walkActive || !this.dockedAtOutpost) return;
    this.walkActive = true;
    this.walkSyncElapsed = 0;
    this.walkAnimationTime = 0;
    this.walkNoticeTime = 0;
    this.walkFacingX = 0;
    this.walkFacingZ = -1;
    this.walkCameraMode = 0;
    // 进站默认面向 -z：视角与机头对齐，避免一进来镜头和角色朝向打架。
    this.walkViewYaw = 0;
    this.walkViewPitch = 0;
    this.stationWalk.reset();
    this.inputRouter?.releaseAll();

    // 收起 2D 前哨面板，露出 3D 场景；HUD 切到稀疏行走提示层。
    this.nativeHud?.setWalkVisible(true);
    // 点亮细节内景 + 关掉 GLB 外壳：否则玩家看到的是外壳纯色内壁，不是舱室。
    this.worldStreamer?.setInteriorMode(true);
    const interior = this.worldStreamer?.primaryInterior() ?? null;
    this.walkInterior = interior;
    this.walkOrigin = interior
      ? interior.worldPosition.clone()
      : new Vec3(PRIMARY_OUTPOST_POSITION.x, PRIMARY_OUTPOST_POSITION.y, PRIMARY_OUTPOST_POSITION.z);

    this.buildWalkAvatar();
    if (this.walkFreightBox) this.walkFreightBox.active = false;
    for (const core of STATION_WALK_CORES) {
      this.walkCoreNodes.get(core.id)?.setWorldPosition(this.walkLocal(core.x, core.z));
    }
    for (const terminal of STATION_WALK_TERMINALS) {
      this.walkTerminalNodes.get(terminal.id)?.setWorldPosition(this.walkLocal(terminal.x, terminal.z));
    }
    for (const patrol of STATION_WALK_PATROL) {
      const node = this.walkPatrolNodes.get(patrol.id);
      node?.setWorldPosition(this.walkLocal(patrol.x, patrol.z, -1.3));
      if (node) node.active = true;
    }
    this.syncPatrolVisuals();
    this.updateWalkAvatarTransform();
    this.updateWalkCamera();
    this.pushWalkHud();
    this.gameAudio?.ui();
    nativeTrace('station: enter walk');
  }

  /** 退出行走态：隐藏化身与核心，恢复战斗相机/HUD。离港流程会接着推进。 */
  private exitStationWalk(): void {
    if (!this.walkActive) return;
    this.walkActive = false;
    this.nativeHud?.setWalkVisible(false);
    if (this.walkAvatar) this.walkAvatar.active = false;
    for (const node of this.walkCoreNodes.values()) node.active = false;
    for (const node of this.walkTerminalNodes.values()) node.active = false;
    for (const node of this.walkPatrolNodes.values()) node.active = false;
    // 离港恢复前哨外观：GLB 外壳重新点亮。
    this.worldStreamer?.setInteriorMode(false);
    this.inputRouter?.releaseAll();
    nativeTrace('station: exit walk');
  }

  /** 创建/复用舱内化身与能量核心、终端光柱（懒加载，只在首次进站建一次）。 */
  private buildWalkAvatar(): void {
    if (this.walkAvatar && this.walkAvatar.isValid) {
      this.walkAvatar.active = true;
      for (const node of this.walkCoreNodes.values()) node.active = true;
      // 核心被收集的节点保持隐藏。
      for (const [id, node] of this.walkCoreNodes) node.active = !this.stationWalk.collectedCores().has(id);
      for (const node of this.walkTerminalNodes.values()) node.active = true;
      for (const node of this.walkPatrolNodes.values()) node.active = true;
      return;
    }
    const parent = this.worldRoot;
    if (!parent) return;
    this.walkCoreNodes.clear();
    this.walkTerminalNodes.clear();
    this.walkPatrolNodes.clear();
    this.walkTerminalIdle ??= cockpitMaterial(new Color(79, 214, 224, 255));
    this.walkTerminalActive ??= cockpitMaterial(new Color(240, 168, 60, 255));
    this.walkPatrolIdle ??= cockpitMaterial(new Color(79, 214, 224, 255));
    this.walkPatrolActive ??= cockpitMaterial(new Color(240, 168, 60, 255));
    const root = new Node('StationWalkAvatar');
    root.setParent(parent);
    const hull = cockpitMaterial(new Color(240, 168, 60, 255));
    const glow = cockpitMaterial(new Color(79, 214, 224, 220));
    const dark = cockpitMaterial(new Color(24, 34, 42, 255));
    const addPart = (name: string, size: Vec3, pos: Vec3, mat: Material | null): void => {
      const node = new Node(name);
      node.setParent(root);
      node.setPosition(pos);
      const renderer = node.addComponent(MeshRenderer);
      renderer.mesh = utils.createMesh(primitives.box({ width: size.x, height: size.y, length: size.z }));
      if (mat) renderer.setMaterial(mat, 0);
    };
    // 一艘小穿梭机：机身 + 两侧机翼 + 尾部引擎辉光，舱内尺度缩小。
    addPart('Hull', new Vec3(0.36, 0.14, 0.9), new Vec3(0, 0, 0), hull);
    addPart('WingL', new Vec3(0.42, 0.05, 0.3), new Vec3(-0.34, -0.02, 0.12), dark);
    addPart('WingR', new Vec3(0.42, 0.05, 0.3), new Vec3(0.34, -0.02, 0.12), dark);
    addPart('Cockpit', new Vec3(0.2, 0.1, 0.3), new Vec3(0, 0.1, -0.16), glow);
    addPart('FreightPod', new Vec3(.34, .26, .42), new Vec3(0, .18, .23), hull);
    this.walkFreightBox = root.getChildByName('FreightPod');
    const thruster = new Node('ThrusterGlow');
    thruster.setParent(root);
    thruster.setPosition(0, 0, 0.5);
    const thrusterRenderer = thruster.addComponent(MeshRenderer);
    thrusterRenderer.mesh = utils.createMesh(primitives.sphere(0.12, { segments: 10 }));
    if (glow) thrusterRenderer.setMaterial(glow, 0);
    this.walkAvatarGlow = thruster;
    this.walkAvatar = root;

    // 五个能量核心：发光球体，飞近自动收集。
    const coreMaterial = cockpitMaterial(new Color(91, 211, 170, 230));
    for (const core of STATION_WALK_CORES) {
      const node = new Node(`WalkCore.${core.id}`);
      node.setParent(parent);
      const renderer = node.addComponent(MeshRenderer);
      renderer.mesh = utils.createMesh(primitives.sphere(0.22, { segments: 10 }));
      if (coreMaterial) renderer.setMaterial(coreMaterial, 0);
      this.walkCoreNodes.set(core.id, node);
    }

    // 终端指示光柱：竖立的细长发光体，靠近时由 update 点亮。
    for (const terminal of STATION_WALK_TERMINALS) {
      const node = new Node(`WalkTerminal.${terminal.id}`);
      node.setParent(parent);
      const renderer = node.addComponent(MeshRenderer);
      renderer.mesh = utils.createMesh(terminal.id === 'mechanic'
        ? primitives.sphere(0.32, { segments: 12 })
        : primitives.cylinder(0.09, 0.09, 1.5, { radialSegments: 8 }));
      if (this.walkTerminalIdle) renderer.setMaterial(this.walkTerminalIdle, 0);
      if (terminal.id === 'mechanic') {
        const visor = new Node('MechanicR7.Visor');
        visor.setParent(node);
        visor.setPosition(0, 0.04, 0.29);
        const visorRenderer = visor.addComponent(MeshRenderer);
        visorRenderer.mesh = utils.createMesh(primitives.box({ width: 0.42, height: 0.12, length: 0.08 }));
        if (dark) visorRenderer.setMaterial(dark, 0);
      }
      this.walkTerminalNodes.set(terminal.id, node);
    }

    // 巡检信标：底座 + 灯珠。当前目标点亮成琥珀色，其余保持青色，
    // 玩家不用看文字也知道下一个该往哪飞。
    for (const patrol of STATION_WALK_PATROL) {
      const node = new Node(`WalkPatrol.${patrol.id + 1}`);
      node.setParent(parent);
      const renderer = node.addComponent(MeshRenderer);
      renderer.mesh = utils.createMesh(primitives.cylinder(0.26, 0.34, 0.7, { radialSegments: 10 }));
      if (this.walkPatrolIdle) renderer.setMaterial(this.walkPatrolIdle, 0);
      const lamp = new Node('PatrolLamp');
      lamp.setParent(node);
      lamp.setPosition(0, 0.46, 0);
      const lampRenderer = lamp.addComponent(MeshRenderer);
      lampRenderer.mesh = utils.createMesh(primitives.sphere(0.16, { segments: 10 }));
      if (this.walkPatrolActive) lampRenderer.setMaterial(this.walkPatrolActive, 0);
      this.walkPatrolNodes.set(patrol.id, node);
    }
  }

  /** 当前巡检目标点亮琥珀色，已走过/未轮到的信标维持青色。 */
  private syncPatrolVisuals(): void {
    const progress = this.stationWalk.patrolProgress();
    for (const patrol of STATION_WALK_PATROL) {
      const node = this.walkPatrolNodes.get(patrol.id);
      if (!node) continue;
      const renderer = node.getComponent(MeshRenderer);
      const material = progress.running && patrol.id === progress.step
        ? this.walkPatrolActive : this.walkPatrolIdle;
      if (renderer && material && renderer.getSharedMaterial(0) !== material) renderer.setMaterial(material, 0);
      const pulse = progress.running && patrol.id === progress.step
        ? 1 + Math.sin(this.walkAnimationTime * 6) * 0.12
        : 1;
      node.setScale(pulse, 1, pulse);
    }
  }

  /** 把散落的 3D 节点摆到舱内本地坐标（原点 = StationInterior 世界位置）。 */
  private walkLocal(x: number, z: number, y = -0.6): Vec3 {
    if (this.walkInterior?.isValid) {
      return Vec3.transformMat4(new Vec3(), new Vec3(x, y, z), this.walkInterior.worldMatrix);
    }
    const origin = this.walkOrigin || new Vec3();
    return new Vec3(origin.x + x, origin.y + y, origin.z + z);
  }

  private updateWalkAvatarTransform(bank = 0): void {
    if (!this.walkAvatar) return;
    const pos = this.stationWalk.position();
    const height = -0.6 + Math.sin(this.walkAnimationTime * 4) * 0.035;
    this.walkAvatar.setWorldPosition(this.walkLocal(pos.x, pos.z, height));
    this.walkAvatar.lookAt(this.walkLocal(pos.x + this.walkFacingX, pos.z + this.walkFacingZ, height));
    this.walkAvatar.rotate(Quat.fromEuler(this.walkBankRotation, 0, 0, bank));
  }

  /**
   * 舱内相机：全部坐标走 walkLocal（含站点的旋转/缩放），位置严格钳制在舱室边界内，
   * 绝不再放到舱室外（旧版 z+3.9 起步就在建模最远 z=4 之外，镜头贴着外壳内壁 → 纯色块）。
   * 三个机位用「视角」键循环切换，玩家在站内也能转视角。
   */
  private updateWalkCamera(): void {
    if (!this.cameraNode || !this.walkAvatar) return;
    const pos = this.stationWalk.position();
    const clampX = (v: number): number => Math.max(STATION_WALK_BOUNDS.minX + 0.1, Math.min(STATION_WALK_BOUNDS.maxX - 0.1, v));
    const clampZ = (v: number): number => Math.max(STATION_WALK_BOUNDS.minZ + 0.1, Math.min(STATION_WALK_BOUNDS.maxZ - 0.1, v));

    // 视角方向由 walkViewYaw 独立决定：站着不动也能用鼠标/右摇杆原地环顾。
    const pose = walkCameraPose(this.walkCameraMode, this.walkViewYaw, this.walkViewPitch, pos.x, pos.z);

    this.cameraNode.setWorldPosition(this.walkLocal(clampX(pose.camX), clampZ(pose.camZ), pose.camY));
    this.cameraNode.lookAt(this.walkLocal(
      Math.max(STATION_WALK_BOUNDS.minX, Math.min(STATION_WALK_BOUNDS.maxX, pose.lookX)),
      Math.max(STATION_WALK_BOUNDS.minZ, Math.min(STATION_WALK_BOUNDS.maxZ, pose.lookZ)),
      pose.lookY,
    ));
    const camera = this.cameraNode.getComponent(Camera);
    if (camera) camera.fov = pose.fov;
    if (this.cockpitInterior) this.cockpitInterior.active = false;
  }

  private cycleWalkCamera(): void {
    this.walkCameraMode = (this.walkCameraMode + 1) % 3;
    const names = [
      this.st('第三人称视角', 'Chase camera'),
      this.st('俯视全局视角', 'Top-down camera'),
      this.st('驾驶舱视角', 'Cockpit camera'),
    ];
    this.walkNotice = this.st('视角 · ', 'View · ') + names[this.walkCameraMode];
    this.walkNoticeTime = 2.2;
    this.gameAudio?.ui();
    this.pushWalkHud();
  }

  /** 每帧行走推进：消费飞行输入 → 驱动化身 → 拾取核心 → 处理终端交互 → 同步 HUD/相机。 */
  private updateStationWalk(deltaTime: number, frozen: boolean): void {
    // 2D 面板打开时冻结行走：仍消费输入排空按键状态（避免关面板后残留上升沿误触发），
    // 但不调用 step()——保持交互闩锁与核心状态不变，面板一关即可继续走。
    const command = this.inputRouter?.consumeCommand() || neutralFlightCommand();
    if (frozen) return;
    this.walkAnimationTime += Math.min(deltaTime, 0.05);
    this.walkNoticeTime = Math.max(0, this.walkNoticeTime - deltaTime);

    // 视角键边沿切换机位（战斗里是座舱切换，站内改为三种视角循环），长按不连切。
    if (command.cameraToggle) this.cycleWalkCamera();

    // 鼠标 / 右摇杆 / 触屏滑动自由转视角：站着不动也能原地环顾四周。
    // yaw/pitch 与飞行 look 同语义（每帧归一化轴增量），乘 dt 积分成角度。
    const lookDt = walkFrameTime(deltaTime);
    const lookYaw = Math.max(-4, Math.min(4, command.yaw || 0));
    const lookPitch = Math.max(-4, Math.min(4, command.pitch || 0));
    this.walkViewYaw += lookYaw * WALK_LOOK_YAW_RATE * lookDt;
    this.walkViewPitch = Math.max(-WALK_PITCH_LIMIT,
      Math.min(WALK_PITCH_LIMIT, this.walkViewPitch + lookPitch * WALK_LOOK_PITCH_RATE * lookDt));

    // 角色朝向跟随视角：转头时模型同步转，第三人称能看到明确的转向反馈。
    this.walkFacingX = Math.sin(this.walkViewYaw);
    this.walkFacingZ = -Math.cos(this.walkViewYaw);

    // 移动改为相对视角：前 = 画面前方，右 = 画面右侧（桌面/手柄/触屏同一套输入）。
    const move = viewRelativeMove(this.walkViewYaw, command.throttle, command.strafe);
    const result = this.stationWalk.step({
      throttle: move.throttle,
      strafe: move.strafe,
      primaryFire: command.primaryFire,
      boost: command.boost,
    }, deltaTime);

    // 收集核心：隐藏对应 3D 节点，集齐发一次性奖励券。
    for (const id of result.collected) {
      const node = this.walkCoreNodes.get(id);
      if (node) node.active = false;
      this.gameAudio?.ui();
    }
    if (result.bonus && !this.walkBonusPaid) {
      const reward = grantTickets(120, `spacefight.walk.bonus.${this.snapshot.mission.id}.${this.snapshot.tick}`);
      this.walkBonusPaid = true;
      if (reward.ok) this.nativeHud?.showTicketSettlement(120);
    }
    if (result.patrolNode !== null) {
      const progress = this.stationWalk.patrolProgress();
      this.walkNotice = this.st(
        `巡检信标 ${result.patrolNode + 1}/3 已激活 · 剩余 ${progress.timeLeft}s`,
        `Patrol beacon ${result.patrolNode + 1}/3 active · ${progress.timeLeft}s left`,
      );
      this.walkNoticeTime = 3;
      this.gameAudio?.ui();
    }
    if (result.patrolComplete) {
      const runs = this.stationWalk.patrolProgress().completedRuns;
      const reward = grantTickets(90, `spacefight.walk.patrol.${this.snapshot.mission.id}.${this.snapshot.tick}.${runs}`);
      this.walkNotice = reward.ok
        ? this.st('全站巡检完成 · +90 星港券', 'Full patrol complete · +90 tickets')
        : this.st('全站巡检完成', 'Full patrol complete');
      this.walkNoticeTime = 5;
      if (reward.ok) this.nativeHud?.showTicketSettlement(90);
      this.gameAudio?.ui();
    }
    if (result.patrolTimeout) {
      this.walkNotice = this.st('巡检超时 · 从 1 号信标重新开始', 'Patrol timed out · restart at beacon 1');
      this.walkNoticeTime = 4;
    }
    this.syncPatrolVisuals();

    if (result.freight) {
      if (this.walkFreightBox) this.walkFreightBox.active = result.freight === 'loaded';
      this.walkNotice = result.freight === 'lost' ? this.st('货箱脱钩，返回左后货架重装', 'Cargo lost. Return to the port rack.')
        : result.freight === 'loaded' ? this.st('已挂载：慢速送往右侧改装台', 'Loaded. Carry to the starboard refit bay.')
        : this.st('易碎件已交付', 'Fragile delivery complete');
      if (result.freight === 'delivered' && grantTickets(60, `spacefight.freight.${this.snapshot.mission.id}.${this.snapshot.tick}`).ok) {
        this.nativeHud?.showTicketSettlement(60);
      }
      this.walkNoticeTime = 4;
      this.gameAudio?.ui();
    }
    this.updateWalkAvatarTransform(-command.strafe * 13);
    this.walkAvatarGlow?.setScale(1, 1, command.boost ? 2.5 : 1);
    this.updateWalkCamera();
    // 终端光柱：接近的点亮为橙色。
    for (const terminal of STATION_WALK_TERMINALS) {
      const node = this.walkTerminalNodes.get(terminal.id);
      if (!node) continue;
      const near = result.near?.id === terminal.id;
      const renderer = node.getComponent(MeshRenderer);
      const mat = near ? this.walkTerminalActive : this.walkTerminalIdle;
      if (renderer && mat && renderer.getSharedMaterial(0) !== mat) renderer.setMaterial(mat, 0);
      if (terminal.id === 'mechanic') {
        node.setWorldPosition(this.walkLocal(terminal.x, terminal.z, -0.3 + Math.sin(this.walkAnimationTime * 3) * 0.12));
      }
    }

    // HUD 同步节流到 ~10Hz，避免每帧刷 UI。
    this.walkSyncElapsed += deltaTime;
    if (this.walkSyncElapsed >= 0.1) {
      this.walkSyncElapsed = 0;
      this.pushWalkHud();
    }

    // 交互：核心收集与移动是先处理的；交互落在这里，避免面板打开后同帧继续消费输入。
    if (result.interact) this.handleWalkInteract(result.interact);
  }

  private handleWalkInteract(target: WalkTarget): void {
    this.stationWalk.suspendInteraction();
    this.inputRouter?.releaseAll();
    this.gameAudio?.ui();
    if (target === 'mechanic') {
      this.acceptMechanicRecovery();
      return;
    }
    if (target === 'undock') {
      // 就近离港：与正常离港走同一条流程（内部会 exitStationWalk）。
      this.leaveOutpost();
      return;
    }
    this.nativeHud?.openStationTab(target);
    nativeTrace(`station: open ${target}`);
  }

  /** 把当前行走状态推给 HUD 提示层（经 bridge 读取，HUD 不持有逻辑实例）。 */
  private pushWalkHud(): void {
    // 出战整备预览：把本趟站内成果折算的增益实时显示，玩家每捡一枚核心/跑完一轮巡检
    // 都能看到出击战力在涨——把原本"各自发券"的割裂玩法接成有反馈的闭环。
    const readiness = this.currentSortieReadiness();
    const preview = readinessSummary(readiness);
    const objective = this.stationWalk.freightStage === 'ready'
      ? this.st('易碎件 · 左后货架旁松杆装货', 'Fragile cargo · Stop at the rear port rack')
      : this.stationWalk.freightStage === 'carrying'
      ? this.st('勿加速 · 右侧改装台旁松杆卸货', 'No boost · Stop at the starboard refit bay')
      : this.st('交付完成 · 可继续巡检与回收', 'Delivered · Patrol and salvage available');
    this.nativeHud?.syncWalkHint({
      nearLabel: this.walkNearLabel(),
      terminalRows: this.walkTerminalRows(),
      coresText: this.walkCoresText(),
      patrolText: this.walkPatrolText(),
      objectivesText: preview
        ? `${objective}\n${this.st('出战整备', 'SORTIE READY')} · ${preview}`
        : objective,
      notice: this.walkNoticeTime > 0 ? this.walkNotice : '',
    });
  }

  /** 当前站内成果折算的出战整备（离港注入与 HUD 预览共用同一份计算）。 */
  private currentSortieReadiness() {
    return computeSortieReadiness({
      cores: this.stationWalk.collectedCores().size,
      patrolRuns: this.stationWalk.patrolProgress().completedRuns,
      freightDelivered: this.stationWalk.freightStage === 'done',
    });
  }

  private walkNearLabel(): string {
    const near = this.stationWalk.nearest();
    if (!near) return '';
    const labels: Record<WalkTarget, [string, string]> = {
      contracts: ['任务板', 'Mission Board'],
      trade: ['交易终端', 'Trade Terminal'],
      facilities: ['站内设施', 'Facilities'],
      refit: ['校准改装', 'Refit Bay'],
      mechanic: ['机务 R-7', 'Mechanic R-7'],
      undock: ['离港出击', 'Undock & Launch'],
    };
    const [zh, en] = labels[near.id];
    return this.st(zh, en);
  }

  private walkTerminalRows(): string[] {
    const pos = this.stationWalk.position();
    return STATION_WALK_TERMINALS.map((terminal) => {
      const dist = Math.hypot(terminal.x - pos.x, terminal.z - pos.z);
      const near = this.stationWalk.nearest();
      const marker = near?.id === terminal.id ? '◆' : '·';
      return `${marker} ${this.walkTargetName(terminal.id)}  ${dist.toFixed(0)}m`;
    });
  }

  private walkTargetName(target: WalkTarget): string {
    const names: Record<WalkTarget, [string, string]> = {
      contracts: ['任务板', 'Missions'],
      trade: ['交易', 'Trade'],
      facilities: ['设施', 'Facilities'],
      refit: ['改装', 'Refit'],
      mechanic: ['机务 R-7', 'Mechanic R-7'],
      undock: ['离港', 'Undock'],
    };
    const [zh, en] = names[target];
    return this.st(zh, en);
  }

  private walkPatrolText(en = false): string {
    const progress = this.stationWalk.patrolProgress();
    if (progress.running) {
      return en
        ? `PATROL ${progress.step + 1}/${progress.total} · ${progress.timeLeft}s`
        : `巡检 ${progress.step + 1}/${progress.total} · ${progress.timeLeft}s`;
    }
    if (progress.completedRuns > 0) {
      return en
        ? `PATROL DONE ×${progress.completedRuns} · FLY TO BEACON 1 TO RETRY`
        : `巡检完成 ×${progress.completedRuns} · 飞近 1 号信标可再来`;
    }
    return en ? 'PATROL READY · FLY TO BEACON 1' : '巡检待启动 · 飞近 1 号信标';
  }

  private walkCoresText(en = false): string {
    const got = this.stationWalk.collectedCores().size;
    const total = STATION_WALK_CORES.length;
    return en ? `Energy cores ${got}/${total}` : `能量核心 ${got}/${total}`;
  }

  private st(zh: string, en: string): string {
    const locale = typeof navigator !== 'undefined' ? navigator.language : '';
    return locale === 'zh-CN' || locale === 'zh-TW' || locale.startsWith('zh') ? zh : en;
  }

  /** 高危悬赏下单：从星港券里划出押金写入 stake，余额不足则忽略。 */
  private readonly handleBountyOrder = (event: Event): void => {
    const detail = (event as CustomEvent<{ stake?: number }>).detail;
    const stake = Math.max(0, Math.round(Number(detail?.stake) || 0));
    if (stake <= 0 || this.dockedAtOutpost) return;
    const balance = loadEconomy().starportTickets;
    if (stake > balance) return;
    setBountyStake(stake);
    this.gameAudio?.ui();
    dispatchBrowserEvent('spacefight:bounty-ordered', { stake, balance });
  };

  private readonly handleRestart = (): void => {
    this.dockedAtOutpost = false;
    this.returnLatched = false;
    this.defeatSettled = false;
    this.bountyActive = false;
    clearBountyStake();
    // 联机补给按趟结算：重开必须清空，否则上一趟的远端分数会串进新一趟。
    this.coopSupportValue = 0;
    this.coopLootLedger = createCoopLootLedger();
    this.wingmanPresenter?.clear();
    this.nativeHud?.clearTicketSettlement();
    // 重新出击必须沿用玩家当前所选任务与装配：旧版 createSimulation() 走默认参数，
    // 原生端恒回落到 salvage + 默认装配，主页却仍显示旧任务名。
    // 教学关是引导用的临时预设，网页壳完成后只改 dataset 不派发 mission-change，
    // 这里兜底：教学结束后按重新出击回到常规打捞任务，避免每次重开都进教学。
    const preset: MissionPreset = this.currentMissionPreset === 'tutorial'
      ? 'salvage'
      : this.currentMissionPreset;
    this.currentMissionPreset = preset;
    this.simulation = this.createSimulation(this.snapshot.loadout, preset);
    this.pendingCalibrationShield = 0;
    this.snapshot = this.simulation.step({}, 0);
    this.previousHealth = this.snapshot.player.health + this.snapshot.player.shield;
    this.inputRouter?.releaseAll();
    this.projectilePresenter?.recycleAll();
    this.combatFeedbackPresenter?.recycleAll();
    this.combatVisuals?.recycleAll();
    this.shipPresenter?.sync(this.snapshot);
    this.dispatchCombatState(0, true);
  };

  private readonly handleGraphicsTier = (event: Event): void => {
    const tier = (event as CustomEvent<{ tier?: unknown }>).detail?.tier;
    if (tier === 'low' || tier === 'high') {
      this.applyGraphicsTier(tier);
    }
  };

  /** 折叠/展开、跨屏拖拽会连续改变可视宽高比，形态需要跟着更新。 */
  private readonly handleViewportLayout = (event: Event): void => {
    const formFactor = (event as CustomEvent<{ formFactor?: unknown }>).detail?.formFactor;
    if (typeof formFactor === 'string') {
      this.viewportFormFactor = formFactor as DeviceFormFactor;
    }
  };

  private detectNativeFormFactor(): DeviceFormFactor | null {
    if (!sys.isNative) return null;
    const size = view.getVisibleSize();
    if (!size || size.width <= 0 || size.height <= 0) return null;
    return resolveViewportLayout({ width: size.width, height: size.height }).formFactor;
  }

  private readonly handleInputSettings = (): void => {
    if (sys.isNative) return;
    this.browserInput?.detach();
    this.browserInput = null;
    this.gamepadBridge?.detach();
    this.gamepadBridge = null;
    this.gamepadInput = null;
    this.inputRouter = null;
    this.initializeBrowserInput();
  };

  private readonly applyNativeInputSettings = (settings: InputSettings): void => {
    if (!sys.isNative) return;
    this.nativeInputSettings = saveInputSettings(sys.localStorage, settings);
    this.cocosInput?.detach();
    this.gamepadBridge?.detach();
    this.cocosInput = null;
    this.gamepadBridge = null;
    this.gamepadInput = null;
    this.inputRouter = null;
    this.initializeCocosInput();
    (this.cocosInput as CocosInputBridge | null)?.setFeedback(this.nativeHud || undefined);
  };

  private readonly handleGraphicsAdviceAction = (event: Event): void => {
    const action = (event as CustomEvent<{ action?: GraphicsAdviceAction }>).detail?.action;
    if (action === 'switch-now' || action === 'not-now' || action === 'never') {
      void graphicsAdviceChannel.perform(action).catch((error: unknown) => {
        console.error('SpaceFight graphics advice action failed', error);
      });
    }
  };

  private readonly applyAdvisedGraphicsTier = (tier: GraphicsTier): void => {
    this.applyGraphicsTier(tier);
  };

  private createSimulation(
    loadout = readBrowserLoadout(),
    preset: MissionPreset = readBrowserMissionPreset(),
  ): CombatSimulation {
    const mission = MISSION_PRESETS[preset];
    const economy = loadEconomy();
    return new CombatSimulation({
      mission,
      seed: mission.seed,
      loadout,
      cargoCapacityBonus: economy.cargoExpansion * 2,
      pickupRadiusBonus: economy.tractorCalibration * 2,
      shieldCapacityBonus: economy.shieldExpansion * 6 + (this.stationSystem?.shieldCapacityBonus() ?? 0),
      // 站内维修/补给/改装与商城共用同一份星港券，不再走仿真内置假余额。
      economy: {
        getTickets: () => loadEconomy().starportTickets,
        spendTickets: (amount, receipt) => spendStarportTickets(amount, receipt).ok,
      },
    });
  }

  public applyGraphicsTier(tier: GraphicsTier): void {
    this.graphicsTier = tier;
    this.graphicsProfile = GRAPHICS_PROFILES[tier];
    game.frameRate = this.graphicsProfile.targetFps;
    const renderScale = resolveRenderScale(this.graphicsProfile);
    const pipeline = director.root?.pipeline;
    if (pipeline) {
      pipeline.shadingScale = renderScale;
    }
    if (this.keyLight) {
      const shadowsEnabled = !sys.isBrowser && this.graphicsProfile.shadows;
      this.keyLight.shadowEnabled = shadowsEnabled;
      this.keyLight.enableCSM = shadowsEnabled;
    }
    if (this.speedParticles) {
      this.speedParticles.capacity = this.graphicsProfile.particleCapacity;
      this.speedParticles.rateOverTime.constant = this.graphicsParticleRate();
    }
    // 降档时复位高模 flag 与敌机预算；切档前显式释放 WorldStreamer 自建网格/材质。
    if (tier === 'low') this.shipPresenter?.disableHighQuality();
    if (this.initialized && this.worldRoot) {
      const staleWorldChunks = [...this.worldRoot.children];
      this.worldRoot.removeAllChildren();
      this.worldStreamer?.dispose();
      for (const chunk of staleWorldChunks) {
        chunk.destroy();
      }
      this.worldStreamer = new WorldStreamer(
        this.worldRoot,
        createWorldStreamProfile(this.graphicsProfile),
      );
      if (this.shipPresenter) {
        this.worldStreamer.update(this.shipPresenter.player.worldPosition);
      }
    }
  }

  private initializePlatformRuntime(): void {
    if (this.platform) return;
    this.platform = bootstrapPlatformBridge({
      platform: runtimePlatform() || undefined,
      storage: browserStorage(),
    });
  }

  private async prepareGraphicsProfile(): Promise<void> {
    if (this.graphicsPrepared) return;
    this.initializePlatformRuntime();
    const platform = this.platform;
    if (!platform) return;
    const [promptPreference, device] = await Promise.race([
      Promise.all([
        platform.readText(GRAPHICS_PROMPT_PREFERENCE_KEY),
        platform.deviceSnapshot(),
      ]),
      new Promise<[string | null, DeviceSnapshot]>((resolve) => {
        setTimeout(() => resolve([null, UNKNOWN_DEVICE]), CAPABILITY_TIMEOUT_MS);
      }),
    ]);
    const input: CapabilityInput = {
      platform: runtimePlatform() || platform.platform,
      memoryGB: device.memoryGB,
      availableMemoryGB: device.availableMemoryGB,
      lowRamDevice: device.lowRamDevice,
      emulator: device.emulator,
      benchmarkFrameMs: benchmarkFrameMs(),
      promptPreference: promptPreference === 'never' ? 'never' : 'ask',
      requestedTier: requestedGraphicsTier(),
      formFactor: (this.viewportFormFactor ?? this.detectNativeFormFactor()) ?? undefined,
    };
    const decision = resolveGraphicsDecision(input);
    this.graphicsTier = decision.tier;
    this.graphicsProfile = GRAPHICS_PROFILES[decision.tier];
    console.info('[SpaceFight performance]', JSON.stringify({
      tier: decision.tier,
      reason: decision.reason,
      formFactor: input.formFactor ?? null,
      memoryGB: device.memoryGB,
      availableMemoryGB: device.availableMemoryGB,
      lowRamDevice: device.lowRamDevice,
      emulator: device.emulator,
    }));
    this.graphicsPrepared = true;
    graphicsAdviceChannel.setPromptSuppressed(promptPreference === 'never');
    const advicePublished = graphicsAdviceChannel.publish(decision, {
      simulationState: () => this.graphicsSimulationState(),
      applyTier: this.applyAdvisedGraphicsTier,
      persistNever: async () => {
        await platform.writeText(GRAPHICS_PROMPT_PREFERENCE_KEY, 'never');
      },
    });
    if (advicePublished) {
      dispatchBrowserEvent('spacefight:graphics-advice', graphicsAdviceChannel.current());
    }
  }

  private graphicsParticleRate(): number {
    return this.graphicsTier === 'low' ? 24 : 38;
  }

  private graphicsBoostParticleRate(): number {
    return this.graphicsTier === 'low' ? 54 : 86;
  }

  private graphicsSimulationState(): GraphicsSimulationState {
    if (browserDataset()?.playing === 'true') {
      return 'playing';
    }
    return this.initialized && !this.pausedByLaunchGate ? 'playing' : 'pre-combat';
  }

  private initializeBrowserInput(): void {
    if (this.browserInput || this.inputRouter) {
      return;
    }
    const canvas = document.getElementById('GameCanvas');
    if (!(canvas instanceof HTMLCanvasElement)) {
      return;
    }
    const settings = typeof localStorage === 'undefined'
      ? DEFAULT_INPUT_SETTINGS
      : loadInputSettings(localStorage);
    let calibration = DEFAULT_GAMEPAD_CALIBRATION;
    try {
      calibration = typeof localStorage === 'undefined'
        ? DEFAULT_GAMEPAD_CALIBRATION
        : normalizeGamepadCalibration(JSON.parse(localStorage.getItem(GAMEPAD_CALIBRATION_KEY) || '{}'));
    } catch (_) {}
    const desktop = new DesktopFlightInput(settings);
    this.desktopInput = desktop;
    const touch = new TouchFlightInput({
      width: window.innerWidth,
      height: window.innerHeight,
    }, settings);
    this.gamepadInput = new GamepadFlightInput(settings, calibration);
    this.inputRouter = new InputRouter(desktop, touch, this.gamepadInput);
    this.browserInput = new BrowserInputBridge(this.inputRouter, desktop, touch, settings);
    this.browserInput.attach(canvas);
    this.gamepadBridge = new CocosGamepadBridge(this.gamepadInput);
    this.gamepadBridge.attach();
  }

  private initializeCocosInput(): void {
    if (!sys.isNative || this.cocosInput || this.inputRouter) return;
    const scene = this.node.scene;
    if (!scene) return;
    const size = view.getVisibleSize();
    const settings = loadInputSettings(sys.localStorage);
    this.nativeInputSettings = settings;
    const desktop = new DesktopFlightInput(settings);
    this.desktopInput = desktop;
    const touch = new TouchFlightInput({
      width: size.width,
      height: size.height,
      safeLeft: NATIVE_SAFE_INSETS.left,
      safeRight: NATIVE_SAFE_INSETS.right,
      safeTop: NATIVE_SAFE_INSETS.top,
      safeBottom: NATIVE_SAFE_INSETS.bottom,
    }, settings);
    this.gamepadInput = new GamepadFlightInput(settings, DEFAULT_GAMEPAD_CALIBRATION);
    this.inputRouter = new InputRouter(desktop, touch, this.gamepadInput);
    this.cocosInput = new CocosInputBridge(
      this.inputRouter,
      desktop,
      touch,
      settings,
      undefined,
      () => {
        void this.platform?.haptic('ui-light');
      },
    );
    this.cocosInput.attach(sys.isMobile ? 'touch' : 'desktop');
    this.gamepadBridge = new CocosGamepadBridge(this.gamepadInput);
    this.gamepadBridge.attach();
  }

  private initializeNativeHud(scene: Node): void {
    if (!sys.isNative || this.nativeHud) return;
    try {
      nativeTrace('boot: native HUD constructing');
      this.nativeHud = new NativeCombatHud(
        scene,
        sys.isMobile,
        this.applyNativeLoadout,
        this.applyNativeMission,
        this.handleRestart,
        this.nativeInputSettings,
        this.applyNativeInputSettings,
        this.leaveOutpost,
        this.applyNativeEconomy,
        () => this.gameAudio?.ui(),
        this.handleTogglePause,
        this.hudActions,
      );
      this.cocosInput?.setFeedback(this.nativeHud);
      this.nativeHud.syncCombat(this.snapshot);
      console.info('[SpaceFight boot] native HUD ready');
      nativeTrace('boot: native HUD ready');
      logStage('战斗界面就绪');
    } catch (error: unknown) {
      console.error('[SpaceFight boot] native HUD unavailable; combat remains playable', error);
      logStage('战斗界面初始化失败', error instanceof Error ? error.message : '未知错误');
    }
  }

  private async initialize(): Promise<void> {
    installNativeErrorHooks();
    nativeTrace('boot: initialize');
    logStage('战斗系统初始化');
    const scene = this.node.scene;
    if (!scene) {
      throw new Error('Combat scene root is unavailable');
    }
    this.initializeNativeHud(scene);
    this.nativeHud?.showBootState('正在建立战斗系统', 0.42);
    if (sys.isNative && (!this.cocosInput || !this.inputRouter)) {
      this.initializeCocosInput();
      if (!this.cocosInput || !this.inputRouter) {
        throw new Error('Native combat input could not be initialized');
      }
      if (this.nativeHud) this.cocosInput.setFeedback(this.nativeHud);
    }

    console.info('[SpaceFight boot] preparing graphics');

    nativeTrace('boot: preparing graphics');
    await this.prepareGraphicsProfile();

    const cameraNode = scene.getChildByName('CombatCamera');
    const keyLightNode = scene.getChildByName('KeyLight');
    const camera = cameraNode?.getComponent(Camera);
    const keyLight = keyLightNode?.getComponent(DirectionalLight);
    if (!cameraNode || !camera || !keyLight) {
      throw new Error('Combat scene requires a real camera and directional light');
    }
    this.cameraNode = cameraNode;
    this.keyLight = keyLight;
    camera.fov = 62;
    camera.near = 0.08;
    camera.far = 2400;
    // 清屏色从近纯黑 rgb(3,7,11) 抬成深空蓝：之前「飞出去一片死黑」、画面没有层次，
    // 是「没观感」的直接原因。只抬背景底色，不改任何模型/玩法。
    camera.clearColor = new Color(14, 23, 38, 255);
    keyLight.illuminance = 52000;
    keyLight.shadowEnabled = !sys.isBrowser && !this.touchOptimized;
    keyLight.shadowDistance = 180;
    keyLight.enableCSM = !sys.isBrowser && !this.touchOptimized;
    // 提亮环境光：此前场景 _skyIllum 仅 8500，暗部全死黑，战机/敌机/建筑看不清（用户「没观感」主因）。
    // 抬高 ambient 给所有材质一层基础亮度，不改变造型，只让画面「能看清、有层次」。
    try {
      const globals = scene.globals;
      if (globals?.ambient) {
        globals.ambient.skyIllum = 26000;
        globals.ambient.skyColor = new Vec4(0.32, 0.42, 0.52, 1);
        globals.ambient.groundAlbedo = new Vec4(0.17, 0.19, 0.22, 1);
      }
    } catch (error: unknown) {
      console.warn('[SpaceFight] ambient lift skipped', error);
    }
    this.applyGraphicsTier(this.graphicsTier);
    this.cockpitInterior = this.createCockpitInterior(cameraNode);

    const combatRoot = new Node('CombatRuntime');
    combatRoot.setParent(scene);
    const shipRoot = new Node('Ships');
    const projectileRoot = new Node('Projectiles');
    const feedbackRoot = new Node('CombatFeedback');
    const lootRoot = new Node('LootAndCargo');
    const worldRoot = new Node('WorldChunks');
    shipRoot.setParent(combatRoot);
    projectileRoot.setParent(combatRoot);
    feedbackRoot.setParent(combatRoot);
    lootRoot.setParent(combatRoot);
    worldRoot.setParent(combatRoot);
    this.worldRoot = worldRoot;

    console.info('[SpaceFight boot] loading essential ships');

    nativeTrace('boot: loading essential ships');
    this.shipPresenter = new ShipPresenter(shipRoot, this.graphicsProfile.maxVisibleEnemies);
    this.wingmanPresenter = new WingmanPresenter(shipRoot);
    this.wingmanPresenter.initialize();
    this.shipPresenter.setPlayerShipKind(resolveLoadout(readBrowserLoadout()).ship);
    const player = this.shipPresenter.initialize();
    // 让尾焰辉光每帧朝向相机（与 CombatVisuals 共用同一 CombatCamera 节点）。
    this.shipPresenter.setCamera(this.cameraNode);
    this.shipPresenter.sync(this.snapshot);
    this.updateCamera(this.snapshot);
    this.initializeOptionalProjectiles(projectileRoot);
    this.initializeOptionalCombatFeedback(feedbackRoot);
    this.initializeOptionalCombatVisuals(feedbackRoot, this.cameraNode);
    this.lootPresenter = new LootPresenter(lootRoot);
    this.gameAudio = new GameAudio(combatRoot);
    this.gameAudio.sync(this.snapshot);
    this.initializeOptionalEffects(combatRoot, player);

    this.nativeHud?.showBootState('正在装载战机与敌机', 0.78);
    const visualMode = await this.shipPresenter.ensurePlayerVisual();
    console.info(`[SpaceFight boot] combat visual mode: ${visualMode}`);
    nativeTrace('boot: combat visual mode');
    this.shipPresenter.applyPlayerSkin(readBrowserLoadout()?.skin);

    this.shipPresenter.sync(this.snapshot);
    this.initialized = true;
    void this.shipPresenter.loadInitialEnemyVisuals(this.snapshot).catch((error: unknown) => {
      console.error('[SpaceFight boot] initial enemy visuals are still loading', error);
    });
    this.dispatchCombatState(0, true);
    this.nativeHud?.showPreflight();
    this.cocosInput?.refreshInteractionState();
    dismissNativeLaunchScreen(runtimePlatform());
    console.info('[SpaceFight boot] combat presentation ready');
    nativeTrace('boot: combat presentation ready');
    dispatchBrowserEvent('spacefight:engine-ready');
    // 调试钩子（仅带 ?__sfwalk=1 时生效，正常玩家不会触发）：初始化后直接进站内行走，
    // 供无头浏览器复现/回归站内建模、相机与 HUD，避免每次都手动飞回前哨。
    // 原生 JSB 没有 URLSearchParams：改用安全读取，缺参数时只关掉调试钩子，不影响战斗。
    if (hasQueryParam('__sfwalk')) {
      // 用原生定时器而非 scheduleOnce：LaunchGate 未确认时 Cocos 主循环不 tick，
      // scheduleOnce 回调不会执行，debug 钩子就永远进不了站。
      window.setTimeout(() => {
        if (typeof document !== 'undefined') document.body.dataset.playing = 'true';
        this.pausedByLaunchGate = false;
        this.dockedAtOutpost = true;
        this.worldStreamer?.update(new Vec3(PRIMARY_OUTPOST_POSITION.x, PRIMARY_OUTPOST_POSITION.y, PRIMARY_OUTPOST_POSITION.z));
        this.enterStationWalk();
      }, 800);
    }
    // 存活心跳：轨迹文件已镜像到外部存储，可远程判断进程是否稳定跑过启动阶段。
    for (const delay of [0.5, 1.5, 3, 6]) {
      this.scheduleOnce(() => nativeTrace(`boot: alive ${delay}s`), delay);
    }
    this.scheduleOnce(
      () => this.initializeOptionalWorld(worldRoot, player),
      this.graphicsTier === 'low' ? 0.8 : 0,
    );
  }

  private initializeOptionalWorld(worldRoot: Node, player: Node): void {
    try {
      this.worldStreamer = new WorldStreamer(
        worldRoot,
        createWorldStreamProfile(this.graphicsProfile),
      );
      this.worldStreamer.update(player.worldPosition);
      console.info('[SpaceFight boot] world rendering ready');
      nativeTrace('boot: world rendering ready');
    } catch (error: unknown) {
      this.worldStreamer = null;
      console.error('[SpaceFight boot] world rendering unavailable; combat remains playable', error);
    }
  }

  private initializeOptionalProjectiles(projectileRoot: Node): void {
    try {
      this.projectilePresenter = new ProjectilePresenter(projectileRoot, {
        poolSize: this.graphicsProfile.projectilePoolSize,
        trails: this.graphicsProfile.projectileTrails,
        physics: this.graphicsTier === 'high',
      });
      console.info('[SpaceFight boot] projectile rendering ready');
      nativeTrace('boot: projectile rendering ready');
    } catch (error: unknown) {
      this.projectilePresenter = null;
      console.error('[SpaceFight boot] projectile rendering unavailable; combat remains playable', error);
    }
  }

  private initializeOptionalCombatFeedback(feedbackRoot: Node): void {
    try {
      this.combatFeedbackPresenter = new CombatFeedbackPresenter(
        feedbackRoot,
        this.graphicsProfile.feedbackPoolSize,
        this.graphicsProfile.feedbackLights && !sys.isBrowser,
      );
      console.info('[SpaceFight boot] combat feedback rendering ready');
      nativeTrace('boot: combat feedback rendering ready');
    } catch (error: unknown) {
      this.combatFeedbackPresenter = null;
      console.error('[SpaceFight boot] combat feedback rendering unavailable', error);
    }
  }

  /**
   * 贴图视觉层：星空背景 + 火球爆炸 + 炮口火光 + 命中火花。
   * 任何一步失败都只是「少一层特效」，绝不能影响战斗本身。
   */
  private initializeOptionalCombatVisuals(visualsRoot: Node, camera: Node): void {
    try {
      this.combatVisuals = new CombatVisuals(visualsRoot, this.graphicsProfile.shadows ? 24 : 8);
      this.combatVisuals.loadTextures();
      this.combatVisuals.attachStarfield(camera);
      console.info('[SpaceFight boot] combat visuals ready');
      nativeTrace('boot: combat visuals ready');
      logStage('战斗画面与特效就绪');
    } catch (error: unknown) {
      this.combatVisuals = null;
      console.error('[SpaceFight boot] combat visuals unavailable', error);
      logStage('特效层不可用', error instanceof Error ? error.message : '未知错误');
    }
  }

  private initializeOptionalEffects(combatRoot: Node, player: Node): void {
    try {
      if (this.graphicsTier === 'high' && !sys.isBrowser) {
        this.createFillLight(combatRoot);
        this.createDamageFeedback(player);
        this.createSpeedParticles(player);
      }
    } catch (error: unknown) {
      console.warn('[SpaceFight boot] optional combat effects disabled', error);
    }
  }

  private dispatchCombatState(deltaTime: number, force = false): void {
    // 教学提示按帧判定条件（位移/击落/拾取/停靠），放在节流 return 之前。
    this.updateTutorialStep();
    // 原生端 HUD 必须按帧刷新：此前 native 在这里直接 return，HUD 只在少数事件点
    // （换装/换任务/进出前哨）同步，导致返航进度环、前哨距离、血条等完全不实时 →
    // 表现为「返航没有动画」「不知道离前哨多远、进不去」。这里给原生端补上按帧同步。
    if (sys.isNative) {
      this.hudDispatchElapsed += deltaTime;
      if (!force && this.hudDispatchElapsed < 0.05) {
        return;
      }
      this.hudDispatchElapsed = 0;
      this.nativeHud?.syncCombat(this.snapshot);
      // 首飞校准开启时把玩家设为无敌：教学阶段不该被敌人打死
      // （校准面板是半透明全屏覆盖，实战仍在跑，否则新手一进场就被抡）。
      this.simulation.setPlayerInvulnerable(this.nativeHud?.isCalibrating ?? false);
      return;
    }
    if (typeof window === 'undefined') {
      return;
    }
    this.hudDispatchElapsed += deltaTime;
    if (!force && this.hudDispatchElapsed < 0.08) {
      return;
    }
    this.hudDispatchElapsed = 0;
    dispatchBrowserEvent('spacefight:combat-state', {
      tick: this.snapshot.tick,
      health: this.snapshot.player.health,
      shield: this.snapshot.player.shield,
      energy: this.snapshot.player.energy,
      maxHealth: this.snapshot.player.maxHealth,
      maxShield: this.snapshot.player.maxShield,
      maxEnergy: this.snapshot.player.maxEnergy,
      weapon: this.snapshot.loadout.weapon,
      deviceAbility: { ...this.snapshot.deviceAbility },
      kills: this.snapshot.mission.kills,
      requiredKills: this.snapshot.mission.requiredKills,
      paused: this.snapshot.paused,
      cameraMode: this.snapshot.cameraMode,
      missionStatus: this.snapshot.mission.status,
      objective: {
        type: this.snapshot.mission.objectiveType,
        progress: this.snapshot.mission.progress,
        target: this.snapshot.mission.progressTarget,
        remainingHostiles: this.snapshot.enemies.length,
        escortHealth: this.snapshot.mission.escortHealth,
      },
      aimDistance: Math.hypot(
        this.snapshot.aimPoint.x - this.snapshot.player.position.x,
        this.snapshot.aimPoint.y - this.snapshot.player.position.y,
        this.snapshot.aimPoint.z - this.snapshot.player.position.z,
      ),
      aimPoint: { ...this.snapshot.aimPoint },
      wave: this.snapshot.mission.wave,
      sector: this.snapshot.mission.sector,
      sectorName: this.snapshot.mission.sectorName,
      eventName: this.snapshot.mission.eventName,
      expedition: { ...this.snapshot.expedition },
      cargo: { ...this.snapshot.cargo },
      navigation: { ...this.snapshot.navigation },
      dockedAtOutpost: this.dockedAtOutpost,
      spawnProtection: this.snapshot.player.spawnProtection,
      target: this.snapshot.target ? { ...this.snapshot.target } : null,
      combatEvents: this.pendingBrowserCombatEvents.map((event) => ({ ...event })),
      coop: this.coopRemote ? { ...this.coopRemote } : null,
    });
    this.pendingBrowserCombatEvents = [];
  }

  private createFillLight(parent: Node): void {
    const fillNode = new Node('EnvironmentFillLight');
    fillNode.setParent(parent);
    fillNode.setPosition(-8, 5, 6);
    const fill = fillNode.addComponent(SphereLight);
    fill.color = new Color(66, 154, 194, 255);
    fill.luminance = 1500;
    fill.range = 42;
    fill.size = 2.2;
  }

  private createDamageFeedback(player: Node): void {
    const feedbackNode = new Node('DamageFeedback');
    feedbackNode.setParent(player);
    const light = feedbackNode.addComponent(SphereLight);
    light.color = new Color(255, 38, 32, 255);
    light.range = 8;
    light.size = 0.2;
    light.luminance = 0;
    this.damageLight = light;
  }

  private createSpeedParticles(player: Node): void {
    const particleNode = new Node('SpeedParticles');
    particleNode.setParent(player);
    particleNode.setPosition(0, 0, 2.8);
    particleNode.setRotationFromEuler(0, 180, 0);
    const particles = particleNode.addComponent(ParticleSystem);
    particles.capacity = this.touchOptimized ? 72 : 160;
    particles.capacity = this.graphicsProfile.particleCapacity;
    particles.duration = 2;
    particles.loop = true;
    particles.playOnAwake = true;
    particles.startLifetime = constantCurve(0.55);
    particles.startSpeed = constantCurve(18);
    particles.startSizeX = constantCurve(0.035);
    particles.startSizeY = constantCurve(0.035);
    particles.startSizeZ = constantCurve(1.1);
    particles.startColor = constantColor(new Color(91, 211, 255, 170));
    particles.rateOverTime = constantCurve(this.touchOptimized ? 24 : 38);
    particles.rateOverTime.constant = this.graphicsParticleRate();
    particles.play();
    this.speedParticles = particles;
  }

  private createCockpitInterior(camera: Node): Node {
    const interior = new Node('CockpitInterior');
    interior.setParent(camera);
    const frame = cockpitMaterial(new Color(24, 34, 40, 255));
    const trim = cockpitMaterial(new Color(91, 108, 116, 255));
    const recess = cockpitMaterial(new Color(9, 17, 22, 255));
    const display = cockpitMaterial(new Color(32, 174, 196, 255));
    const displayDim = cockpitMaterial(new Color(20, 76, 86, 255));
    const warning = cockpitMaterial(new Color(232, 132, 37, 255));
    const part = (
      name: string,
      position: Vec3,
      size: Vec3,
      material: Material | null,
      rotation?: Vec3,
    ): void => {
      const node = new Node(name);
      node.setParent(interior);
      node.setPosition(position);
      if (rotation) node.setRotationFromEuler(rotation.x, rotation.y, rotation.z);
      const renderer = node.addComponent(MeshRenderer);
      renderer.mesh = utils.createMesh(primitives.box({
        width: size.x,
        height: size.y,
        length: size.z,
      }));
      if (material) renderer.setMaterial(material, 0);
    };
    const cylinderPart = (
      name: string,
      position: Vec3,
      radius: number,
      height: number,
      material: Material | null,
      rotation?: Vec3,
    ): void => {
      const node = new Node(name);
      node.setParent(interior);
      node.setPosition(position);
      if (rotation) node.setRotationFromEuler(rotation.x, rotation.y, rotation.z);
      const renderer = node.addComponent(MeshRenderer);
      renderer.mesh = utils.createMesh(primitives.cylinder(radius, radius, height, { radialSegments: 10 }));
      if (material) renderer.setMaterial(material, 0);
    };

    // Keep the central sight picture clear while the structure wraps the lower and outer view.
    part('Cockpit.Dashboard', new Vec3(0, -0.54, -1.02), new Vec3(1.64, 0.16, 0.54), frame, new Vec3(-8, 0, 0));
    part('Cockpit.Dashboard.Brow', new Vec3(0, -0.34, -1.21), new Vec3(0.68, 0.08, 0.15), trim, new Vec3(-15, 0, 0));
    part('Cockpit.Display.Center.Bezel', new Vec3(0, -0.4, -1.25), new Vec3(0.53, 0.055, 0.2), recess, new Vec3(-16, 0, 0));
    part('Cockpit.Display.Center', new Vec3(0, -0.368, -1.265), new Vec3(0.44, 0.018, 0.145), display, new Vec3(-16, 0, 0));
    part('Cockpit.Console.Left', new Vec3(-0.62, -0.48, -0.9), new Vec3(0.48, 0.16, 0.62), frame, new Vec3(-5, 12, -7));
    part('Cockpit.Console.Right', new Vec3(0.62, -0.48, -0.9), new Vec3(0.48, 0.16, 0.62), frame, new Vec3(-5, -12, 7));
    part('Cockpit.Display.Left.Bezel', new Vec3(-0.52, -0.415, -1.18), new Vec3(0.32, 0.05, 0.18), recess, new Vec3(-14, 12, 0));
    part('Cockpit.Display.Right.Bezel', new Vec3(0.52, -0.415, -1.18), new Vec3(0.32, 0.05, 0.18), recess, new Vec3(-14, -12, 0));
    part('Cockpit.Display.Left', new Vec3(-0.52, -0.382, -1.2), new Vec3(0.25, 0.016, 0.12), displayDim, new Vec3(-14, 12, 0));
    part('Cockpit.Display.Right', new Vec3(0.52, -0.382, -1.2), new Vec3(0.25, 0.016, 0.12), display, new Vec3(-14, -12, 0));
    part('Cockpit.Throttle.Rail', new Vec3(-0.72, -0.34, -0.77), new Vec3(0.08, 0.05, 0.38), warning, new Vec3(-12, 0, 0));
    part('Cockpit.Throttle.Handle', new Vec3(-0.72, -0.25, -0.82), new Vec3(0.13, 0.17, 0.1), frame, new Vec3(-12, 0, 0));
    for (let index = 0; index < 4; index += 1) {
      const offset = (index - 1.5) * 0.105;
      part(`Cockpit.Button.Left.${index + 1}`, new Vec3(-0.54 + offset, -0.31, -1.03), new Vec3(0.055, 0.028, 0.055), index === 0 ? warning : display);
      part(`Cockpit.Button.Right.${index + 1}`, new Vec3(0.54 + offset, -0.31, -1.03), new Vec3(0.055, 0.028, 0.055), index === 3 ? warning : display);
    }
    part('Cockpit.SwitchBank', new Vec3(0, -0.52, -0.72), new Vec3(0.42, 0.055, 0.12), frame);
    part('Cockpit.SwitchBank.Trim', new Vec3(0, -0.485, -0.72), new Vec3(0.35, 0.018, 0.075), trim);
    part('Cockpit.Strut.Left', new Vec3(-0.79, 0.02, -1.16), new Vec3(0.075, 1.28, 0.09), frame, new Vec3(0, 0, -16));
    part('Cockpit.Strut.Right', new Vec3(0.79, 0.02, -1.16), new Vec3(0.075, 1.28, 0.09), frame, new Vec3(0, 0, 16));
    part('Cockpit.CanopyRail.Left', new Vec3(-0.58, 0.46, -1.22), new Vec3(0.055, 0.62, 0.07), trim, new Vec3(0, 0, -51));
    part('Cockpit.CanopyRail.Right', new Vec3(0.58, 0.46, -1.22), new Vec3(0.055, 0.62, 0.07), trim, new Vec3(0, 0, 51));
    part('Cockpit.CanopyHeader', new Vec3(0, 0.71, -1.26), new Vec3(0.72, 0.055, 0.08), frame);
    cylinderPart('Cockpit.ControlStick.Shaft', new Vec3(0.43, -0.35, -0.68), 0.035, 0.3, trim, new Vec3(-18, 0, 8));
    part('Cockpit.ControlStick.Grip', new Vec3(0.46, -0.19, -0.73), new Vec3(0.12, 0.14, 0.09), frame, new Vec3(-12, -4, 6));
    cylinderPart('Cockpit.ControlStick.Trigger', new Vec3(0.42, -0.17, -0.79), 0.018, 0.07, warning, new Vec3(90, 0, 0));
    for (let index = 0; index < 5; index += 1) {
      part(`Cockpit.StatusStrip.${index + 1}`, new Vec3(-0.24 + index * 0.12, -0.455, -1.31), new Vec3(0.075, 0.012, 0.025), index === 4 ? warning : displayDim);
    }
    part('Cockpit.Warning.Left', new Vec3(-0.5, -0.42, -1.3), new Vec3(0.16, 0.035, 0.08), warning);
    part('Cockpit.Warning.Right', new Vec3(0.5, -0.42, -1.3), new Vec3(0.16, 0.035, 0.08), warning);
    interior.active = false;
    return interior;
  }

  private updateCamera(snapshot: CombatSnapshot): void {
    if (!this.cameraNode) {
      return;
    }
    // 站内自由行走由 updateWalkCamera 独占相机；其它刷新路径不得把镜头拉走。
    if (this.walkActive) {
      this.updateWalkCamera();
      return;
    }
    // 停靠期间所有刷新路径都必须保持站内机位，否则服务/发券后的 dispatchCombatState
    // 会把相机拉回追尾视角，玩家又看不到前哨内部了。
    if (this.dockedAtOutpost) {
      this.focusOutpostInterior();
      return;
    }
    const player = snapshot.player;
    const aimForward = computeAimRay({
      position: player.position,
      aimYaw: player.aimYaw,
      aimPitch: player.aimPitch,
    }).direction;
    const cockpit = snapshot.cameraMode === 'cockpit';
    const hullForward = computeAimRay({
      position: player.position,
      aimYaw: player.yaw,
      aimPitch: player.pitch,
    }).direction;
    const desired = cockpit && this.shipPresenter
      ? this.shipPresenter.cockpitWorldPosition
      // 拉近追尾距离：旧版 10 单位 + FOV 62 让机体只占画面中央很小一点，
      // 配合 ShipPresenter 的 COMBAT_VISUAL_SCALE 让玩家舰真正可辨、看得见涂装。
      : new Vec3(
        player.position.x - aimForward.x * 11.0,
        player.position.y - aimForward.y * 3 + 3.2,
        player.position.z - aimForward.z * 11.0,
      );
    // Reactive feel: recede the camera along aim on recoil and rattle it on impact.
    const recoil = this.recoilAmount();
    const shake = this.shakeAmount();
    // 注意：Cocos 3.x 已移除 `Vec3.mulScalar` 静态方法，必须手动相乘。
    if (recoil > 0 || shake > 0) {
      desired.add(new Vec3(
        aimForward.x * recoil,
        aimForward.y * recoil,
        aimForward.z * recoil,
      ));
      desired.add(new Vec3(
        this.shakeOffset.x * shake,
        this.shakeOffset.y * shake,
        this.shakeOffset.z * shake,
      ));
    }
    this.cameraNode.setWorldPosition(desired);
    if (this.cockpitInterior) this.cockpitInterior.active = cockpit;
    // 座舱视角把相机放进机体内部，必须隐藏外部模型，否则 near=0.08 直接穿模。
    this.shipPresenter?.setCockpitMode(cockpit);
    const camera = this.cameraNode.getComponent(Camera);
    if (camera) {
      // FOV = 基础值 + 命中冲击 + 速度扩张。
      // 之前固定 62/70，加速时视野完全不变 → 推背感全靠尾迹，机身毫无反应。
      const baseFov = cockpit ? 70 : COMBAT_FEEL.fovBase;
      const boostFov = COMBAT_FEEL.fovBoost
        * Math.max(0, this.snapshot.player.speedScale - 0.6) / 0.4;
      // 收紧 FOV 波动：宽屏（≈2.25:1）下 FOV 每被顶大一度，横向视野就明显外扩，
      // 连续开火/受击/加速会让画面「一抽一抽地往外拉」。给总 FOV 加上限，
      // 镜头在移动时保持稳定，不再越拉越伸。
      camera.fov = Math.min(baseFov + 3.5, baseFov + this.fovPunch + boostFov);
    }
    this.cameraNode.lookAt(cockpit
      ? new Vec3(
        desired.x + hullForward.x * 80,
        desired.y + hullForward.y * 80,
        desired.z + hullForward.z * 80,
      )
      : new Vec3(snapshot.aimPoint.x, snapshot.aimPoint.y, snapshot.aimPoint.z));
  }

  private updateDamageFeedback(snapshot: CombatSnapshot): void {
    const currentHealth = snapshot.player.health + snapshot.player.shield;
    if (currentHealth < this.previousHealth && this.damageLight) {
      this.damageLight.luminance = 1400;
      tween(this.damageLight)
        .to(0.16, { luminance: 0 })
        .start();
    }
    this.previousHealth = currentHealth;
  }

  private dispatchCombatFeedback(snapshot: CombatSnapshot): void {
    if (!this.platform?.capabilities.haptics || snapshot.combatEvents.length === 0) return;
    // 冲刺起手优先给强震：三重反馈里手柄那一重，和镜头/音效同拍。
    if (snapshot.combatEvents.some((event) => event.type === 'boost-burst' && event.source === 'player')) {
      void this.platform.haptic('weapon-heavy');
    } else if (snapshot.combatEvents.some((event) => event.type === 'shield-break')) {
      void this.platform.haptic('shield-break');
    } else if (snapshot.combatEvents.some((event) => event.type === 'destroyed' && event.source === 'player')) {
      void this.platform.haptic('weapon-heavy');
    } else if (snapshot.combatEvents.some((event) => event.type === 'hit' && event.source === 'player')) {
      void this.platform.haptic('impact-medium');
    }
  }

  /**
   * Cooperative multiplayer hook: stream the local pilot's presence to the
   * active transport (when present) at a throttled rate, and consume remote
   * presence so the renderer can place a friendly ship. Signals (join/ready)
   * are surfaced by re-arming the handler whenever the transport changes so a
   * later `setActiveCoopTransport` still works after a late scene load.
   */
  private syncCoopNetwork(deltaTime: number): void {
    const transport = activeCoopTransport();
    if (transport) {
      // 旧实现只在 handler 为 null 时绑定。第二局联机是同一个同步调用栈里
      // close()->setActive(null)->connect()->setActive(new)，中间没有一帧会让
      // transport 为 null，handler 因此一直绑在已被丢弃的旧连接上，presence 全丢。
      // 改成按 transport 实例比较，换连接就重新绑定。
      if (transport !== this.lastCoopTransport || !this.coopSignalHandler) {
        const handler = (message: CoopMessage): void => {
          // CoopMessage 是联合类型，TS 4.9 无法靠 `t` 判别式自动收窄，
          // 这里显式守卫出 presence 分支再交给 buffer。
          if ((message as CoopPresence).t === 'presence') {
            const presence = message as CoopPresence;
            this.coopPresenceBuffer.push(presence);
            this.coopRemote = this.coopPresenceBuffer.latest();
            // 共享战利品：远端击杀 → 本端协同补给，账本按 seq 幂等，防止重帧刷分。
            const result = reconcileSharedLoot(this.coopLootLedger, presence as RemotePresenceLike);
            this.coopLootLedger = result.ledger;
            if (result.credit > 0) {
              // 累加到独立补给池，返航结算并入货值（HUD 结算面板会显示总额）。
              this.coopSupportValue += result.credit;
            }
          }
        };
        this.coopSignalHandler = handler;
        transport.onMessage(handler);
        this.lastCoopTransport = transport;
        this.coopPresenceBuffer.clear();
        this.coopRemote = null;
      }
      this.coopStreamElapsed += deltaTime;
      if (this.coopStreamElapsed >= 0.16) {
        this.coopStreamElapsed = 0;
        this.coopSeq += 1;
        const player = this.snapshot.player;
        const forward = new Vec3(
          Math.sin(player.aimYaw) * Math.cos(player.aimPitch),
          Math.sin(player.aimPitch),
          Math.cos(player.aimYaw) * Math.cos(player.aimPitch),
        );
        // 用真实运动状态填充 presence，僚机才会像在飞而不是钉在原地：
        // 速度沿机头方向按 speedScale 推算（仿真内部速度单位与世界一致），
        // 开火/推进直接取本帧输入，不再写死 false。
        const speed = player.speedScale;
        const cmd = this.coopCommand;
        const presence: CoopPresence = {
          t: 'presence',
          seq: this.coopSeq,
          elapsed: this.snapshot.elapsed,
          health: player.health,
          shield: player.shield,
          energy: player.energy,
          score: player.score,
          position: { x: player.position.x, y: player.position.y, z: player.position.z },
          velocity: { x: forward.x * speed, y: forward.y * speed, z: forward.z * speed },
          forward: { x: forward.x, y: forward.y, z: forward.z },
          firing: Boolean(cmd?.primaryFire || cmd?.secondaryFire),
          boosting: Boolean(cmd?.boost),
        };
        transport.send(presence);
      }
    } else {
      this.coopSignalHandler = null;
      this.lastCoopTransport = null;
      this.coopPresenceBuffer.clear();
      this.coopRemote = null;
    }
  }

  // Kick the camera on firing and rattle it on damage for a punchy, tactile feel.
  private triggerCameraFeel(snapshot: CombatSnapshot, deltaTime: number): void {
    const events = snapshot.combatEvents;
    if (events.length === 0) {
      this.decayCameraFeel(deltaTime);
      return;
    }
    if (events[events.length - 1].id <= this.lastCameraEventId) {
      this.decayCameraFeel(deltaTime);
      return;
    }
    for (const event of events) {
      if (event.id <= this.lastCameraEventId) continue;
      this.lastCameraEventId = event.id;
      if (event.type === 'boost-burst' && event.source === 'player') {
        // 视频第三条「三重反馈」的镜头一重：起手震屏 0.2s + FOV 外扩，
        // 配合 GameAudio 的推进声与平台强震，让「那一下」明显有分量。
        this.applyShake(0.24, 0.32, BOOST_FEEL_TUNING.shakeSeconds);
        this.punchFov(BOOST_FEEL_TUNING.fovPunch);
      } else if (event.type === 'weapon-fired' && event.source === 'player') {
        this.applyRecoil(0.16, 0.09);
        this.punchFov(COMBAT_FEEL.fovPunchOnFire);
      } else if (event.type === 'hit' && event.source === 'player') {
        // Player lands a hit: short hit-stop + small snap for punch.
        this.hitStopRemaining = Math.max(this.hitStopRemaining, COMBAT_FEEL.hitStopOnHit);
        this.applyShake(PLAYER_HIT_TUNING.shakeLight * 0.32, 0.1, 0.14);
        this.punchFov(COMBAT_FEEL.fovPunchOnKill * 0.45);
      } else if (event.type === 'hit' && event.source === 'enemy') {
        // 挨打：震动随这一发伤害占比放大，重击才有「被打疼」的分量
        const ratio = Number(event.damage || 0) / Math.max(1, this.snapshot.player.maxHealth);
        const scale = Math.min(COMBAT_FEEL.shakeDamageScale, 1 + ratio * COMBAT_FEEL.shakeDamageScale);
        this.applyShake(
          PLAYER_HIT_TUNING.shakeLight * scale,
          0.16 * scale,
          0.24 * scale,
        );
        this.punchFov(COMBAT_FEEL.fovPunchOnHitTaken * scale);
      } else if (event.type === 'shield-break') {
        this.applyShake(PLAYER_HIT_TUNING.shakeShieldBreak, 0.3, 0.4);
        this.hitStopRemaining = Math.max(this.hitStopRemaining, COMBAT_FEEL.hitStopOnShieldBreak);
        this.punchFov(COMBAT_FEEL.fovPunchOnHitTaken * 1.4);
      } else if (event.type === 'destroyed' && event.source === 'enemy') {
        const isBoss = event.targetId ? this.snapshot.enemies.some(enemy => enemy.id === event.targetId) : false;
        this.applyShake(
          COMBAT_FEEL.shakeOnKill,
          COMBAT_FEEL.shakeOnKillDuration,
          0.5,
        );
        this.hitStopRemaining = Math.max(
          this.hitStopRemaining,
          isBoss ? COMBAT_FEEL.hitStopOnKillBoss : COMBAT_FEEL.hitStopOnKill,
        );
        this.punchFov(COMBAT_FEEL.fovPunchOnKill * (isBoss ? 1.8 : 1));
      } else if (event.type === 'destroyed' && event.source === 'player') {
        this.applyShake(0.26, 0.42, 0.6);
        this.punchFov(COMBAT_FEEL.fovPunchOnHitTaken * 2);
      } else if (event.type === 'weapons-swapped') {
        // 主副武器互换：轻微 FOV 冲击 + UI 提示音，强化换枪手感
        this.punchFov(COMBAT_FEEL.fovPunchOnWeaponSwap);
        this.gameAudio?.ui();
      }
    }
    this.decayCameraFeel(deltaTime);
  }

  // Set the camera pitch-back as a short recoil kick opposite to aim direction.
  private applyRecoil(forwardOffset: number, duration: number): void {
    this.recoilElapsed = 0;
    this.recoilDuration = duration;
    this.recoilDirection.set(-forwardOffset, forwardOffset * 0.45, forwardOffset * 0.2);
  }

  private applyShake(amplitude: number, strength: number, duration: number): void {
    this.shakeElapsed = 0;
    this.shakeDuration = duration;
    this.shakeStrength = Math.max(this.shakeStrength, strength);
    this.shakeOffset.set(
      (Math.random() - 0.5) * amplitude,
      (Math.random() - 0.5) * amplitude,
      (Math.random() - 0.5) * amplitude,
    );
  }

  /** FOV 冲击：累加一个正向尖峰，随后按 fovPunchDecay 回落 */
  private punchFov(amount: number): void {
    this.fovPunch = Math.max(this.fovPunch, amount);
  }

  private decayCameraFeel(deltaTime: number): void {
    if (this.recoilElapsed < this.recoilDuration) {
      this.recoilElapsed += deltaTime;
    }
    if (this.shakeElapsed < this.shakeDuration) {
      this.shakeElapsed += deltaTime;
      this.shakeStrength = Math.max(0, this.shakeStrength * (1 - deltaTime * 6));
    }
    if (this.hitStopRemaining > 0) {
      this.hitStopRemaining -= deltaTime;
    }
    if (this.fovPunch > 0) {
      this.fovPunch = Math.max(0, this.fovPunch - deltaTime * COMBAT_FEEL.fovPunchDecay);
    }
  }

  // Amplitude of the decayed recoil kick at the current moment in its timeline.
  private recoilAmount(): number {
    if (this.recoilElapsed >= this.recoilDuration) return 0;
    const t = this.recoilElapsed / this.recoilDuration;
    return Math.max(0, Math.sin((1 - t) * Math.PI)) * 1.6;
  }

  // Strength of the decaying camera shake at the current frame.
  private shakeAmount(): number {
    if (this.shakeElapsed >= this.shakeDuration) return 0;
    const t = this.shakeElapsed / this.shakeDuration;
    return this.shakeStrength * (1 - t);
  }

}

ccclass('CombatBootstrap')(CombatBootstrap);
