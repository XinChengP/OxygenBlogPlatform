/**
 * 猜歌本地成绩存储
 *
 * 猜歌暂不做云端排行榜，成绩只落在当前浏览器：
 * - 全局 bestCorrect / bestScore / games（兼容旧数据）
 * - modes：按玩法分别记录最佳与局数，菜单上显示「本模式最佳」
 * - lastRunNames：上一局出现过的歌名，在线曲库足够大时下一局优先避开
 * - collected：曲库图鉴，记录答对过的歌名（只增不减，曲库更新后新歌自动待收集）
 * - daily：每日挑战的当日记录（日期、答对、得分）
 *
 * 所有读写都包 try/catch：隐私模式、存储配额满、旧版本脏数据
 * 都不应该让游戏本身打不开。
 */

import {
  DEFAULT_GUESS_MODE,
  getDailyKey,
  GUESS_MODES,
  type GuessMode,
} from './songBank';

const VALID_MODES = new Set<string>(GUESS_MODES.map((mode) => mode.id));

/** 图鉴最多保留多少首歌名，防止异常数据把 localStorage 撑爆 */
const MAX_COLLECTED_SONGS = 3000;

export interface GuessModeStats {
  bestCorrect: number;
  bestScore: number;
  games: number;
}

/** 每日挑战的当日记录；日期不匹配即视为「今天还没挑战」 */
export interface DailyRecord {
  /** YYYY-MM-DD */
  date: string;
  correct: number;
  score: number;
  total: number;
}

export interface GuessSongStats {
  bestCorrect: number;
  bestScore: number;
  games: number;
  lastRunNames: string[];
  modes: Record<string, GuessModeStats>;
  /** 曲库图鉴：答对过的歌名，按加入顺序保存 */
  collected: string[];
  /** 最近一次每日挑战记录 */
  daily?: DailyRecord;
}

export interface SaveGuessSongResultInput {
  mode: GuessMode;
  correct: number;
  score: number;
  total: number;
  answerNames: string[];
  /** 本局答对的歌名，用于累积曲库图鉴 */
  correctNames?: string[];
}

const STORAGE_KEY = 'guess-song:stats:v1';

const EMPTY_STATS: GuessSongStats = {
  bestCorrect: 0,
  bestScore: 0,
  games: 0,
  lastRunNames: [],
  modes: {},
  collected: [],
};

const EMPTY_MODE_STATS: GuessModeStats = {
  bestCorrect: 0,
  bestScore: 0,
  games: 0,
};

/** 把任意值收敛成非负整数，避免 localStorage 里的脏数据把 UI 算崩 */
function toSafeInt(value: unknown, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.min(Math.floor(value), max);
}

/** 只保留非空字符串，并做长度裁剪，防止脏数据 */
function toStringList(value: unknown, limit: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of value) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || trimmed.length > 120) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }

  return result.slice(-limit);
}

function emptyStats(): GuessSongStats {
  // 每次返回新数组，避免共享 EMPTY_STATS.collected 的引用
  return { ...EMPTY_STATS, modes: {}, collected: [] };
}

export function readGuessSongStats(): GuessSongStats {
  if (typeof window === 'undefined') {
    return emptyStats();
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return emptyStats();
    }

    const parsed = JSON.parse(raw) as Partial<GuessSongStats> | null;
    if (!parsed || typeof parsed !== 'object') {
      return emptyStats();
    }

    const modes: Record<string, GuessModeStats> = {};
    if (parsed.modes && typeof parsed.modes === 'object') {
      for (const [key, value] of Object.entries(parsed.modes)) {
        if (!VALID_MODES.has(key)) continue;
        if (!value || typeof value !== 'object') continue;
        const modeValue = value as Partial<GuessModeStats>;
        modes[key] = {
          bestCorrect: toSafeInt(modeValue.bestCorrect, 999),
          bestScore: toSafeInt(modeValue.bestScore, 50000),
          games: toSafeInt(modeValue.games),
        };
      }
    }

    let daily: DailyRecord | undefined;
    if (parsed.daily && typeof parsed.daily === 'object') {
      const dailyValue = parsed.daily as Partial<DailyRecord>;
      if (typeof dailyValue.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dailyValue.date)) {
        daily = {
          date: dailyValue.date,
          correct: toSafeInt(dailyValue.correct, 999),
          score: toSafeInt(dailyValue.score, 50000),
          total: toSafeInt(dailyValue.total, 999),
        };
      }
    }

    return {
      // 无尽模式连对可能远超 10 题，上限放宽到 999
      bestCorrect: toSafeInt(parsed.bestCorrect, 999),
      bestScore: toSafeInt(parsed.bestScore, 50000),
      games: toSafeInt(parsed.games),
      lastRunNames: toStringList(parsed.lastRunNames, 40),
      modes,
      collected: toStringList(parsed.collected, MAX_COLLECTED_SONGS),
      daily,
    };
  } catch {
    return emptyStats();
  }
}

/** 今日的每日挑战记录；日期不匹配返回 null */
export function getTodayDailyRecord(
  stats: GuessSongStats
): DailyRecord | null {
  return stats.daily && stats.daily.date === getDailyKey()
    ? stats.daily
    : null;
}

/**
 * 把一首答对的歌记进曲库图鉴
 *
 * 答对即写，而不是等结算：中途退出、刷新页面也不会丢掉这次的收集；
 * 结算时 saveGuessSongResult 会再合并一次，两边都是幂等的。
 */
export function recordCollectedSong(songName: string): void {
  if (typeof window === 'undefined') return;

  const name = songName.trim();
  if (!name) return;

  const stats = readGuessSongStats();
  if (stats.collected.includes(name)) return;

  const next: GuessSongStats = {
    ...stats,
    collected: [...stats.collected, name].slice(-MAX_COLLECTED_SONGS),
  };

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 存储不可用只影响图鉴记录，不影响本局游戏
  }
}

export function getModeStats(
  stats: GuessSongStats,
  mode: GuessMode
): GuessModeStats {
  return stats.modes[mode] ?? EMPTY_MODE_STATS;
}

export function saveGuessSongResult(
  input: SaveGuessSongResultInput
): { stats: GuessSongStats; isNewBest: boolean } {
  const previous = readGuessSongStats();
  const total = Math.max(1, input.total);
  const correct = Math.min(Math.max(0, Math.floor(input.correct)), total);
  const score = Math.max(0, Math.floor(input.score));
  // 旧版本/HMR 可能传进 undefined，统一落到默认模式，避免出现 modes.undefined
  const mode: GuessMode = VALID_MODES.has(input.mode)
    ? input.mode
    : DEFAULT_GUESS_MODE;
  const previousMode = getModeStats(previous, mode);

  const isNewBest =
    (previousMode.games === 0 && correct > 0) ||
    correct > previousMode.bestCorrect ||
    (correct > 0 &&
      correct === previousMode.bestCorrect &&
      score > previousMode.bestScore);

  // 图鉴只增不减：曲库下架的歌名继续保留，重新上架时不用再答一次
  const collectedSet = new Set(previous.collected);
  for (const name of input.correctNames ?? []) {
    if (typeof name !== 'string') continue;
    const trimmed = name.trim();
    if (trimmed) collectedSet.add(trimmed);
  }

  const stats: GuessSongStats = {
    bestCorrect: Math.max(previous.bestCorrect, correct),
    bestScore: Math.max(previous.bestScore, score),
    games: previous.games + 1,
    lastRunNames: input.answerNames
      .filter(
        (name): name is string => typeof name === 'string' && name.length > 0
      )
      .slice(-40),
    modes: {
      ...previous.modes,
      [mode]: {
        bestCorrect: Math.max(previousMode.bestCorrect, correct),
        bestScore: Math.max(previousMode.bestScore, score),
        games: previousMode.games + 1,
      },
    },
    collected: [...collectedSet].slice(-MAX_COLLECTED_SONGS),
    // 每日挑战只在结束当天第一局时写入；重玩（练习局）由调用方跳过保存
    daily:
      mode === 'daily'
        ? { date: getDailyKey(), correct, score, total }
        : previous.daily,
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
    } catch {
      // 存储不可用时只影响「下次还记得」，本次结算照常展示
    }
  }

  return { stats, isNewBest };
}
