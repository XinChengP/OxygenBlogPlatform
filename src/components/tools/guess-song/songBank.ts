/**
 * 猜歌曲库与出题逻辑
 *
 * 曲库来源复用站内音乐播放器：
 * - 在线歌单（Meting）能拿到约 800+ 首，但音频 URL 约 20 分钟后失效
 * - 本地 public/music 固定 10 首，断网时仍可玩
 *
 * 这里只做纯数据整理，不碰 DOM / 音频 / 网络，方便单测和排查问题。
 */

import type { ProcessedAudioItem } from '@/types/music';
import {
  CalendarDays,
  Citrus,
  Dices,
  Headphones,
  Infinity as InfinityIcon,
  Music2,
  ScrollText,
  SkipBack,
  Sprout,
  Timer,
  Trophy,
  type LucideIcon,
} from 'lucide-react';

/** 一局题目数量；曲库不足时会自动缩减 */
export const QUESTIONS_PER_GAME = 10;

/** 每题选项数量（1 个正确 + 3 个干扰） */
export const OPTIONS_PER_QUESTION = 4;

/** 经典 / 歌词 / 综合模式的音频片段长度（秒） */
export const SNIPPET_SECONDS = 5;

/**
 * 前奏模式的片段长度（秒）
 *
 * 很多歌开头有大段纯伴奏或留白，5 秒经常整段没有可辨识的人声，
 * 玩起来像「点了播放却听不到东西」，所以单独放宽到 8 秒。
 */
export const INTRO_SNIPPET_SECONDS = 8;

/** 限时模式每题的作答时间（秒） */
export const TIMED_MODE_SECONDS = 15;

/** 限时模式答对时，剩余时间最多折算的额外分数 */
export const TIMED_BONUS_MAX = 50;

/** 五种玩法：经典听歌、前奏、歌词、综合、限时 */
export type GuessMode =
  | 'classic'
  | 'intro'
  | 'lyrics'
  | 'mixed'
  | 'timed'
  | 'daily'
  | 'endless';

export interface GuessSong {
  name: string;
  artist: string;
  url: string;
  cover?: string;
  lrc?: string;
}

/** 题目提示：音频片段 / 歌词 */
export type GuessPrompt =
  | { type: 'audio'; startRatio: number; seconds: number }
  | { type: 'lyrics'; line: string };

export interface GuessQuestion {
  /** 正确答案 */
  answer: GuessSong;
  /** 4 个选项（已洗牌） */
  options: string[];
  /** 本题以什么形式出题 */
  prompt: GuessPrompt;
}

export interface GuessModeConfig {
  id: GuessMode;
  label: string;
  description: string;
  icon: LucideIcon;
  rules: readonly string[];
}

export const GUESS_MODES: readonly GuessModeConfig[] = [
  {
    id: 'classic',
    label: '经典听歌',
    description: '听 5 秒副歌片段，猜出这首歌',
    icon: Headphones,
    rules: ['10 题一局', '副歌 5 秒', '4 选 1', '不限时'],
  },
  {
    id: 'intro',
    label: '前奏挑战',
    description: '只听开头 8 秒，还能认出来吗',
    icon: SkipBack,
    rules: ['10 题一局', '前奏 8 秒', '4 选 1', '不限时'],
  },
  {
    id: 'lyrics',
    label: '歌词猜歌',
    description: '看一句随机歌词，猜出这首歌',
    icon: ScrollText,
    rules: ['10 题一局', '看歌词', '4 选 1', '不限时'],
  },
  {
    id: 'mixed',
    label: '综合挑战',
    description: '听歌、歌词随机出题',
    icon: Dices,
    rules: ['10 题一局', '随机题型', '4 选 1', '不限时'],
  },
  {
    id: 'timed',
    label: '限时挑战',
    description: '每题 15 秒，答得越快加分越多',
    icon: Timer,
    rules: ['10 题一局', '每题 15 秒', '4 选 1', '速度加分'],
  },
  {
    id: 'daily',
    label: '每日挑战',
    description: '全站同一套题，每天零点刷新',
    icon: CalendarDays,
    rules: ['每天一局', '10 题', '全站同题', '次日刷新'],
  },
  {
    id: 'endless',
    label: '无尽挑战',
    description: '答错即结束，看你能连对多少首',
    icon: InfinityIcon,
    rules: ['答错即结束', '连对计分', '记录最长连对', '不限时'],
  },
];

export const DEFAULT_GUESS_MODE: GuessMode = 'classic';

export function getGuessModeConfig(mode: GuessMode): GuessModeConfig {
  return GUESS_MODES.find((item) => item.id === mode) ?? GUESS_MODES[0];
}

export interface GuessRank {
  title: string;
  comment: string;
  icon: LucideIcon;
}

/** Fisher-Yates 洗牌，返回新数组，不改动入参 */
export function shuffle<T>(
  items: readonly T[],
  random: () => number = Math.random
): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * 每日挑战的日期键（本地时区）
 *
 * 每天零点切换题目；同一个日期字符串同时充当随机种子和本地缓存键，
 * 保证「同一天、同一份曲库」下生成的题目顺序一致。
 */
export function getDailyKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** 字符串哈希（FNV-1a 变体），把日期映射成 32 位整数种子 */
export function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * mulberry32 伪随机数生成器
 *
 * 同一个种子每次产出完全相同的序列，用于每日挑战：
 * 不能直接用 Math.random，否则每次进页面题目都会变。
 */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 创建音频题提示
 *
 * @param intro 是否前奏模式：从 0 秒开始，否则从 25%–50% 处开始避开纯前奏
 * @param seconds 片段长度，默认按模式自动取 8 秒（前奏）或 5 秒（其他）
 * @param random 随机源，每日挑战传入种子随机数保证可复现
 */
export function createAudioPrompt(
  intro = false,
  seconds = intro ? INTRO_SNIPPET_SECONDS : SNIPPET_SECONDS,
  random: () => number = Math.random
): GuessPrompt {
  return {
    type: 'audio',
    // 前奏模式从 0 开始；普通模式避开前奏，落在主歌/副歌附近
    startRatio: intro ? 0 : 0.25 + random() * 0.25,
    seconds,
  };
}

/**
 * 单题得分
 *
 * 普通模式答对固定 100 分；
 * 限时模式在 100 分基础上，按剩余时间比例追加最多 TIMED_BONUS_MAX 分，
 * 这样"答得快"才真正有意义，而不是只看答对数。
 */
export function getQuestionScore(
  mode: GuessMode,
  correct: boolean,
  remainingRatio = 0
): number {
  if (!correct) return 0;
  if (mode !== 'timed') return 100;
  const ratio = Math.max(0, Math.min(1, remainingRatio));
  return 100 + Math.round(TIMED_BONUS_MAX * ratio);
}

/** 在线歌单里会混入占位曲目，猜歌没有任何意义，直接剔除 */
const IGNORED_TITLE_PATTERNS: readonly RegExp[] = [
  /^xxx/i,
  /^test$/i,
  /^demo$/i,
  /^未知/,
];

/**
 * 过滤不可播放项并按歌名去重。
 *
 * 在线歌单里可能混有空 URL、占位曲目、重复版本；
 * 猜歌只显示歌名，同名歌曲无法区分，直接保留第一条。
 */
export function normalizeSongBank(
  items: readonly ProcessedAudioItem[]
): GuessSong[] {
  const seen = new Set<string>();
  const bank: GuessSong[] = [];

  for (const item of items) {
    const name = item.name?.trim();
    const url = item.url?.trim();
    if (!name || !url) continue;
    if (IGNORED_TITLE_PATTERNS.some((pattern) => pattern.test(name))) continue;
    if (seen.has(name)) continue;

    seen.add(name);
    bank.push({
      name,
      artist: item.artist?.trim() || '洛天依',
      url,
      cover: item.cover?.trim() || undefined,
      lrc: item.lrc?.trim() || undefined,
    });
  }

  return bank;
}

export interface BuildQuestionsOptions {
  avoidNames?: readonly string[];
  count?: number;
  mode?: GuessMode;
  /** 随机源：每日挑战传入种子随机数；不传则用 Math.random */
  random?: () => number;
}

/**
 * 生成一局题目。
 *
 * 歌词模式只生成占位题干，真正的歌词由 hydrateLyricPrompts 异步补齐；
 * 补齐失败的题会退回音频题，保证游戏一定能开。
 */
export function buildQuestions(
  bank: readonly GuessSong[],
  options: BuildQuestionsOptions = {}
): GuessQuestion[] {
  const mode = options.mode ?? DEFAULT_GUESS_MODE;
  const random = options.random ?? Math.random;

  // 歌词模式优先使用有歌词的歌，素材不足时退回完整曲库
  let sourceBank = bank;
  if (mode === 'lyrics') {
    const withLrc = bank.filter((song) => Boolean(song.lrc));
    if (withLrc.length >= OPTIONS_PER_QUESTION) sourceBank = withLrc;
  }

  if (sourceBank.length < OPTIONS_PER_QUESTION) {
    return [];
  }

  const count = Math.min(options.count ?? QUESTIONS_PER_GAME, sourceBank.length);
  const avoid = new Set(options.avoidNames ?? []);

  // 只有避开之后仍够出题才真正避开，否则忽略上一局记录
  let pool = sourceBank.filter((song) => !avoid.has(song.name));
  if (pool.length < count) {
    pool = [...sourceBank];
  }

  const answers = shuffle(pool, random).slice(0, count);
  const allNames = sourceBank.map((song) => song.name);

  return answers.map((answer) => {
    const distractors = pickDistractorNames(allNames, answer.name, random);

    let prompt: GuessPrompt;
    if (mode === 'lyrics') {
      prompt = { type: 'lyrics', line: '' };
    } else if (mode === 'intro') {
      prompt = createAudioPrompt(true, undefined, random);
    } else if (mode === 'mixed') {
      prompt = createMixedPrompt(random);
    } else {
      // classic / timed / daily / endless 都用中段 5 秒片段
      prompt = createAudioPrompt(false, undefined, random);
    }

    return {
      answer,
      options: shuffle([answer.name, ...distractors], random),
      prompt,
    };
  });
}

/** 综合模式：音频 / 歌词各占一部分 */
function createMixedPrompt(random: () => number = Math.random): GuessPrompt {
  return random() < 0.5
    ? { type: 'lyrics', line: '' }
    : createAudioPrompt(false, undefined, random);
}

/**
 * 挑选干扰项
 *
 * 全库随机抽 3 个时，四个选项往往长短、风格差异极大，玩家不听歌靠排除法就能选。
 * 这里让大部分干扰项与正确答案字数接近（天依歌名多为 2-6 字，差 2 字已能看出不同），
 * 同时保底留一个远端干扰项，避免选项过于雷同。
 */
function pickDistractorNames(
  allNames: readonly string[],
  answerName: string,
  random: () => number = Math.random
): string[] {
  const needed = OPTIONS_PER_QUESTION - 1;
  const others = allNames.filter((name) => name !== answerName);

  // 先随机打乱再按字数差筛选，保证"相近池"内部本身也是随机的
  const near = shuffle(
    others.filter((name) => Math.abs(name.length - answerName.length) <= 2),
    random
  );
  const picked = near.slice(0, needed - 1);

  if (picked.length < needed) {
    const pickedSet = new Set(picked);
    const rest = shuffle(
      others.filter((name) => !pickedSet.has(name)),
      random
    );
    picked.push(...rest.slice(0, needed - picked.length));
  }

  return picked;
}

/** 结算评级：按答对比例给称号，题库不足 10 题时也不会误判 */
export function getRankTitle(correct: number, total: number): GuessRank {
  const ratio = total > 0 ? correct / total : 0;

  if (total > 0 && correct === total) {
    return {
      title: '天依本依',
      comment: '这题库怕不是你出的吧',
      icon: Trophy,
    };
  }
  if (ratio >= 0.8) {
    return {
      title: '资深锦依卫',
      comment: '平时没少单曲循环',
      icon: Music2,
    };
  }
  if (ratio >= 0.6) {
    return {
      title: '曲库常客',
      comment: '一半是熟悉的味道',
      icon: Headphones,
    };
  }
  if (ratio >= 0.3) {
    return {
      title: '路人听众',
      comment: '有几首确实耳熟',
      icon: Sprout,
    };
  }
  return {
    title: '下次一定',
    comment: '天依说她不认识你（bushi）',
    icon: Citrus,
  };
}

/**
 * 无尽模式评级
 *
 * 无尽模式没有固定总题数，用「连对数」评定比用比例更直观：
 * 门槛按 5 / 10 / 20 / 40 递增，覆盖从新手到硬核的区间。
 */
export function getEndlessRankTitle(streak: number): GuessRank {
  if (streak >= 40) {
    return {
      title: '天依本依',
      comment: '这已经不是猜歌，是背歌单了',
      icon: Trophy,
    };
  }
  if (streak >= 20) {
    return {
      title: '资深锦依卫',
      comment: '曲库在你脑子里跑了一圈',
      icon: Music2,
    };
  }
  if (streak >= 10) {
    return {
      title: '曲库常客',
      comment: '十连对起步，稳',
      icon: Headphones,
    };
  }
  if (streak >= 5) {
    return {
      title: '路人听众',
      comment: '已经能认出几首了',
      icon: Sprout,
    };
  }
  return {
    title: '下次一定',
    comment: '再来一次，这次先听清楚',
    icon: Citrus,
  };
}
