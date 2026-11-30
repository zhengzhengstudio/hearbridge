/**
 * 飞行员生涯：把王者段位、GTA 战绩墙、MC 成就、三角洲风险悬赏做成一套长线目标。
 *
 * 设计背景（0.13.52）：站内与战斗的循环虽然打通，但玩家的努力既不留盘也看不见——
 * 没有段位、没有评级、没有累计战绩，打完就归零。本模块提供纯数据的：
 * - 段位天梯：远征积分累积晋升（见习 → 王牌）
 * - 远征评级：按击杀/货值/波次/生存算 S/A/B/C，像王者局后 MVP
 * - 战绩统计：累计出击、击杀、货值、最佳波次、连续撤离
 * - 成就进度：把长线目标拆成可达成的短成就（MC 式即时成就感）
 * - 高危悬赏：下单后收益 ×1.8，撤离失败损失押金（安全箱保底 30%）
 *
 * core 层不依赖 `cc`：纯数据入、纯数据出，可单测。
 */

export type RankId = 'cadet' | 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' | 'ace';
export type SortieGrade = 'S' | 'A' | 'B' | 'C';

export interface RankTier {
  readonly id: RankId;
  readonly nameZh: string;
  readonly nameEn: string;
  readonly minPoints: number;
  /** HUD 颜色（十六进制，与 NativeCombatHud 的 HUD_* 常量同制式）。 */
  readonly color: number;
}

/** 段位天梯：门槛递增，王牌为终点。 */
export const RANK_TIERS: readonly RankTier[] = [
  { id: 'cadet', nameZh: '见习飞行员', nameEn: 'CADET', minPoints: 0, color: 0x9fb1bd },
  { id: 'bronze', nameZh: '青铜飞行员', nameEn: 'BRONZE', minPoints: 120, color: 0xb87333 },
  { id: 'silver', nameZh: '白银飞行员', nameEn: 'SILVER', minPoints: 320, color: 0xc8d4dc },
  { id: 'gold', nameZh: '黄金飞行员', nameEn: 'GOLD', minPoints: 640, color: 0xffc857 },
  { id: 'platinum', nameZh: '铂金飞行员', nameEn: 'PLATINUM', minPoints: 1100, color: 0x7fe3e0 },
  { id: 'diamond', nameZh: '钻石飞行员', nameEn: 'DIAMOND', minPoints: 1800, color: 0x8ab6ff },
  { id: 'ace', nameZh: '王牌飞行员', nameEn: 'ACE', minPoints: 2800, color: 0xff6b4a },
];

export interface RankProgress {
  readonly tier: RankTier;
  readonly next: RankTier | null;
  /** 当前段位内已累积积分。 */
  readonly current: number;
  /** 升到下一级需要的段位内积分（满级为 0）。 */
  readonly span: number;
  /** 0..1 进度，满级为 1。 */
  readonly ratio: number;
}

function clampNumber(value: unknown, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return Math.max(min, Math.min(max, n));
}

/** 按累计积分定位段位与段位内进度。 */
export function rankForPoints(points: number): RankProgress {
  const total = Math.max(0, Math.floor(clampNumber(points, 0, Number.MAX_SAFE_INTEGER)));
  let index = 0;
  for (let i = RANK_TIERS.length - 1; i >= 0; i -= 1) {
    if (total >= RANK_TIERS[i].minPoints) { index = i; break; }
  }
  const tier = RANK_TIERS[index];
  const next = index + 1 < RANK_TIERS.length ? RANK_TIERS[index + 1] : null;
  const span = next ? next.minPoints - tier.minPoints : 0;
  const current = next ? total - tier.minPoints : 0;
  return { tier, next, current, span, ratio: span > 0 ? clampNumber(current / span, 0, 1) : 1 };
}

/** 一趟远征的评分输入（全部来自真实快照，不编造）。 */
export interface SortieScoreInput {
  readonly kills: number;
  readonly cargoValue: number;
  readonly wave: number;
  /** 撤离时船体剩余比例 0..1。 */
  readonly hullRatio: number;
  /** 撤离时护盾剩余比例 0..1。 */
  readonly shieldRatio: number;
  /** 本趟是否挂了高危悬赏。 */
  readonly bounty: boolean;
  /** 是否成功撤离（失败时只记参与分，不给 S/A）。 */
  readonly extracted: boolean;
}

export interface SortieScore {
  readonly grade: SortieGrade;
  /** 综合表现分（仅用于决定评级，不直接发券）。 */
  readonly score: number;
  /** 本趟获得的段位积分。 */
  readonly points: number;
}

const GRADE_THRESHOLDS: readonly (readonly [SortieGrade, number])[] = [
  ['S', 220], ['A', 150], ['B', 90],
];

/**
 * 评分公式（可被单测锁定）：击杀 ×12 + 货值 ×0.6 + (波次-1)×25 + 生存×100 + 悬赏加成。
 * 生存 = 船体比例×0.6 + 护盾比例×0.4；成功撤离才乘生存分。
 */
export function gradeSortie(input: Partial<SortieScoreInput> | null): SortieScore {
  const kills = Math.max(0, Math.floor(clampNumber(input?.kills, 0, 10000)));
  const cargo = Math.max(0, clampNumber(input?.cargoValue, 0, 1000000));
  const wave = Math.max(1, Math.floor(clampNumber(input?.wave, 1, 1000)));
  const hull = clampNumber(input?.hullRatio, 0, 1);
  const shield = clampNumber(input?.shieldRatio, 0, 1);
  const bounty = input?.bounty === true;
  const extracted = input?.extracted !== false;
  const survival = hull * 0.6 + shield * 0.4;
  const raw = kills * 12 + cargo * 0.6 + (wave - 1) * 25 + (extracted ? survival * 100 : 0);
  const score = Math.round(raw * (bounty ? 1.25 : 1));
  let grade: SortieGrade = 'C';
  for (const [candidate, threshold] of GRADE_THRESHOLDS) {
    if (score >= threshold) { grade = candidate; break; }
  }
  // 三角洲铁律：没撤离成功，战利品就不算数。失败远征评级封顶 B，永远拿不到 S/A。
  if (!extracted && grade !== 'C') grade = 'B';
  const points = { S: 60, A: 40, B: 25, C: 12 }[grade] + (bounty ? 15 : 0);
  return { grade, score, points };
}

/** 跨局累计的生涯统计。 */
export interface CareerStats {
  readonly totalSorties: number;
  readonly totalKills: number;
  readonly totalCargoValue: number;
  readonly bestWave: number;
  readonly bestScore: number;
  readonly bestGrade: SortieGrade | '';
  readonly streak: number;
  readonly bestStreak: number;
  readonly rankPoints: number;
  /** 已达成成就 id（去重）。 */
  readonly achievements: readonly string[];
}

export const EMPTY_CAREER: CareerStats = {
  totalSorties: 0,
  totalKills: 0,
  totalCargoValue: 0,
  bestWave: 0,
  bestScore: 0,
  bestGrade: '',
  streak: 0,
  bestStreak: 0,
  rankPoints: 0,
  achievements: [],
};

/** 结算一趟后的新统计（纯函数，不修改入参）。失败会断连胜。 */
export function applySortie(stats: CareerStats, score: SortieScore, input: Partial<SortieScoreInput> | null): CareerStats {
  const kills = Math.max(0, Math.floor(clampNumber(input?.kills, 0, 10000)));
  const cargo = Math.max(0, Math.round(clampNumber(input?.cargoValue, 0, 1000000)));
  const wave = Math.max(0, Math.floor(clampNumber(input?.wave, 0, 1000)));
  const extracted = input?.extracted !== false;
  const streak = extracted ? stats.streak + 1 : 0;
  return {
    totalSorties: stats.totalSorties + 1,
    totalKills: stats.totalKills + kills,
    totalCargoValue: stats.totalCargoValue + cargo,
    bestWave: Math.max(stats.bestWave, wave),
    bestScore: Math.max(stats.bestScore, score.score),
    bestGrade: betterGrade(stats.bestGrade, score.grade),
    streak,
    bestStreak: Math.max(stats.bestStreak, streak),
    rankPoints: stats.rankPoints + Math.max(0, score.points),
    achievements: stats.achievements,
  };
}

const GRADE_ORDER: readonly SortieGrade[] = ['C', 'B', 'A', 'S'];

export function betterGrade(current: SortieGrade | '', next: SortieGrade): SortieGrade {
  if (!current) return next;
  return GRADE_ORDER.indexOf(next) > GRADE_ORDER.indexOf(current) ? next : current;
}

export type AchievementMetric = 'sorties' | 'kills' | 'cargo' | 'wave' | 'streak' | 'rankPoints' | 'gradeS';

export interface AchievementDef {
  readonly id: string;
  readonly nameZh: string;
  readonly nameEn: string;
  readonly metric: AchievementMetric;
  readonly target: number;
}

/** 成就表：每个都有明确、可解释的达成条件，不用随机事件糊弄玩家。 */
export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'first-flight', nameZh: '首次出击', nameEn: 'FIRST FLIGHT', metric: 'sorties', target: 1 },
  { id: 'five-sorties', nameZh: '熟门熟路', nameEn: 'REGULAR', metric: 'sorties', target: 5 },
  { id: 'hundred-kills', nameZh: '百发百中', nameEn: 'CENTURION', metric: 'kills', target: 100 },
  { id: 'cargo-1000', nameZh: '货运大亨', nameEn: 'HAULER', metric: 'cargo', target: 1000 },
  { id: 'wave-six', nameZh: '深入虎穴', nameEn: 'DEEP DIVER', metric: 'wave', target: 6 },
  { id: 'streak-three', nameZh: '三连撤离', nameEn: 'ON A ROLL', metric: 'streak', target: 3 },
  { id: 'grade-s', nameZh: '完美远征', nameEn: 'FLAWLESS', metric: 'gradeS', target: 1 },
  { id: 'gold-rank', nameZh: '黄金飞行员', nameEn: 'GOLD WING', metric: 'rankPoints', target: 640 },
];

export interface AchievementProgress {
  readonly def: AchievementDef;
  readonly current: number;
  readonly ratio: number;
  readonly done: boolean;
}

function metricValue(stats: CareerStats, metric: AchievementMetric): number {
  if (metric === 'sorties') return stats.totalSorties;
  if (metric === 'kills') return stats.totalKills;
  if (metric === 'cargo') return stats.totalCargoValue;
  if (metric === 'wave') return stats.bestWave;
  if (metric === 'streak') return stats.bestStreak;
  if (metric === 'rankPoints') return stats.rankPoints;
  return stats.bestGrade === 'S' ? 1 : 0;
}

/** 成就进度：供 HUD 画进度条；done 由数值判定，不依赖存档里的人工标记。 */
export function achievementProgress(stats: CareerStats): AchievementProgress[] {
  return ACHIEVEMENTS.map((def) => {
    const current = Math.max(0, Math.floor(metricValue(stats, def.metric)));
    return { def, current, ratio: clampNumber(current / def.target, 0, 1), done: current >= def.target };
  });
}

/** 找出本次结算新达成的成就（用于弹提示，像 MC 的成就弹窗）。 */
export function newlyUnlocked(before: CareerStats, after: CareerStats): AchievementDef[] {
  const already = new Set(before.achievements);
  return achievementProgress(after)
    .filter((entry) => entry.done && !already.has(entry.def.id))
    .map((entry) => entry.def);
}

/** 同步成就标记进存档（避免每次都从数值重算提示）。 */
export function withAchievements(stats: CareerStats): CareerStats {
  const ids = achievementProgress(stats).filter((entry) => entry.done).map((entry) => entry.def.id);
  return { ...stats, achievements: ids };
}

/** 高危悬赏：收益倍率与安全箱保底比例。失败只损失押金中未被保底的部分。 */
export const BOUNTY_PAYOUT_MULTIPLIER = 1.8;
export const BOUNTY_SAFEBOX_RATIO = 0.3;

export function bountyPayout(base: number, bounty: boolean): number {
  const value = Math.max(0, Math.round(clampNumber(base, 0, 1000000)));
  return bounty ? Math.round(value * BOUNTY_PAYOUT_MULTIPLIER) : value;
}

export function bountyLoss(stake: number): number {
  const value = Math.max(0, Math.round(clampNumber(stake, 0, 1000000)));
  // 死亡不全额清零：安全箱锁住 30%，损失剩余部分（三角洲式风险对冲）。
  return Math.round(value * (1 - BOUNTY_SAFEBOX_RATIO));
}
