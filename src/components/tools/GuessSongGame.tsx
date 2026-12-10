'use client';

/**
 * 天依猜歌
 *
 * 一局 10 题，每题播放 5 秒片段，从 4 个歌名里选正确答案。
 * 休闲模式：不限时、可重复播放，选完手动进入下一题。
 *
 * 曲库与音频策略见 ./guess-song/songBank.ts 与 ./guess-song/useSnippetPlayer.ts。
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Check,
  ChevronRight,
  Disc3,
  Loader2,
  Music2,
  Play,
  Quote,
  RotateCcw,
  Sparkles,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import { musicConfigManager } from '@/utils/musicConfigManager';
import { cn } from '@/utils/cn';
import { useBodyScrollLock } from '@/hooks/useBodyScrollLock';
import {
  MOTION_DISTANCE,
  MOTION_DURATION,
  MOTION_EASE,
} from '@/utils/motion';
import live2dMessageManager from '@/utils/live2dMessageManager';
import {
  GuessSongMessages,
  getRandomMessage,
  renderMessageTemplate,
  type MessageConfig,
} from '@/setting/live2dMessages';
import {
  SnippetPlaybackError,
  useSnippetPlayer,
} from './guess-song/useSnippetPlayer';
import {
  buildQuestions,
  createAudioPrompt,
  DEFAULT_GUESS_MODE,
  getEndlessRankTitle,
  getGuessModeConfig,
  getQuestionScore,
  getRankTitle,
  GUESS_MODES,
  normalizeSongBank,
  OPTIONS_PER_QUESTION,
  QUESTIONS_PER_GAME,
  shuffle,
  TIMED_MODE_SECONDS,
  type GuessMode,
  type GuessQuestion,
  type GuessSong,
  type GuessPrompt,
} from './guess-song/songBank';
import { hydrateLyricPrompts } from './guess-song/lyrics';
import { buildDailyQuestions } from './guess-song/dailyChallenge';
import { useGuessShortcuts } from './guess-song/useGuessShortcuts';
import { useTimedCountdown } from './guess-song/useTimedCountdown';
import { playSongInGlobalPlayer } from './guess-song/playerBridge';
import { WrongAnswerList } from './guess-song/WrongAnswerList';
import { CollectionPanel } from './guess-song/CollectionPanel';
import {
  getModeStats,
  getTodayDailyRecord,
  readGuessSongStats,
  recordCollectedSong,
  saveGuessSongResult,
  type GuessSongStats,
} from './guess-song/storage';

type Phase = 'menu' | 'playing' | 'result';
type BankStatus = 'loading' | 'ready' | 'unavailable';
type LocalBankStatus = 'loading' | 'ready' | 'error';

/** 跳过本题用的哨兵值：不等于任何一个选项，但仍会进入「已揭晓」状态 */
const SKIPPED = '__skipped__';

/** 限时模式超时的哨兵值：和跳过一样判错，但揭晓区文案不同 */
const TIMEOUT = '__timeout__';

/**
 * 无尽模式一次预生成多少题
 *
 * 不真做「无限」：一次备 50 题已经远超普通玩家的连对能力，
 * 答完仍未答错（曲库较小时）会按「通关」结算，避免无限追加带来的状态复杂度。
 */
const ENDLESS_BATCH_SIZE = 50;

/**
 * 连对里程碑
 *
 * 只在刚达到这些数字时播报一次，替代普通的「答对」消息；
 * 如果每答对一题都夸一遍，看板娘会变成刷屏机器。
 */
const STREAK_MILESTONES: readonly number[] = [3, 5, 10, 20];

/** 图鉴收集里程碑：跨过这些数字时，结算后补一条收集提示 */
const COLLECT_MILESTONES: readonly number[] = [10, 50, 100, 300];

const PANEL_MOTION = {
  initial: { opacity: 0, y: MOTION_DISTANCE },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -MOTION_DISTANCE },
  transition: { duration: MOTION_DURATION, ease: MOTION_EASE },
};

/** 左侧提示文案：跟着题型变化 */
function getPromptHint(prompt: GuessPrompt): string {
  if (prompt.type === 'audio') {
    return prompt.startRatio === 0
      ? `听开头 ${prompt.seconds} 秒，可以反复播放`
      : `听 ${prompt.seconds} 秒片段，可以反复播放`;
  }
  return '看这句歌词，猜出歌名';
}

/**
 * 游戏面板容器
 *
 * 直接复用全站玻璃令牌 .glass-card-strong（border-color / box-shadow /
 * backdrop-filter / background 都由 --glass-* 统一提供），
 * 圆角取全站大面板档 rounded-2xl，避免出现全站唯一的 28px 圆角。
 */
const CARD_CLASS =
  'relative isolate overflow-hidden rounded-2xl border glass-card-strong';

/*
  按钮统一走全站圆角档 rounded-xl（与弹窗主 CTA 一致），
  主按钮渐变以品牌色 #66ccff 为中心向两端取亮/暗，
  保证按钮的"天依蓝"与 --primary 同源，而不是另起一套蓝。
*/
const PRIMARY_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8fdcff] via-[#66ccff] to-[#3fb0ea] px-6 py-2.5 text-sm font-semibold text-[#0b2b3c] shadow-[0_10px_24px_-12px_rgba(51,170,221,0.9)] transition hover:brightness-105 hover:shadow-[0_14px_30px_-12px_rgba(51,170,221,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:bg-none disabled:bg-muted/70 disabled:text-muted-foreground disabled:opacity-100 disabled:shadow-none';

const SECONDARY_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-border/70 bg-card/60 px-6 py-2.5 text-sm font-semibold text-foreground transition hover:border-primary/50 hover:text-primary-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:border-white/15 dark:bg-white/5';

const FOCUS_RING_CLASS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background';

/** 卡片顶部的一层天依蓝光晕，给玻璃面板一点纵深 */
function CardGlow() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-44 bg-[radial-gradient(80%_100%_at_50%_0%,rgba(102,204,255,0.2),transparent_70%)]"
    />
  );
}

/** 黑胶唱片：播放时旋转，答完题后露出封面 */
function VinylDisc({
  playing,
  revealed,
  cover,
}: {
  playing: boolean;
  revealed: boolean;
  cover?: string;
}) {
  const reduceMotion = useReducedMotion();

  return (
    <div className="relative h-28 w-28 sm:h-40 sm:w-40" aria-hidden="true">
      <div className="absolute inset-0 rounded-full bg-primary/20 blur-2xl" />
      <motion.div
        className="absolute inset-0 rounded-full shadow-2xl ring-1 ring-white/10"
        style={{
          background:
            'radial-gradient(circle at 35% 30%, #475569 0%, #1e293b 45%, #0f172a 100%)',
        }}
        animate={
          playing && !reduceMotion ? { rotate: 360 } : { rotate: 0 }
        }
        transition={
          playing && !reduceMotion
            ? { duration: 6, repeat: Infinity, ease: 'linear' }
            : { duration: 0.3 }
        }
      >
        <span className="absolute inset-3 rounded-full border border-white/5" />
        <span className="absolute inset-7 rounded-full border border-white/5" />
        <span className="absolute inset-11 rounded-full border border-white/5" />

        <div className="absolute inset-[29%] flex items-center justify-center overflow-hidden rounded-full border-2 border-white/10 bg-primary/15">
          <Disc3 className="h-8 w-8 text-primary" />
          {revealed && cover ? (
            <img
              src={cover}
              alt=""
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover"
              onError={(event) => {
                event.currentTarget.style.display = 'none';
              }}
            />
          ) : null}
        </div>

        <span className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-background ring-2 ring-black/20" />
      </motion.div>
    </div>
  );
}

/** 歌词题：把一句歌词做成题面 */
function LyricPrompt({ line }: { line: string }) {
  return (
    <div className="flex w-full flex-col items-center gap-2 rounded-xl border border-primary/20 bg-primary/[0.06] p-3">
      <Quote className="h-5 w-5 text-primary/60" aria-hidden="true" />
      <p className="line-clamp-5 font-heading text-sm italic leading-relaxed text-foreground sm:text-base">
        {line}
      </p>
      <span className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
        Lyrics
      </span>
    </div>
  );
}

/** 封面题：答题前高斯模糊，揭晓后还原 */
/** 播放时的均衡器动画 */
function Equalizer({ active }: { active: boolean }) {
  const reduceMotion = useReducedMotion();
  const bars = [0.55, 0.9, 0.7, 1, 0.5];

  return (
    <div className="flex h-8 items-end justify-center gap-1" aria-hidden="true">
      {bars.map((height, index) => (
        <motion.span
          key={index}
          className="w-1.5 origin-bottom rounded-full bg-primary"
          style={{ height: `${height * 100}%` }}
          animate={
            active && !reduceMotion
              ? { scaleY: [0.35, 1, 0.55, 0.85, 0.35] }
              : { scaleY: 0.35 }
          }
          transition={
            active && !reduceMotion
              ? {
                  duration: 0.9 + index * 0.08,
                  repeat: Infinity,
                  ease: 'easeInOut',
                  delay: index * 0.07,
                }
              : { duration: 0.2 }
          }
        />
      ))}
    </div>
  );
}

/** 顶部进度点：当前题加宽，答对绿、答错红 */
function ProgressDots({
  total,
  current,
  answers,
}: {
  total: number;
  current: number;
  answers: boolean[];
}) {
  return (
    <div className="flex items-center gap-1.5" aria-hidden="true">
      {Array.from({ length: total }).map((_, index) => {
        const state =
          index === current
            ? 'current'
            : answers[index] === true
              ? 'correct'
              : answers[index] === false
                ? 'wrong'
                : 'pending';

        return (
          <span
            key={index}
            className={cn(
              'h-2 rounded-full transition-all duration-300',
              state === 'current' && 'w-6 bg-primary',
              state === 'correct' && 'w-2 bg-emerald-400',
              state === 'wrong' && 'w-2 bg-rose-400',
              state === 'pending' && 'w-2 bg-border'
            )}
          />
        );
      })}
    </div>
  );
}

function StatBox({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-border/60 bg-card/50 px-3 py-2.5 text-center">
      <div className="text-lg font-bold leading-tight text-foreground tabular-nums">
        {value}
      </div>
      <div className="mt-0.5 text-[11px] text-muted-foreground">{label}</div>
    </div>
  );
}

export default function GuessSongGame() {
  const [phase, setPhase] = useState<Phase>('menu');
  const [localBank, setLocalBank] = useState<GuessSong[]>([]);
  const [localStatus, setLocalStatus] = useState<LocalBankStatus>('loading');
  const [onlineBank, setOnlineBank] = useState<GuessSong[]>([]);
  const [onlineStatus, setOnlineStatus] = useState<BankStatus>('loading');

  const [questions, setQuestions] = useState<GuessQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [selected, setSelected] = useState<string | null>(null);

  const [stats, setStats] = useState<GuessSongStats>(() => readGuessSongStats());
  const [isNewBest, setIsNewBest] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [mode, setMode] = useState<GuessMode>(DEFAULT_GUESS_MODE);
  const [isPreparing, setIsPreparing] = useState(false);
  // 本局累计得分：普通模式每题 100，限时模式按剩余时间追加速度奖励
  const [earnedScore, setEarnedScore] = useState(0);
  // 本题实际拿到的分数，用于揭晓区显示（限时模式含速度奖励，不是固定 100）
  const [lastGain, setLastGain] = useState(0);
  // 限时模式：倒计时是否已由「开始播放」触发；没播放就不走秒，也不给速度奖励
  const [timerStarted, setTimerStarted] = useState(false);
  // 退出本局的二次确认
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  // 错题回顾里刚点过「去听」的歌名，用于按钮短暂反馈
  const [playedWrongName, setPlayedWrongName] = useState<string | null>(null);
  // 每日挑战重玩标记：当天已挑战过时，本次只算练习，不写入记录
  const [isPracticeRun, setIsPracticeRun] = useState(false);

  // 退出确认是弹层，打开时锁住背景滚动，避免背后页面跟着滑
  useBodyScrollLock(showExitConfirm);

  const modeConfig = getGuessModeConfig(mode);
  const ModeIcon = modeConfig.icon;
  const modeStats = getModeStats(stats, mode);

  const startTokenRef = useRef(0);
  // 本局开始前的图鉴收集数：结算时用来判断是否跨过收集里程碑
  const collectedBeforeRef = useRef(0);
  // 退出确认弹窗与触发按钮：用于打开时聚焦、关闭时归还焦点
  const exitButtonRef = useRef<HTMLButtonElement>(null);
  const exitDialogRef = useRef<HTMLDivElement>(null);
  const preparingRef = useRef(false);

  const lastRefreshAtRef = useRef(0);
  // 音频刷新是异步的：完成时用户可能已经作答或进入下一题，用 ref 读取最新状态
  const indexRef = useRef(index);
  const selectedRef = useRef(selected);

  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  /*
    三个阶段（开始/答题/结算）内容高度不同。
    用 ResizeObserver 量内容高度，把外层容器的高度做成可过渡的数值，
    切换时就不会"啪"地一下跳高跳矮；卡片阴影挪到外层，避免被裁切。
  */
  const [cardHeight, setCardHeight] = useState<number | null>(null);
  const cardContentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = cardContentRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.height;
      if (typeof next === 'number' && next > 0) {
        setCardHeight(Math.round(next));
      }
    });

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const {
    status: snippetStatus,
    progress,
    error: snippetError,
    play,
    preload,
    stop,
    clearError,
  } = useSnippetPlayer();

  /** 读本地 10 首 + 拉在线歌单；两边并行，本地先就绪就能先开玩 */
  const loadBanks = useCallback(async () => {
    setLocalStatus('loading');
    setOnlineStatus('loading');

    const localPromise = musicConfigManager
      .getLocalProcessedAudioListAsync()
      .then((songs) => normalizeSongBank(songs))
      .catch(() => [] as GuessSong[]);

    const onlinePromise = musicConfigManager
      // 先用播放器已有的 2 分钟缓存，避免每次进页面都打第三方接口；
      // 真的遇到地址过期时，handleAudioFailure 会强制刷新并整局换新地址
      .loadOnlineProcessedAudioListAsync({ forceRefresh: false })
      .then((songs) => normalizeSongBank(songs))
      .catch(() => [] as GuessSong[]);

    const local = await localPromise;
    setLocalBank(local);
    setLocalStatus(
      local.length >= OPTIONS_PER_QUESTION ? 'ready' : 'error'
    );

    const online = await onlinePromise;
    setOnlineBank(online);
    setOnlineStatus(
      online.length >= OPTIONS_PER_QUESTION ? 'ready' : 'unavailable'
    );
  }, []);

  useEffect(() => {
    void loadBanks();
  }, [loadBanks]);

  const notifyTianyi = useCallback(
    (config: MessageConfig, data: Record<string, string> = {}) => {
      const text = renderMessageTemplate(getRandomMessage(config), data);
      live2dMessageManager.showMessage(text, config.duration, config.priority);
    },
    []
  );

  const onlineReady = onlineStatus === 'ready' && onlineBank.length >= OPTIONS_PER_QUESTION;
  const localReady = localStatus === 'ready' && localBank.length >= OPTIONS_PER_QUESTION;
  const canStart = onlineReady || localReady;

  const startGame = useCallback(
    async (useLocal: boolean) => {
      if (preparingRef.current) return;

      const bank = useLocal ? localBank : onlineBank;
      if (bank.length < OPTIONS_PER_QUESTION) {
        setNotice('曲库还没准备好，稍等一下再试～');
        return;
      }

      // 直接读一次最新存储，避免「刚玩完立刻再来一局」时 state 还没刷新
      const latestStats = readGuessSongStats();
      collectedBeforeRef.current = latestStats.collected.length;

      /*
        出题来源分流：
        - 每日挑战：走当天快照，保证同一天题目稳定（曲库更新也不会让题变掉）；
        - 无尽挑战：一次备 50 题，答错即止，不走「10 题一局」的固定配额；
        - 其余模式：常规 10 题。
      */
      let nextQuestions: GuessQuestion[];
      if (mode === 'daily') {
        nextQuestions = buildDailyQuestions(bank);
      } else {
        nextQuestions = buildQuestions(bank, {
          avoidNames: latestStats.lastRunNames,
          mode,
          count: mode === 'endless' ? ENDLESS_BATCH_SIZE : undefined,
        });
      }

      if (nextQuestions.length === 0) {
        setNotice('曲库里的歌不够出题，换一套曲库试试～');
        return;
      }

      // 歌词/综合模式要先把歌词抓回来；失败的题会自动退回音频题
      if (mode === 'lyrics' || mode === 'mixed') {
        const token = ++startTokenRef.current;
        preparingRef.current = true;
        setIsPreparing(true);
        setNotice('正在准备歌词…');

        try {
          nextQuestions = await hydrateLyricPrompts(nextQuestions);
        } catch {
          // 极端情况下保留占位题，下面会按音频题处理
        } finally {
          preparingRef.current = false;
          if (startTokenRef.current === token) {
            setIsPreparing(false);
          }
        }

        if (startTokenRef.current !== token) {
          return;
        }
      }

      stop();
      clearError();
      setStats(latestStats);
      setQuestions(nextQuestions);
      setIndex(0);
      setAnswers([]);
      setSelected(null);
      indexRef.current = 0;
      selectedRef.current = null;
      setIsNewBest(false);
      setEarnedScore(0);
      setLastGain(0);
      setTimerStarted(false);
      setIsPracticeRun(false);
      setNotice(null);
      setPhase('playing');

      notifyTianyi(GuessSongMessages.START, { mode: modeConfig.label });
    },
    [
      localBank,
      onlineBank,
      mode,
      modeConfig.label,
      stop,
      clearError,
      notifyTianyi,
    ]
  );

  const currentQuestion = questions[index] as GuessQuestion | undefined;

  /**
   * 限时模式超时
   *
   * 判错和「跳过」一致，但揭晓文案要区分开，
   * 否则玩家会以为自己点错了选项。
   */
  const handleTimeout = useCallback(() => {
    if (selectedRef.current !== null || !currentQuestion) return;

    stop();
    clearError();
    setNotice(null);
    setSelected(TIMEOUT);
    selectedRef.current = TIMEOUT;
    setLastGain(0);
    setAnswers((previous) => {
      const next = [...previous];
      next[index] = false;
      return next;
    });

    notifyTianyi(GuessSongMessages.TIMEOUT, {
      song: currentQuestion.answer.name,
    });
  }, [currentQuestion, index, stop, clearError, notifyTianyi]);

  // 只有限时模式、答题阶段、还没揭晓、且已经点过播放时才开始走秒
  // （倒计时按「开始播放」算，题目刚出现时给玩家留出准备时间）
  const countdown = useTimedCountdown({
    active:
      mode === 'timed' &&
      phase === 'playing' &&
      selected === null &&
      timerStarted,
    durationMs: TIMED_MODE_SECONDS * 1000,
    resetKey: index,
    onTimeout: handleTimeout,
  });

  // 音频真正进入播放状态的那一刻启动倒计时；重复播放不会重置已经开始的计时
  useEffect(() => {
    if (mode !== 'timed' || phase !== 'playing') return;
    if (snippetStatus === 'playing') {
      setTimerStarted(true);
    }
  }, [mode, phase, snippetStatus]);

  /**
   * 在线音频失效：先节流刷新一次歌单，把整局题目的签名 URL 都换新；
   * 刷新不到同一首时，换一首本局没出现过的歌，保证还能继续玩。
   */
  const handleAudioFailure = useCallback(
    async (question: GuessQuestion) => {
      if (selected !== null) {
        setNotice('这首音频暂时播不了，直接选一个答案或跳过这题吧～');
        return;
      }
      if (isRefreshing) return;

      let refreshed: GuessSong[] = [];
      const now = Date.now();

      if (now - lastRefreshAtRef.current >= 60_000) {
        lastRefreshAtRef.current = now;
        setIsRefreshing(true);
        setNotice('在线音频失效了，正在刷新曲库…');

        try {
          refreshed = normalizeSongBank(
            await musicConfigManager.loadOnlineProcessedAudioListAsync({
              forceRefresh: true,
            })
          );
        } catch {
          refreshed = [];
        } finally {
          setIsRefreshing(false);
        }

        if (refreshed.length >= OPTIONS_PER_QUESTION) {
          setOnlineBank(refreshed);
          setOnlineStatus('ready');

          // 整局都换成新签名 URL，避免后面每首歌都失败一次
          setQuestions((previous) =>
            previous.map((item) => {
              const fresh = refreshed.find(
                (song) => song.name === item.answer.name
              );
              return fresh ? { ...item, answer: fresh } : item;
            })
          );

          // 刷新期间用户可能已经作答或进入下一题，此时只保留新 URL，不再打扰
          if (indexRef.current !== index || selectedRef.current !== null) {
            return;
          }

          if (refreshed.some((song) => song.name === question.answer.name)) {
            setNotice('曲库已刷新，再点一次播放试试～');
            return;
          }
        }
      }

      if (indexRef.current !== index || selectedRef.current !== null) {
        return;
      }

      // 刷新失败或刷新后仍然没有这首：从可用曲库里换一首没出现过的歌
      const byName = new Map<string, GuessSong>();
      for (const song of [...refreshed, ...onlineBank, ...localBank]) {
        if (!byName.has(song.name)) {
          byName.set(song.name, song);
        }
      }

      const usedNames = new Set(questions.map((item) => item.answer.name));
      const pool = [...byName.values()];
      const replacement = shuffle(
        pool.filter((song) => !usedNames.has(song.name))
      )[0];

      if (!replacement) {
        setNotice('这首音频暂时播不了，直接选一个答案或跳过这题吧～');
        return;
      }

      const allNames = pool.map((song) => song.name);
      const distractors = shuffle(
        allNames.filter((name) => name !== replacement.name)
      ).slice(0, OPTIONS_PER_QUESTION - 1);

      if (distractors.length < OPTIONS_PER_QUESTION - 1) {
        setNotice('这首音频暂时播不了，直接选一个答案或跳过这题吧～');
        return;
      }

      const replacementQuestion: GuessQuestion = {
        answer: replacement,
        options: shuffle([replacement.name, ...distractors]),
        prompt: createAudioPrompt(false),
      };

      setQuestions((previous) =>
        previous.map((item, i) => (i === index ? replacementQuestion : item))
      );
      setNotice('这首歌的音频失效了，已为你换了一首，重新播放试试～');
    },
    [
      selected,
      isRefreshing,
      questions,
      index,
      onlineBank,
      localBank,
    ]
  );

  const handlePlay = useCallback(async () => {
    if (
      !currentQuestion ||
      currentQuestion.prompt.type !== 'audio' ||
      isRefreshing
    ) {
      return;
    }

    const prompt = currentQuestion.prompt;
    setNotice(null);
    try {
      await play(currentQuestion.answer, prompt.startRatio, prompt.seconds);
    } catch (error) {
      // 浏览器自动播放策略拦截时刷新曲库没有意义，直接让用户再点一次
      if (error instanceof SnippetPlaybackError && error.reason === 'blocked') {
        return;
      }
      await handleAudioFailure(currentQuestion);
    }
  }, [currentQuestion, isRefreshing, play, handleAudioFailure]);

  const handleSelect = useCallback(
    (option: string) => {
      if (selected !== null || !currentQuestion) return;

      const correct = option === currentQuestion.answer.name;
      // 限时模式按剩余时间追加速度奖励；没播放过片段（计时未开始）只给 100 分
      const gained = getQuestionScore(
        mode,
        correct,
        mode === 'timed' && timerStarted ? countdown.remainingRatio : 0
      );

      stop();
      clearError();
      setNotice(null);
      setSelected(option);
      selectedRef.current = option;
      setAnswers((previous) => {
        const next = [...previous];
        next[index] = correct;
        return next;
      });
      if (gained > 0) {
        setEarnedScore((previous) => previous + gained);
      }
      setLastGain(gained);

      if (correct) {
        // 答对即记入曲库图鉴；同步刷新 stats，让中途退出后菜单数字也是最新的
        recordCollectedSong(currentQuestion.answer.name);
        setStats(readGuessSongStats());

        /*
          答对反馈按情况分流，保证同一时刻只有一条消息：
          - 刚达到连对里程碑 → 连对消息（优先）
          - 限时模式答得快 → 速度消息
          - 其余 → 普通答对消息
        */
        let streak = 0;
        for (let i = answers.length - 1; i >= 0; i -= 1) {
          if (!answers[i]) break;
          streak += 1;
        }
        streak += 1; // 加上当前这一题

        const fastAnswer =
          mode === 'timed' && timerStarted && countdown.remainingRatio >= 0.5;

        if (STREAK_MILESTONES.includes(streak)) {
          notifyTianyi(GuessSongMessages.STREAK, { streak: String(streak) });
        } else if (fastAnswer) {
          notifyTianyi(GuessSongMessages.FAST, {
            song: currentQuestion.answer.name,
            // 模板写的是「只用了 N 秒」，要传已用时间（总时长 - 剩余），不是剩余时间
            seconds: String(Math.max(1, Math.round(TIMED_MODE_SECONDS - countdown.remainingMs / 1000))),
          });
        } else {
          notifyTianyi(GuessSongMessages.CORRECT, {
            song: currentQuestion.answer.name,
          });
        }
      } else {
        notifyTianyi(GuessSongMessages.WRONG, {
          song: currentQuestion.answer.name,
        });
      }
    },
    [
      selected,
      currentQuestion,
      stop,
      clearError,
      index,
      notifyTianyi,
      mode,
      timerStarted,
      answers,
      countdown.remainingRatio,
      countdown.remainingMs,
    ]
  );

  const handleSkip = useCallback(() => {
    if (selected !== null || !currentQuestion) return;

    stop();
    clearError();
    setNotice(null);
    setSelected(SKIPPED);
    selectedRef.current = SKIPPED;
    setLastGain(0);
    setAnswers((previous) => {
      const next = [...previous];
      next[index] = false;
      return next;
    });

    notifyTianyi(GuessSongMessages.WRONG, {
      song: currentQuestion.answer.name,
    });
  }, [selected, currentQuestion, stop, clearError, index, notifyTianyi]);

  const handleNext = useCallback(() => {
    stop();
    clearError();
    setNotice(null);

    /*
      结束条件按模式分流：
      - 无尽挑战：当前题答错（含跳过）即结束；答对则继续，题目池用完按通关结算；
      - 其余模式：答完固定题数结束。
    */
    const currentCorrect =
      currentQuestion !== undefined && selected === currentQuestion.answer.name;
    const reachedPoolEnd = index + 1 >= questions.length;
    const shouldFinish =
      mode === 'endless' ? !currentCorrect || reachedPoolEnd : reachedPoolEnd;

    if (shouldFinish) {
      // 无尽模式只算已出现的题；其他模式按整局题数
      const total =
        mode === 'endless' ? Math.max(1, index + 1) : questions.length;
      const correct = answers.filter(Boolean).length;
      const score = earnedScore;
      const answeredQuestions = questions.slice(0, total);
      // 本局答对的歌名，用于累积曲库图鉴
      const correctNames = answeredQuestions
        .filter((_, questionIndex) => answers[questionIndex])
        .map((question) => question.answer.name);

      /*
        每日挑战每天只记一次：今天已有记录时，本局视为练习局，
        不写入 localStorage，避免反复重玩刷高每日成绩。
      */
      const practice =
        mode === 'daily' && getTodayDailyRecord(readGuessSongStats()) !== null;

      // 练习局不写存储，图鉴数量取当前 state；正常局以保存后的统计为准
      let collectedCount = stats.collected.length;

      if (practice) {
        setIsPracticeRun(true);
        setPhase('result');
      } else {
        const result = saveGuessSongResult({
          mode,
          correct,
          score,
          total,
          answerNames: answeredQuestions.map(
            (question) => question.answer.name
          ),
          correctNames,
        });
        collectedCount = result.stats.collected.length;
        setStats(result.stats);
        setIsNewBest(result.isNewBest);
        setIsPracticeRun(false);
        setPhase('result');
      }

      // 结算称号在这里重新算一次：rank 派生值声明在下方，闭包里直接引用会踩 TDZ
      const rankTitle =
        mode === 'endless'
          ? getEndlessRankTitle(correct).title
          : getRankTitle(correct, total).title;

      // 每日挑战用专属收尾文案；其他模式用通用结算
      notifyTianyi(
        mode === 'daily'
          ? GuessSongMessages.DAILY_DONE
          : GuessSongMessages.FINISH,
        {
          correct: String(correct),
          total: String(total),
          score: String(score),
          rank: rankTitle,
          collected: String(collectedCount),
        }
      );

      // 图鉴刚跨过里程碑：补一条收集提示，消息系统会排在结算消息之后
      const crossedMilestone = COLLECT_MILESTONES.some(
        (milestone) =>
          collectedBeforeRef.current < milestone &&
          collectedCount >= milestone
      );
      if (!practice && crossedMilestone) {
        notifyTianyi(GuessSongMessages.COLLECT, {
          collected: String(collectedCount),
        });
      }
      return;
    }

    const nextIndex = index + 1;
    setIndex(nextIndex);
    indexRef.current = nextIndex;
    setSelected(null);
    selectedRef.current = null;
    setLastGain(0);
    setTimerStarted(false);
  }, [
    index,
    questions,
    answers,
    earnedScore,
    mode,
    selected,
    currentQuestion,
    stats,
    stop,
    clearError,
    notifyTianyi,
  ]);

  const handleRestart = useCallback(() => {
    void startGame(onlineStatus !== 'ready');
  }, [startGame, onlineStatus]);

  /** 回到菜单换模式；同时让正在进行的歌词准备失效 */
  const handleChangeMode = useCallback(() => {
    startTokenRef.current += 1;
    preparingRef.current = false;
    setIsPreparing(false);
    setNotice(null);
    // 重新读一次存储：本局中途答对的歌可能已写进图鉴
    setStats(readGuessSongStats());
    setPhase('menu');
  }, []);

  /** 退出本局：先把片段停掉再弹确认，避免确认框盖着音乐继续响 */
  const requestExit = useCallback(() => {
    stop();
    setShowExitConfirm(true);
  }, [stop]);

  /** 确认退出：本局进度不保存，直接回菜单 */
  const confirmExit = useCallback(() => {
    setShowExitConfirm(false);
    stop();
    clearError();
    setAnswers([]);
    setSelected(null);
    selectedRef.current = null;
    setEarnedScore(0);
    setLastGain(0);
    setTimerStarted(false);
    setNotice(null);
    handleChangeMode();
  }, [stop, clearError, handleChangeMode]);

  /** 本局答错的歌，按题目顺序给结算页的错题回顾 */
  const wrongSongs = useMemo(
    () =>
      questions
        .filter((_, questionIndex) => answers[questionIndex] === false)
        .map((question) => question.answer),
    [questions, answers]
  );

  /** 错题「去听」：交给站内播放器播整首，先停掉猜歌片段避免叠音 */
  const handlePlayWrongSong = useCallback(
    (song: GuessSong) => {
      stop();
      if (playSongInGlobalPlayer(song) === 'played') {
        setPlayedWrongName(song.name);
        setNotice(null);
      } else {
        setNotice('这首歌暂时不在播放器曲库里，稍后再试～');
      }
    },
    [stop]
  );

  // 「已开始」反馈两秒后自动消失，避免按钮一直停在完成态
  useEffect(() => {
    if (!playedWrongName) return;
    const timer = window.setTimeout(() => setPlayedWrongName(null), 2200);
    return () => window.clearTimeout(timer);
  }, [playedWrongName]);

  /**
   * 退出确认弹窗的键盘与焦点管理
   *
   * 与全站外链提醒弹窗保持同一套交互：
   * 打开时把焦点送进弹窗、Tab 在弹窗内循环、Esc 关闭，
   * 关闭后焦点归还触发按钮，键盘用户不会"丢位置"。
   */
  useEffect(() => {
    if (!showExitConfirm) return;

    const dialog = exitDialogRef.current;
    if (!dialog) return;

    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>('button:not([disabled])')
    );
    focusables[0]?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setShowExitConfirm(false);
        exitButtonRef.current?.focus();
        return;
      }
      if (event.key !== 'Tab' || focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showExitConfirm]);

  /** 取消退出：关闭弹窗并把焦点交还顶部退出按钮 */
  const handleCancelExit = useCallback(() => {
    setShowExitConfirm(false);
    exitButtonRef.current?.focus();
  }, []);

  // 题面出现时预取当前题与下一题的音频，点播放时少等首包
  useEffect(() => {
    if (phase !== 'playing') return;
    if (currentQuestion?.prompt.type === 'audio') {
      preload(currentQuestion.answer);
    }
    const nextQuestion = questions[index + 1];
    if (nextQuestion?.prompt.type === 'audio') {
      preload(nextQuestion.answer);
    }
  }, [phase, currentQuestion, questions, index, preload]);

  // 键盘操作：空格播放 / 数字选项 / 回车下一题 / Esc 退出
  // 确认弹层打开时先停用答题快捷键，避免 Esc 和弹层互相抢事件
  useGuessShortcuts({
    enabled: phase === 'playing' && !showExitConfirm,
    optionCount: currentQuestion?.options.length ?? 0,
    hasSelected: selected !== null,
    canPlay: Boolean(
      currentQuestion &&
        currentQuestion.prompt.type === 'audio' &&
        snippetStatus !== 'loading' &&
        !isRefreshing
    ),
    onPlay: () => {
      void handlePlay();
    },
    onSelect: (optionIndex) => {
      const option = currentQuestion?.options[optionIndex];
      if (option) handleSelect(option);
    },
    onNext: handleNext,
    onExit: requestExit,
  });

  const answeredCorrectCount = useMemo(
    () => answers.filter(Boolean).length,
    [answers]
  );

  const totalQuestions = questions.length;
  // 无尽模式没有固定题数，称号按连对数评定；其余模式按答对比例
  const rank = useMemo(
    () =>
      mode === 'endless'
        ? getEndlessRankTitle(answeredCorrectCount)
        : getRankTitle(answeredCorrectCount, totalQuestions),
    [mode, answeredCorrectCount, totalQuestions]
  );
  const RankIcon = rank.icon;

  // 今日每日挑战记录；用于菜单提示与「练习局」判定
  const dailyRecord = useMemo(() => getTodayDailyRecord(stats), [stats]);

  // 当前实际使用的曲库：图鉴分母跟随它，曲库更新后自动变化
  const activeBank = onlineReady ? onlineBank : localBank;

  const startLabel = onlineReady
    ? '开始游戏'
    : localReady
      ? onlineStatus === 'loading'
        ? '先用本地 10 首开玩'
        : '开始游戏（本地曲库）'
      : '曲库准备中…';

  const bankMessage = onlineReady
    ? `在线曲库已就绪 · ${onlineBank.length} 首`
    : localReady
      ? onlineStatus === 'loading'
        ? '在线曲库加载中，可先用本地曲库开玩'
        : `在线曲库不可用，本局使用本地曲库 · ${localBank.length} 首`
      : onlineStatus === 'loading'
        ? '曲库加载中…'
        : '曲库加载失败，请重试';

  const bankTone = onlineReady
    ? 'bg-emerald-400'
    : localReady
      ? 'bg-amber-400'
      : 'bg-rose-400';

  return (
    <>
    <div
      className="relative mx-auto w-full max-w-3xl overflow-hidden rounded-2xl shadow-[0_24px_70px_-30px_rgba(15,40,90,0.45)] transition-[height] duration-300 ease-out dark:shadow-[0_28px_70px_-24px_rgba(0,0,0,0.65)]"
      style={{ height: cardHeight != null ? `${cardHeight}px` : undefined }}
    >
      <div ref={cardContentRef}>
        <AnimatePresence mode="popLayout" initial={false}>
        {phase === 'menu' && (
          <motion.div
            key="menu"
            {...PANEL_MOTION}
            className={`${CARD_CLASS} p-6 sm:p-8`}
          >
            <CardGlow />
            <div className="flex flex-col items-center gap-6 text-center sm:flex-row sm:items-center sm:gap-8 sm:text-left">
              <div className="shrink-0">
                <VinylDisc playing={false} revealed={false} />
              </div>

              <div className="flex w-full flex-1 flex-col items-center sm:items-start">
                <span className="hidden items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary-strong sm:inline-flex">
                  <Music2 className="h-3 w-3" aria-hidden="true" />
                  Tianyi Music Quiz
                </span>

                <h2 className="mt-0 font-heading text-2xl font-bold text-foreground sm:mt-2 sm:text-3xl">
                  选一种玩法，猜歌名
                </h2>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
                  听副歌、听前奏、看歌词，或者来一局随机综合挑战；想要紧张感就试试限时。
                </p>

                <div className="mt-4 w-full">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                      选择模式
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {modeConfig.rules.slice(0, 2).join(' · ')}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {GUESS_MODES.map((item, itemIndex) => {
                      const active = item.id === mode;
                      const ItemIcon = item.icon;
                      // 模式数是奇数时，最后一张卡片横跨两列，避免出现半行空位
                      const isLastOdd =
                        GUESS_MODES.length % 2 === 1 &&
                        itemIndex === GUESS_MODES.length - 1;

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setMode(item.id)}
                          disabled={isPreparing}
                          aria-pressed={active}
                          className={cn(
                            'relative flex items-start gap-2 rounded-xl border p-2.5 text-left transition duration-200',
                            FOCUS_RING_CLASS,
                            isLastOdd && 'col-span-2',
                            active
                              ? 'border-primary/60 bg-primary/10 shadow-[0_8px_24px_-18px_rgba(51,170,221,0.8)]'
                              : 'border-border/60 bg-card/55 hover:-translate-y-0.5 hover:border-primary/30 hover:bg-primary/5 hover:shadow-card-hover'
                          )}
                        >
                          <span
                            className={cn(
                              'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm',
                              active ? 'bg-primary/20' : 'bg-primary/10'
                            )}
                            aria-hidden="true"
                          >
                            <ItemIcon className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
                          </span>
                          <span className="min-w-0 pr-2">
                            <span className="block text-xs font-semibold text-foreground">
                              {item.label}
                            </span>
                            {/*
                              描述固定占两行高度：
                              每日挑战会把这行换成「今日已完成 x/10」，
                              若只有一行文字，卡片会比其他模式矮一截
                            */}
                            <span className="mt-0.5 line-clamp-2 block min-h-[28px] text-[10px] leading-snug text-muted-foreground">
                              {/*
                                每日挑战把「今日是否完成」写进卡片描述：
                                描述区固定两行，切换模式时卡片高度不会变，
                                也省掉按钮下方额外一行提示
                              */}
                              {item.id === 'daily'
                                ? dailyRecord
                                  ? `今日已完成 ${dailyRecord.correct}/${dailyRecord.total}，重玩仅为练习`
                                  : '今天还没挑战，零点刷新题目'
                                : item.description}
                            </span>
                          </span>
                          {active && (
                            <Check
                              className="absolute right-2 top-2 h-3.5 w-3.5 text-primary"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-3 flex min-h-[20px] flex-wrap justify-center gap-1.5 sm:justify-start">
                  {modeConfig.rules.map((rule) => (
                    <span
                      key={rule}
                      className="rounded-full border border-border/60 bg-card/55 px-2 py-0.5 text-[10px] text-muted-foreground"
                    >
                      {rule}
                    </span>
                  ))}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs sm:justify-start">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 font-medium text-primary-strong">
                    <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                    {/* 三种模式的「最佳」含义不同：限时看分数、无尽看连对、其余看答对数 */}
                    {mode === 'timed'
                      ? `本模式最高 ${modeStats.bestScore} 分`
                      : mode === 'endless'
                        ? `最长连对 ${modeStats.bestCorrect} 首`
                        : `本模式最佳 ${modeStats.bestCorrect}/${QUESTIONS_PER_GAME}`}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-3 py-1 text-muted-foreground">
                    <Music2 className="h-3.5 w-3.5" aria-hidden="true" />
                    已玩 {modeStats.games} 局
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => void startGame(!onlineReady)}
                  disabled={!canStart || isPreparing}
                  className={`${PRIMARY_BUTTON_CLASS} mt-5 w-full px-8 py-3 sm:w-auto`}
                >
                  {isPreparing ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Play className="h-4 w-4" aria-hidden="true" />
                  )}
                  {isPreparing ? '正在准备歌词…' : startLabel}
                </button>

                <span className="mt-3 inline-flex max-w-full items-center justify-center gap-1.5 rounded-xl border border-border/60 bg-card/55 px-3 py-1 text-[11px] text-muted-foreground">
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${bankTone}`} />
                  {bankMessage}
                </span>

                {!canStart && onlineStatus === 'unavailable' && (
                  <button
                    type="button"
                    onClick={() => void loadBanks()}
                    className={`mt-2 text-xs text-primary-strong underline-offset-2 hover:underline ${FOCUS_RING_CLASS}`}
                  >
                    重新加载曲库
                  </button>
                )}

                {notice && (
                  <p
                    className="mt-3 text-xs text-amber-600 dark:text-amber-400"
                    role="status"
                  >
                    {notice}
                  </p>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {phase === 'playing' && currentQuestion && (
          <motion.div
            key="playing"
            {...PANEL_MOTION}
            className={`${CARD_CLASS} p-4 sm:p-6`}
          >
            <CardGlow />
            <div className="relative rounded-xl border border-border/60 bg-card/50 px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* 无尽模式没有固定题数，用「连对数 + 当前题号」代替进度点 */}
                {mode === 'endless' ? (
                  <span className="min-w-[132px] rounded-full bg-primary/10 px-3 py-1 text-center text-xs font-semibold text-primary-strong tabular-nums">
                    连对 {answeredCorrectCount} · 第 {index + 1} 题
                  </span>
                ) : (
                  <ProgressDots
                    total={questions.length}
                    current={index}
                    answers={answers}
                  />
                )}

                <div className="flex items-center gap-2">
                  {/*
                    限时模式的倒计时徽章
                    三种状态（待播放 / 计时中 / 已揭晓）都保留同样宽度的占位，
                    避免文案切换或元素消失让顶部条换行、卡片高度跟着跳
                  */}
                  {mode === 'timed' &&
                    (selected !== null ? (
                      <span
                        aria-hidden="true"
                        className="inline-flex w-[76px] items-center justify-center gap-1 rounded-full border border-border/60 bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground opacity-60"
                      >
                        <Timer className="h-3.5 w-3.5" />
                        —
                      </span>
                    ) : timerStarted ? (
                      <span
                        className={cn(
                          'inline-flex w-[76px] items-center justify-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums',
                          countdown.remainingRatio <= 0.34
                            ? 'bg-rose-500/10 text-rose-600 dark:text-rose-300'
                            : 'bg-primary/10 text-primary-strong'
                        )}
                      >
                        <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                        {Math.ceil(countdown.remainingMs / 1000)}s
                      </span>
                    ) : (
                      <span className="inline-flex w-[76px] items-center justify-center gap-1 rounded-full border border-border/60 bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground">
                        <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                        待播放
                      </span>
                    ))}

                  {/* 得分会从 0 涨到四位数，给个最小宽度避免每次加分把徽章撑宽 */}
                  <span className="min-w-[96px] rounded-full bg-primary/10 px-3 py-1 text-center text-xs font-semibold text-primary-strong tabular-nums">
                    得分 {earnedScore}
                  </span>

                  <button
                    ref={exitButtonRef}
                    type="button"
                    onClick={requestExit}
                    aria-label="退出本局"
                    title="退出本局（Esc）"
                    className={cn(
                      'inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground',
                      FOCUS_RING_CLASS
                    )}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/*
                限时模式的剩余时间进度条
                无论是否开始计时、是否已揭晓都保留这条轨道占位，
                只用透明度控制显隐——否则「开始计时」和「揭晓答案」两个时刻
                都会让顶部条高度变化，整个卡片跟着跳一下
              */}
              {mode === 'timed' && (
                <div
                  className={cn(
                    'mt-2 h-1 overflow-hidden rounded-full bg-muted transition-opacity duration-200',
                    selected === null && timerStarted
                      ? 'opacity-100'
                      : 'opacity-0'
                  )}
                  aria-hidden="true"
                >
                  <div
                    className={cn(
                      'h-full rounded-full transition-[width] duration-100',
                      countdown.remainingRatio <= 0.34
                        ? 'bg-rose-400'
                        : 'bg-primary'
                    )}
                    style={{
                      width: `${Math.max(0, countdown.remainingRatio * 100)}%`,
                    }}
                  />
                </div>
              )}
            </div>

            <motion.div
              key={index}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: MOTION_EASE }}
              className="mt-4 grid gap-5 sm:grid-cols-[176px_1fr] sm:items-stretch sm:gap-6"
            >
              {/* 左：题面（音频/歌词/封面）与播放控制 */}
              <div className="flex min-h-[300px] flex-col items-center rounded-xl border border-border/50 bg-gradient-to-b from-primary/[0.06] to-transparent p-2 text-center sm:min-h-[360px] sm:p-3">
                <div className="flex items-center justify-center gap-1 text-[11px] font-medium tracking-wide text-muted-foreground">
                  <ModeIcon className="h-3 w-3" strokeWidth={1.8} aria-hidden="true" />
                  <span>
                    {modeConfig.label} ·{' '}
                    {mode === 'endless'
                      ? `第 ${index + 1} 题`
                      : `第 ${index + 1} / ${questions.length} 题`}
                  </span>
                </div>

                <div className="flex w-full flex-1 flex-col items-center justify-center py-1">
                  {currentQuestion.prompt.type === 'audio' ? (
                    <>
                      <VinylDisc
                        playing={snippetStatus === 'playing'}
                        revealed={selected !== null}
                        cover={currentQuestion.answer.cover}
                      />

                      <div className="mt-2">
                        <Equalizer active={snippetStatus === 'playing'} />
                      </div>

                      <div className="mt-2 flex w-full flex-col items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handlePlay()}
                          disabled={snippetStatus === 'loading' || isRefreshing}
                          className={`${PRIMARY_BUTTON_CLASS} w-full px-4 py-2.5 disabled:cursor-wait`}
                        >
                          {snippetStatus === 'loading' || isRefreshing ? (
                            <Loader2
                              className="h-4 w-4 animate-spin"
                              aria-hidden="true"
                            />
                          ) : snippetStatus === 'playing' ? (
                            <Music2 className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Play className="h-4 w-4" aria-hidden="true" />
                          )}
                          {isRefreshing
                            ? '刷新曲库中…'
                            : snippetStatus === 'loading'
                              ? '缓冲中…'
                              : snippetStatus === 'playing'
                                ? '正在播放…'
                                : '播放片段'}
                        </button>

                        <div
                          className="h-1 w-full max-w-[144px] overflow-hidden rounded-full bg-muted"
                          aria-hidden="true"
                        >
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-primary via-[#4db8ff] to-[#0099cc] transition-[width] duration-150"
                            style={{ width: `${Math.round(progress * 100)}%` }}
                          />
                        </div>
                      </div>
                    </>
                  ) : (
                    <LyricPrompt line={currentQuestion.prompt.line} />
                  )}
                </div>

                <div className="mt-2 flex w-full flex-col items-center gap-2">
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    {getPromptHint(currentQuestion.prompt)}
                  </p>

                  {/* 桌面端键位提示：手机上没有物理键盘，直接隐藏 */}
                  <p className="hidden text-[10px] text-muted-foreground/80 sm:block">
                    空格播放 · 数字 1-4 选择 · 回车下一题 · Esc 退出
                  </p>

                  <button
                    type="button"
                    onClick={handleSkip}
                    disabled={selected !== null}
                    aria-hidden={selected !== null}
                    tabIndex={selected !== null ? -1 : 0}
                    className={cn(
                      'text-[11px] text-muted-foreground underline-offset-2 transition hover:text-foreground hover:underline',
                      FOCUS_RING_CLASS,
                      selected !== null && 'invisible'
                    )}
                  >
                    跳过这题
                  </button>

                  {(snippetError || notice) && (
                    <p
                      className="max-w-full text-xs leading-relaxed text-amber-600 dark:text-amber-400"
                      role="status"
                    >
                      {notice ?? snippetError}
                    </p>
                  )}
                </div>
              </div>

              {/* 右：选项、答案揭晓与下一题 */}
              <div className="flex min-w-0 flex-col justify-center sm:h-full sm:border-l sm:border-border/40 sm:pl-5">
                <div className="grid auto-rows-fr gap-2.5 sm:grid-cols-2">
                  {currentQuestion.options.map((option, optionIndex) => {
                    const revealed = selected !== null;
                    const isAnswer = option === currentQuestion.answer.name;
                    const isPicked = selected === option;

                    return (
                      <button
                        key={option}
                        type="button"
                        disabled={revealed}
                        title={option}
                        onClick={() => handleSelect(option)}
                        className={cn(
                          'flex h-14 items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-sm font-medium transition duration-200',
                          FOCUS_RING_CLASS,
                          !revealed &&
                            'border-border/70 bg-card/60 hover:-translate-y-0.5 hover:border-primary/60 hover:bg-primary/5 hover:shadow-[0_10px_24px_-16px_rgba(51,170,221,0.8)]',
                          revealed &&
                            isAnswer &&
                            'border-emerald-400/70 bg-emerald-500/10 text-emerald-700 shadow-[0_8px_24px_-18px_rgba(16,185,129,0.7)] dark:text-emerald-300',
                          revealed &&
                            isPicked &&
                            !isAnswer &&
                            'border-rose-400/70 bg-rose-500/10 text-rose-700 shadow-[0_8px_24px_-18px_rgba(244,63,94,0.7)] dark:text-rose-300',
                          revealed &&
                            !isAnswer &&
                            !isPicked &&
                            'border-border/50 bg-card/40 text-muted-foreground opacity-60'
                        )}
                      >
                        <span
                          className={cn(
                            'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                            revealed && isAnswer
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : revealed && isPicked
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                : 'bg-gradient-to-br from-primary/25 to-primary/5 text-primary-strong ring-1 ring-primary/20'
                          )}
                        >
                          {String.fromCharCode(65 + optionIndex)}
                        </span>
                        <span className="line-clamp-2 min-w-0 flex-1 leading-snug">
                          {option}
                        </span>
                        {revealed && isAnswer && (
                          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                        )}
                        {revealed && isPicked && !isAnswer && (
                          <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="flex min-h-20 flex-1 flex-col justify-center py-2 sm:py-3">
                  <AnimatePresence mode="wait" initial={false}>
                    {selected === null ? (
                      <motion.div
                        key="hint"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="flex items-center gap-2.5 rounded-xl border border-dashed border-border/60 bg-card/30 p-3 text-xs text-muted-foreground"
                      >
                        <Sparkles
                          className="h-4 w-4 shrink-0 text-primary/60"
                          aria-hidden="true"
                        />
                        {mode === 'timed'
                          ? timerStarted
                            ? '在倒计时结束前选一个答案，答得越快加分越多'
                            : `${TIMED_MODE_SECONDS} 秒倒计时会从播放开始，先听一段吧`
                          : '选一个答案，揭晓歌名和封面'}
                      </motion.div>
                    ) : (
                      <motion.div
                        key="reveal"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.25, ease: MOTION_EASE }}
                        className={cn(
                          'flex items-center gap-2.5 rounded-xl border border-l-4 bg-card/60 p-2.5',
                          selected === currentQuestion.answer.name
                            ? 'border-l-emerald-400'
                            : 'border-l-rose-400'
                        )}
                        aria-live="polite"
                      >
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary/10 ring-1 ring-border/60">
                          {currentQuestion.answer.cover ? (
                            <img
                              src={currentQuestion.answer.cover}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                              onError={(event) => {
                                event.currentTarget.style.display = 'none';
                              }}
                            />
                          ) : (
                            <Music2
                              className="h-5 w-5 text-primary"
                              aria-hidden="true"
                            />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-foreground">
                            {currentQuestion.answer.name}
                          </div>
                          <div className="truncate text-xs text-muted-foreground">
                            {currentQuestion.answer.artist}
                          </div>
                        </div>

                        <div
                          className={cn(
                            'ml-auto flex shrink-0 items-center gap-1 text-xs font-semibold',
                            selected === currentQuestion.answer.name
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          )}
                        >
                          {selected === currentQuestion.answer.name ? (
                            <>
                              <Check className="h-4 w-4" aria-hidden="true" />
                              答对 +{lastGain}
                            </>
                          ) : selected === SKIPPED ? (
                            <>
                              <X className="h-4 w-4" aria-hidden="true" />
                              已跳过
                            </>
                          ) : selected === TIMEOUT ? (
                            <>
                              <X className="h-4 w-4" aria-hidden="true" />
                              超时
                            </>
                          ) : (
                            <>
                              <X className="h-4 w-4" aria-hidden="true" />
                              正确答案
                            </>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <div className="flex">
                  <button
                    type="button"
                    onClick={handleNext}
                    disabled={selected === null}
                    className={`${PRIMARY_BUTTON_CLASS} w-full px-7`}
                  >
                    {/*
                      无尽模式答错（含跳过）后本局结束，按钮改成「查看结果」；
                      其余模式看是否到了最后一题。
                    */}
                    {mode === 'endless'
                      ? selected !== currentQuestion.answer.name
                        ? '查看结果'
                        : '下一题'
                      : index + 1 >= questions.length
                        ? '查看结果'
                        : '下一题'}
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}

        {phase === 'result' && (
          <motion.div
            key="result"
            {...PANEL_MOTION}
            className={`${CARD_CLASS} p-6 text-center sm:p-9`}
          >
            <CardGlow />
            <div className="relative mx-auto h-28 w-28">
              <Sparkles
                className="absolute -right-1 -top-1 h-4 w-4 text-primary/70"
                aria-hidden="true"
              />
              <Sparkles
                className="absolute -left-2 bottom-1 h-3 w-3 text-primary/50"
                aria-hidden="true"
              />
              <div className="flex h-full w-full flex-col items-center justify-center rounded-full border-[3px] border-primary/30 bg-[radial-gradient(circle_at_50%_0%,rgba(102,204,255,0.22),transparent_70%)] shadow-[0_0_40px_-12px_rgba(102,204,255,0.7)]">
                <span className="text-3xl font-bold leading-none text-foreground tabular-nums">
                  {answeredCorrectCount}
                  {mode !== 'endless' && (
                    <span className="text-base font-medium text-muted-foreground">
                      /{totalQuestions}
                    </span>
                  )}
                </span>
                <span className="mt-1 text-[11px] text-muted-foreground">
                  {mode === 'endless' ? '连对' : '答对'}
                </span>
              </div>
            </div>

            <div className="mt-4 text-primary drop-shadow-[0_4px_10px_rgba(15,40,90,0.2)]" aria-hidden="true">
              <RankIcon className="h-10 w-10" strokeWidth={1.5} />
            </div>
            <h2 className="mt-1 font-heading text-2xl font-bold text-foreground">
              {rank.title}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{rank.comment}</p>

            <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              <ModeIcon className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
              {modeConfig.label}
            </div>

            {/* 每日挑战重玩：当天记录已存在时的练习局提示 */}
            {isPracticeRun && (
              <p className="mt-3 text-xs text-amber-600 dark:text-amber-400">
                今日已挑战过，本局为练习，不计入记录
              </p>
            )}

            {isNewBest && (
              <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-1 text-xs font-medium text-amber-600 dark:text-amber-300">
                <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                新纪录！
              </div>
            )}

            {/* 无尽模式题数不固定，不画固定数量的进度点 */}
            {mode !== 'endless' && (
              <div className="mt-5 flex justify-center">
                <ProgressDots
                  total={totalQuestions}
                  current={-1}
                  answers={answers}
                />
              </div>
            )}

            <div className="mt-6 grid grid-cols-3 gap-2">
              <StatBox label="得分" value={earnedScore} />
              <StatBox
                label="本模式最佳"
                value={
                  mode === 'timed'
                    ? `${modeStats.bestScore} 分`
                    : mode === 'endless'
                      ? `${modeStats.bestCorrect} 首`
                      : `${modeStats.bestCorrect}/${QUESTIONS_PER_GAME}`
                }
              />
              <StatBox label="已玩" value={`${modeStats.games} 局`} />
            </div>

            {/* 错题回顾：点「去听」把整首交给站内播放器 */}
            <WrongAnswerList
              songs={wrongSongs}
              playedName={playedWrongName}
              onPlay={handlePlayWrongSong}
            />

            {notice && (
              <p
                className="mt-3 text-xs text-amber-600 dark:text-amber-400"
                role="status"
              >
                {notice}
              </p>
            )}

            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              <button
                type="button"
                onClick={handleRestart}
                disabled={isPreparing}
                className={`${PRIMARY_BUTTON_CLASS} px-7`}
              >
                {isPreparing ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                )}
                {isPreparing ? '正在准备…' : '再来一局'}
              </button>
              <button
                type="button"
                onClick={handleChangeMode}
                disabled={isPreparing}
                className={SECONDARY_BUTTON_CLASS}
              >
                换个模式
              </button>
            </div>

            <Link
              href="/tools"
              className="mt-3 inline-block text-xs text-muted-foreground underline-offset-2 transition hover:text-primary hover:underline"
            >
              回到小工具
            </Link>
          </motion.div>
        )}
        </AnimatePresence>
      </div>

      {/* 退出确认：答题中途想换模式时，不必再连跳十题 */}
      <AnimatePresence>
        {showExitConfirm && (
          <motion.div
            key="exit-confirm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
            onClick={handleCancelExit}
          >
            <motion.div
              ref={exitDialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="guess-exit-title"
              initial={{ scale: 0.94, y: 8 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 4 }}
              transition={{ duration: 0.18, ease: MOTION_EASE }}
              onClick={(event) => event.stopPropagation()}
              className="w-full max-w-sm rounded-2xl border border-border bg-card/95 p-5 text-left shadow-2xl backdrop-blur-md"
            >
              <h3
                id="guess-exit-title"
                className="font-heading text-lg font-bold text-foreground"
              >
                退出本局？
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                本局进度和得分不会保存，也不会记入最佳记录。
              </p>
              <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={handleCancelExit}
                  className={SECONDARY_BUTTON_CLASS}
                >
                  继续答题
                </button>
                <button
                  type="button"
                  onClick={confirmExit}
                  className={PRIMARY_BUTTON_CLASS}
                >
                  退出本局
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>

    {/* 曲库图鉴独立卡片：常驻在游戏面板下方，切换阶段时页面高度不会变化 */}
    <div className="mx-auto mt-4 w-full max-w-3xl">
      <CollectionPanel
        bank={activeBank}
        collected={stats.collected}
        // 答题与结算时收起，避免次要信息分散注意力；回菜单恢复玩家原来的展开状态
        forceCollapsed={phase !== 'menu'}
      />
    </div>
    </>
  );
}
