import { sys } from 'cc';
import {
  EMPTY_CAREER,
  type AchievementDef,
  type CareerStats,
  type SortieScore,
  type SortieScoreInput,
  applySortie,
  newlyUnlocked,
  withAchievements,
} from './PilotCareer';

const KEY = 'spacefight.career.v1';
const STAKE_KEY = 'spacefight.bounty-stake.v1';
const MAX_RECEIPTS = 24;

interface CareerSave extends CareerStats {
  readonly receipts: readonly string[];
}

/**
 * 读生涯存档；旧档缺字段一律回落到 EMPTY_CAREER，绝不让坏档阻断开局。
 * achievements 以数值为准重新同步，避免历史版本漏标记。
 */
export function loadCareer(): CareerStats {
  try {
    const parsed = JSON.parse(sys.localStorage.getItem(KEY) || '{}') as Partial<CareerSave>;
    const merged: CareerStats = {
      totalSorties: Math.max(0, Math.floor(Number(parsed.totalSorties) || 0)),
      totalKills: Math.max(0, Math.floor(Number(parsed.totalKills) || 0)),
      totalCargoValue: Math.max(0, Math.floor(Number(parsed.totalCargoValue) || 0)),
      bestWave: Math.max(0, Math.floor(Number(parsed.bestWave) || 0)),
      bestScore: Math.max(0, Math.floor(Number(parsed.bestScore) || 0)),
      bestGrade: parsed.bestGrade === 'S' || parsed.bestGrade === 'A' || parsed.bestGrade === 'B' || parsed.bestGrade === 'C'
        ? parsed.bestGrade : '',
      streak: Math.max(0, Math.floor(Number(parsed.streak) || 0)),
      bestStreak: Math.max(0, Math.floor(Number(parsed.bestStreak) || 0)),
      rankPoints: Math.max(0, Math.floor(Number(parsed.rankPoints) || 0)),
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements.filter((x): x is string => typeof x === 'string') : [],
    };
    return withAchievements(merged);
  } catch (_) {
    return { ...EMPTY_CAREER };
  }
}

function save(stats: CareerStats, receipts: readonly string[]): CareerStats {
  const payload: CareerSave = { ...stats, achievements: [...stats.achievements], receipts: [...receipts].slice(-MAX_RECEIPTS) };
  sys.localStorage.setItem(KEY, JSON.stringify(payload));
  return stats;
}

function loadReceipts(): string[] {
  try {
    const parsed = JSON.parse(sys.localStorage.getItem(KEY) || '{}') as { receipts?: unknown };
    return Array.isArray(parsed.receipts) ? parsed.receipts.filter((x): x is string => typeof x === 'string') : [];
  } catch (_) {
    return [];
  }
}

/**
 * 结算一趟远征并落盘。receipt 幂等：重复返航（同一 tick/分数）不会重复累计。
 * 返回新统计 + 本次新解锁的成就，供 HUD 弹提示。
 */
export function recordSortie(
  score: SortieScore,
  input: Partial<SortieScoreInput> | null,
  receipt: string,
): { ok: boolean; stats: CareerStats; unlocked: AchievementDef[] } {
  if (!receipt) return { ok: false, stats: loadCareer(), unlocked: [] };
  const receipts = loadReceipts();
  if (receipts.includes(receipt)) return { ok: false, stats: loadCareer(), unlocked: [] };
  const before = loadCareer();
  const applied = withAchievements(applySortie(before, score, input));
  const unlocked = newlyUnlocked(before, applied);
  const stats = save(applied, [...receipts, receipt]);
  return { ok: true, stats, unlocked };
}

/** 高危悬赏押金：出击前下单（写入），返航或失败时由结算消费。 */
export function setBountyStake(amount: number): void {
  sys.localStorage.setItem(STAKE_KEY, String(Math.max(0, Math.round(amount))));
}

export function readBountyStake(): number {
  const raw = Number(sys.localStorage.getItem(STAKE_KEY) || '0');
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
}

export function clearBountyStake(): void {
  sys.localStorage.removeItem(STAKE_KEY);
}
