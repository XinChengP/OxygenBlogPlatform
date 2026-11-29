'use client';

/**
 * 每日挑战的题目快照
 *
 * 为什么不能只靠日期种子：
 * 曲库来自在线歌单，顺序和内容随时可能变（新歌上架、旧歌下架、接口返回顺序抖动），
 * 纯种子生成会导致「同一天早上和晚上题目不一样」。
 *
 * 所以这里在当天第一次进入时把题目快照写进 localStorage：
 * - 当天内重复进入直接按快照重建，题目与选项都稳定；
 * - 曲库新增歌曲不会影响当天题目（快照里没有新歌）；
 * - 快照里的某首歌被下架、无法重建时，才用种子重新生成整套并覆盖快照，
 *   优先保证「能玩」而不是「绝对固定」。
 */

import {
  buildQuestions,
  createSeededRandom,
  getDailyKey,
  hashSeed,
  QUESTIONS_PER_GAME,
  type GuessQuestion,
  type GuessSong,
} from './songBank';

const CACHE_KEY = 'guess-song:daily:v1';

/** 快照里保存的单题结构：只存重建所需的纯数据 */
interface DailySnapshotQuestion {
  answer: string;
  options: string[];
  startRatio: number;
  seconds: number;
}

interface DailyCachePayload {
  date: string;
  questions: DailySnapshotQuestion[];
}

/** 读取当天快照；日期不匹配或数据损坏时返回 null */
function readDailyCache(): DailyCachePayload | null {
  if (typeof window === 'undefined') return null;

  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<DailyCachePayload> | null;
    if (!parsed || parsed.date !== getDailyKey()) return null;
    if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
      return null;
    }

    const questions: DailySnapshotQuestion[] = [];
    for (const item of parsed.questions) {
      if (!item || typeof item !== 'object') return null;
      if (typeof item.answer !== 'string' || !item.answer) return null;
      if (!Array.isArray(item.options) || item.options.length < 2) return null;
      if (
        typeof item.startRatio !== 'number' ||
        typeof item.seconds !== 'number'
      ) {
        return null;
      }
      questions.push({
        answer: item.answer,
        options: item.options.filter(
          (option): option is string => typeof option === 'string'
        ),
        startRatio: item.startRatio,
        seconds: item.seconds,
      });
    }

    return { date: parsed.date, questions };
  } catch {
    return null;
  }
}

/** 把当天题目写成快照，失败的存储不影响游戏 */
function saveDailyCache(questions: readonly GuessQuestion[]): void {
  if (typeof window === 'undefined') return;

  const payload: DailyCachePayload = {
    date: getDailyKey(),
    questions: questions.map((question) => ({
      answer: question.answer.name,
      options: question.options,
      startRatio:
        question.prompt.type === 'audio' ? question.prompt.startRatio : 0,
      seconds: question.prompt.type === 'audio' ? question.prompt.seconds : 5,
    })),
  };

  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // 隐私模式或配额满：只影响当天稳定性，游戏照常开
  }
}

/**
 * 生成今天的每日挑战题目
 *
 * 优先按当天快照重建；快照缺失或有歌下架时，用日期种子重新生成并覆盖快照。
 */
export function buildDailyQuestions(
  bank: readonly GuessSong[]
): GuessQuestion[] {
  if (bank.length < 4) return [];

  const songByName = new Map(bank.map((song) => [song.name, song]));
  const cached = readDailyCache();

  if (cached) {
    const restored: GuessQuestion[] = [];
    for (const item of cached.questions) {
      const answer = songByName.get(item.answer);
      if (!answer) {
        // 有歌被下架：快照无法完整重建，直接走重新生成
        break;
      }
      restored.push({
        answer,
        options: item.options,
        prompt: {
          type: 'audio',
          startRatio: item.startRatio,
          seconds: item.seconds,
        },
      });
    }

    if (restored.length === cached.questions.length) {
      return restored;
    }
  }

  // 用日期做种子生成；同一天、同一份曲库下结果一致
  const random = createSeededRandom(hashSeed(getDailyKey()));
  const questions = buildQuestions(bank, {
    mode: 'classic',
    count: QUESTIONS_PER_GAME,
    random,
  });

  if (questions.length > 0) {
    saveDailyCache(questions);
  }

  return questions;
}
