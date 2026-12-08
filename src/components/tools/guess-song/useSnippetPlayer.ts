'use client';

/**
 * 猜歌片段播放器
 *
 * 为什么不复用全局 HowlerPlayerManager：
 * - 它只有一个 Howl 实例，任何 playAt/init 都会切掉侧边播放器正在听的歌；
 * - 它还会写入播放历史、抢占 Media Session，游戏用完不该留下这些副作用。
 *
 * 所以这里用独立的 HTMLAudioElement 播 5 秒片段：
 * 不影响全局播放器，也天然支持大文件 Range 请求。
 * 唯一需要协调的是「叠音」——片段播放期间暂停侧边播放器，结束后恢复。
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { getAssetPath } from '@/utils/assetUtils';
import { howlerPlayerManager } from '@/utils/howlerPlayerManager';
import { SNIPPET_SECONDS, type GuessSong } from './songBank';

export type SnippetStatus = 'idle' | 'loading' | 'playing';

export type SnippetPlaybackReason = 'blocked' | 'load' | 'timeout' | 'invalid';

/** 带失败原因的错误：浏览器拦截播放时不需要刷新曲库，直接提示重试即可 */
export class SnippetPlaybackError extends Error {
  readonly reason: SnippetPlaybackReason;

  constructor(message: string, reason: SnippetPlaybackReason) {
    super(message);
    this.name = 'SnippetPlaybackError';
    this.reason = reason;
  }
}

export interface UseSnippetPlayerResult {
  status: SnippetStatus;
  progress: number;
  error: string | null;
  play: (
    song: GuessSong,
    startRatio: number,
    seconds?: number
  ) => Promise<void>;
  /** 预取某首歌的音频，点击播放时可直接复用，省掉首包等待 */
  preload: (song: GuessSong) => void;
  stop: () => void;
  clearError: () => void;
}

/** 元数据迟迟不返回时不要无限转圈 */
const LOAD_TIMEOUT_MS = 12000;

/** 预取缓存最多保留几首，超出时先销毁最早创建的，避免内存与流量无限增长 */
const PRELOAD_LIMIT = 3;

/** 把歌曲地址解析成 Audio 可用的绝对地址，getAssetPath 负责兼容部署 basePath */
function resolveAudioUrl(rawUrl: string): string {
  return new URL(getAssetPath(rawUrl), window.location.href).href;
}

/** 释放一个 audio 元素占用的解码与网络资源 */
function disposeAudio(audio: HTMLAudioElement): void {
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
}

export function useSnippetPlayer(): UseSnippetPlayerResult {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // 片段开始前侧边播放器是否在播；结束后只恢复「本来就在播」的情况
  const resumeMusicRef = useRef(false);
  // 每次 play/stop 自增，旧音频的异步回调据此失效
  const playTokenRef = useRef(0);
  // 预取缓存：题面一出现就把音频挂上，点击播放时直接复用同一个元素
  const preloadCacheRef = useRef<Map<string, HTMLAudioElement>>(new Map());

  const [status, setStatus] = useState<SnippetStatus>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const clearTimers = useCallback(() => {
    if (stopTimerRef.current) {
      clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    if (loadTimerRef.current) {
      clearTimeout(loadTimerRef.current);
      loadTimerRef.current = null;
    }
    if (progressTimerRef.current) {
      clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
  }, []);

  const restoreBackgroundMusic = useCallback(() => {
    if (!resumeMusicRef.current) return;
    resumeMusicRef.current = false;
    try {
      howlerPlayerManager.play();
    } catch {
      // 播放器没初始化或音频已销毁时忽略
    }
  }, []);

  const stopInternal = useCallback(
    (restoreMusic: boolean) => {
      playTokenRef.current += 1;
      clearTimers();

      const audio = audioRef.current;
      audioRef.current = null;
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }

      setStatus('idle');
      setProgress(0);

      if (restoreMusic) {
        restoreBackgroundMusic();
      }
    },
    [clearTimers, restoreBackgroundMusic]
  );

  const stop = useCallback(() => {
    stopInternal(true);
  }, [stopInternal]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  /**
   * 预取音频
   *
   * 只创建元素并挂着地址，不播放，所以不会触发自动播放策略；
   * 玩家真正点「播放片段」时，play() 会把它从缓存里取出来直接播。
   */
  const preload = useCallback((song: GuessSong) => {
    if (typeof window === 'undefined') return;

    // 开了省流量模式或网络极慢时不预取，避免白白消耗用户流量
    const connection = (
      navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
      }
    ).connection;
    if (connection?.saveData) return;
    if (connection?.effectiveType && /(^|-)2g$/.test(connection.effectiveType)) {
      return;
    }

    let resolved: string;
    try {
      resolved = resolveAudioUrl(song.url);
    } catch {
      return;
    }

    const cache = preloadCacheRef.current;
    if (cache.has(resolved)) return;

    // 缓存满了先丢最早的一首，保证只保留最近几题
    if (cache.size >= PRELOAD_LIMIT) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) {
        const oldest = cache.get(oldestKey);
        if (oldest) disposeAudio(oldest);
        cache.delete(oldestKey);
      }
    }

    const audio = new Audio();
    audio.preload = 'auto';
    audio.src = resolved;
    audio.load();
    cache.set(resolved, audio);
  }, []);

  const play = useCallback(
    async (song: GuessSong, startRatio: number, seconds = SNIPPET_SECONDS) => {
      // 重新播放时不恢复侧边音乐，避免中间闪一下上一首
      stopInternal(false);
      setError(null);

      const length = Math.max(1, seconds);
      const token = playTokenRef.current;

      let resolved: string;
      try {
        resolved = resolveAudioUrl(song.url);
      } catch {
        setStatus('idle');
        setError('音频地址无效，换一首试试');
        throw new SnippetPlaybackError('音频地址无效，换一首试试', 'invalid');
      }

      // 命中预取缓存就复用同一个元素：元数据可能已经在本地，点击后能立刻出声
      const preloadCache = preloadCacheRef.current;
      const preloaded = preloadCache.get(resolved);
      preloadCache.delete(resolved);

      const audio = preloaded ?? new Audio();
      audio.preload = 'auto';
      audio.volume = 0.85;
      if (!preloaded) {
        audio.src = resolved;
      }

      audioRef.current = audio;
      setStatus('loading');

      // 片段要盖过背景音乐，先暂停侧边播放器；只恢复原本正在播放的状态。
      // 注意不能只在 isPlayingState() 为 true 时暂停：主播放器可能还在加载
      // （playing 仍为 false），这时 pause() 会同时取消它 onload 后的自动播放，
      // 否则主播放器稍后开声会和片段叠成双音轨。
      try {
        if (howlerPlayerManager.isPlayerInitialized()) {
          // 连续播放多个片段时，第一次记下的“原本在播”状态不能被后面的片段覆盖
          resumeMusicRef.current =
            resumeMusicRef.current || howlerPlayerManager.isPlayingState();
          howlerPlayerManager.pause();
        }
      } catch {
        // 忽略播放器状态异常
      }

      await new Promise<void>((resolve, reject) => {
        let settled = false;
        let startTime = 0;

        const cleanupListeners = () => {
          audio.removeEventListener('loadedmetadata', onLoaded);
          audio.removeEventListener('error', onError);
          audio.removeEventListener('ended', onEnded);
        };

        const fail = (
          message: string,
          reason: SnippetPlaybackReason = 'load'
        ) => {
          if (settled) return;
          if (playTokenRef.current !== token) return;

          settled = true;
          cleanupListeners();
          if (loadTimerRef.current) {
            clearTimeout(loadTimerRef.current);
            loadTimerRef.current = null;
          }

          audio.pause();
          audio.removeAttribute('src');
          audio.load();
          if (audioRef.current === audio) {
            audioRef.current = null;
          }

          setStatus('idle');
          setProgress(0);
          setError(message);
          restoreBackgroundMusic();
          reject(new SnippetPlaybackError(message, reason));
        };

        const onError = () => {
          fail('音频加载失败，换一首试试');
        };

        const onEnded = () => {
          if (playTokenRef.current !== token) return;
          stopInternal(true);
          resolve();
        };

        const onLoaded = () => {
          if (settled || playTokenRef.current !== token) return;

          const duration = audio.duration;

          // 前奏模式 startRatio=0 时从 0 秒开始；普通模式避开前奏和结尾
          if (Number.isFinite(duration) && duration > length + 1) {
            if (startRatio <= 0) {
              startTime = 0;
            } else {
              const desired = duration * startRatio;
              startTime = Math.min(
                Math.max(5, desired),
                duration - length - 0.5
              );
            }
          }

          try {
            audio.currentTime = startTime;
          } catch {
            // 少数流媒体不允许 seek，仍从当前位置播放
          }

          audio
            .play()
            .then(() => {
              if (settled || playTokenRef.current !== token) return;

              settled = true;
              cleanupListeners();
              if (loadTimerRef.current) {
                clearTimeout(loadTimerRef.current);
                loadTimerRef.current = null;
              }

              setStatus('playing');
              setProgress(0);

              progressTimerRef.current = setInterval(() => {
                if (playTokenRef.current !== token) return;
                const elapsed = audio.currentTime - startTime;
                setProgress(
                  Math.max(0, Math.min(1, elapsed / length))
                );
              }, 120);

              stopTimerRef.current = setTimeout(() => {
                if (playTokenRef.current !== token) return;
                stopInternal(true);
              }, length * 1000);

              resolve();
            })
            .catch((playError: unknown) => {
              // 只有「浏览器自动播放策略拦截」才值得让用户再点一次，
              // 地址过期、格式不支持等情况交给上层换题或刷新曲库
              const errorName =
                playError instanceof DOMException ? playError.name : '';
              if (errorName === 'NotAllowedError') {
                fail('浏览器拦住了播放，再点一次播放片段', 'blocked');
                return;
              }
              fail('音频加载失败，换一首试试');
            });
        };

        loadTimerRef.current = setTimeout(() => {
          fail('音频加载超时，换一首试试', 'timeout');
        }, LOAD_TIMEOUT_MS);

        // 预取过的元素可能已经拿到元数据（甚至已经出错），
        // 这些情况下 loadedmetadata 不会再触发，需要立即走对应分支
        if (audio.error) {
          fail('音频加载失败，换一首试试');
          return;
        }
        if (audio.readyState >= 1) {
          // 1 = HAVE_METADATA，元素里已有 duration，可以直接 seek 播放
          onLoaded();
        } else {
          audio.addEventListener('loadedmetadata', onLoaded, { once: true });
        }
        audio.addEventListener('error', onError, { once: true });
        audio.addEventListener('ended', onEnded, { once: true });
      });
    },
    [restoreBackgroundMusic, stopInternal]
  );

  // 片段播放期间如果用户主动让主播放器开始播放（点歌、下一首、锁屏/耳机键等），
  // 主播放器优先：立刻停掉片段，避免两路声音同时响。
  useEffect(() => {
    const handleGlobalPlay = () => {
      if (audioRef.current) {
        stopInternal(false);
      }
    };

    howlerPlayerManager.addEventListener('play', handleGlobalPlay);
    return () => {
      howlerPlayerManager.removeEventListener('play', handleGlobalPlay);
    };
  }, [stopInternal]);

  // 离开页面时确保音频和定时器都释放；若暂停过侧边播放器则恢复
  useEffect(() => {
    const preloadCache = preloadCacheRef.current;
    return () => {
      stopInternal(true);
      // 还没被播放用掉的预取元素也一并销毁，避免离开页面后仍在后台缓冲
      for (const audio of preloadCache.values()) {
        disposeAudio(audio);
      }
      preloadCache.clear();
    };
  }, [stopInternal]);

  return { status, progress, error, play, preload, stop, clearError };
}
