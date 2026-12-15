'use client';

/**
 * 音乐馆页面使用的播放引擎 Hook
 *
 * 与悬浮播放器共用同一个 HowlerPlayerManager 单例：
 * - 页面只负责加载歌单与渲染 UI，真正的音频加载/播放/历史都交给管理器；
 * - 悬浮播放器若已在其他页面初始化，本 Hook 直接复用当前列表与播放状态；
 * - 用户在本页点歌时自动开启悬浮播放器（离开本页后仍能继续听、继续控制）。
 */

import { useCallback, useEffect, useMemo, useState } from 'react';

import HowlerPlayerManager from '@/utils/howlerPlayerManager';
import type { PlaybackErrorDetail } from '@/utils/howlerPlayerManager';
import { musicConfigManager } from '@/utils/musicConfigManager';
import {
  getMusicPlayerVisibility,
  setMusicPlayerVisibility,
} from '@/utils/musicPlayerVisibility';
import { setMusicSourcePreference } from '@/utils/musicSourcePreference';
import { emitMusicEvent } from '@/utils/live2dEventEmitter';
import type {
  MusicHistoryItem,
  PlayMode,
  ProcessedAudioItem,
} from '@/types/music';

/** 音乐馆页面的两个曲库来源 */
export type MusicSourceTab = 'local' | 'online';

/** 在线歌单加载状态 */
export type MusicOnlineStatus = 'loading' | 'ready' | 'failed';

export interface MusicEngine {
  /** 本地精选（构建期固定在 music.json 中的 10 首） */
  localSongs: ProcessedAudioItem[];
  /** 网易云在线歌单 */
  onlineSongs: ProcessedAudioItem[];
  /** 本地精选加载状态 */
  localStatus: 'loading' | 'ready';
  /** 在线歌单加载状态 */
  onlineStatus: MusicOnlineStatus;
  /** 管理器当前实际持有的播放列表（可能来自悬浮播放器上一次的切源） */
  playlist: ProcessedAudioItem[];
  /** 当前歌曲 */
  currentSong: ProcessedAudioItem | null;
  /** 当前歌曲在管理器列表中的索引 */
  currentIndex: number;
  /** 是否正在播放 */
  isPlaying: boolean;
  /** 是否正在加载音频 */
  isLoading: boolean;
  /** 播放模式 */
  playMode: PlayMode;
  /** 音量（0-1） */
  volume: number;
  /** 是否静音 */
  isMuted: boolean;
  /** 播放历史（最近 50 首） */
  history: MusicHistoryItem[];
  /** 最近一次播放错误 */
  error: string | null;
  /** 从指定曲库播放一首歌 */
  playSong: (song: ProcessedAudioItem, source: MusicSourceTab) => void;
  /** 从指定曲库第一首开始播放 */
  playAll: (source: MusicSourceTab) => void;
  /** 从指定曲库随机播放一首 */
  shufflePlay: (source: MusicSourceTab) => void;
  /** 播放 / 暂停 */
  toggle: () => void;
  /** 下一首 */
  next: () => void;
  /** 上一首 */
  prev: () => void;
  /** 跳转到指定秒数 */
  seek: (time: number) => void;
  /** 设置音量 */
  setVolume: (volume: number) => void;
  /** 切换静音 */
  toggleMute: () => void;
  /** 切换播放模式 */
  cyclePlayMode: () => void;
  /** 清空播放历史 */
  clearHistory: () => void;
  /** 清空错误提示 */
  clearError: () => void;
  /** 重新拉取在线歌单（忽略缓存） */
  reloadOnline: () => Promise<void>;
}

/** 歌曲稳定身份：与管理器内部的“歌名 + 歌手 + 来源”一致 */
function songKey(song: ProcessedAudioItem): string {
  return `${song.name}|${song.artist}|${song.source || 'local'}`;
}

/** 比较两个播放列表是否等价（顺序敏感） */
function arePlaylistsEqual(
  a: ProcessedAudioItem[],
  b: ProcessedAudioItem[]
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;

  for (let i = 0; i < a.length; i++) {
    if (songKey(a[i]) !== songKey(b[i])) return false;
  }

  return true;
}

/**
 * 在列表中查找歌曲
 *
 * 先按完整身份匹配；本地与在线可能收录同一首歌（来源不同），
 * 再退化为歌名 + 歌手匹配，避免“点了在线版却找不到”的情况。
 */
function findSongIndex(
  list: ProcessedAudioItem[],
  song: ProcessedAudioItem
): number {
  let index = list.findIndex(item => songKey(item) === songKey(song));
  if (index < 0) {
    index = list.findIndex(
      item => item.name === song.name && item.artist === song.artist
    );
  }
  return index;
}

/**
 * 音乐馆播放引擎
 */
export function useMusicEngine(): MusicEngine {
  const manager = useMemo(() => HowlerPlayerManager.getInstance(), []);

  const [localSongs, setLocalSongs] = useState<ProcessedAudioItem[]>([]);
  const [onlineSongs, setOnlineSongs] = useState<ProcessedAudioItem[]>([]);
  const [localStatus, setLocalStatus] = useState<'loading' | 'ready'>('loading');
  const [onlineStatus, setOnlineStatus] = useState<MusicOnlineStatus>('loading');

  const [playlist, setPlaylist] = useState<ProcessedAudioItem[]>([]);
  const [currentSong, setCurrentSong] = useState<ProcessedAudioItem | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [playMode, setPlayMode] = useState<PlayMode>('random');
  const [volume, setVolumeState] = useState(0.7);
  const [isMuted, setIsMuted] = useState(false);
  const [history, setHistory] = useState<MusicHistoryItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  /** 从管理器同步全部非高频状态 */
  const sync = useCallback(() => {
    setPlaylist(manager.getPlaylist());
    setCurrentSong(manager.getCurrentSong());
    setCurrentIndex(manager.getCurrentIndex());
    setIsPlaying(manager.isPlayingState());
    setIsLoading(manager.isLoadingState());
    setPlayMode(manager.getPlayMode());
    setVolumeState(manager.getVolume());
    setIsMuted(manager.isMuted());
    setHistory(manager.getHistory());
  }, [manager]);

  // ==================== 歌单加载 ====================

  useEffect(() => {
    let cancelled = false;

    const loadLibraries = async () => {
      // 本地歌单先到先显示，不阻塞在线歌单
      try {
        const local = await musicConfigManager.getLocalProcessedAudioListAsync();
        if (!cancelled) setLocalSongs(local);
      } catch {
        if (!cancelled) setLocalSongs([]);
      } finally {
        if (!cancelled) setLocalStatus('ready');
      }

      if (cancelled) return;

      try {
        const online = await musicConfigManager.loadOnlineProcessedAudioListAsync();
        if (cancelled) return;
        setOnlineSongs(online);
        setOnlineStatus(online.length > 0 ? 'ready' : 'failed');
      } catch {
        if (!cancelled) {
          setOnlineSongs([]);
          setOnlineStatus('failed');
        }
      }
    };

    void loadLibraries();

    return () => {
      cancelled = true;
    };
  }, []);

  // ==================== 管理器事件订阅 ====================

  useEffect(() => {
    sync();

    const syncHandler = () => sync();
    const stateEvents = [
      'play',
      'pause',
      'load',
      'listswitch',
      'song-change',
      'playlist-update',
      'volumechange',
      'play-mode-change',
      'history-update',
      'ended',
    ];

    stateEvents.forEach(event => manager.addEventListener(event, syncHandler));

    /*
      音乐馆页不挂载悬浮播放器，这里主动把播放/暂停广播给 Live2D：
      播放时进入静音模式，暂停时恢复消息，保证听歌期间不被看板娘打扰。
    */
    const emitCurrentPlayEvent = () => {
      const song = manager.getCurrentSong();
      if (song) {
        emitMusicEvent('play', { title: song.name, artist: song.artist });
      }
    };
    const handlePlayEvent = () => emitCurrentPlayEvent();
    const handlePauseEvent = () => emitMusicEvent('pause');
    manager.addEventListener('play', handlePlayEvent);
    manager.addEventListener('pause', handlePauseEvent);

    // 页面挂载时如果歌曲已经在播（例如从别的页面切回音乐馆），也要保持静音
    if (manager.isPlayerInitialized() && manager.isPlayingState()) {
      emitCurrentPlayEvent();
    }

    const handleError = (detail?: PlaybackErrorDetail) => {
      setError(detail?.message || '播放失败，请稍后再试');
    };
    manager.addEventListener('error', handleError);

    return () => {
      stateEvents.forEach(event => manager.removeEventListener(event, syncHandler));
      manager.removeEventListener('play', handlePlayEvent);
      manager.removeEventListener('pause', handlePauseEvent);
      manager.removeEventListener('error', handleError);
    };
  }, [manager, sync]);

  /**
   * 是否需要在离开本页后保留悬浮播放器入口。
   *
   * 音乐馆自己有一套完整控制条，但用户离开后若没有悬浮播放器，
   * 音乐会在后台继续播放却无处暂停。首次点歌时顺带开启全站播放器，
   * 在 /music 页面控制器会按路由隐藏它，不会出现两套 UI。
   */
  const ensureGlobalPlayer = useCallback(() => {
    if (!getMusicPlayerVisibility()) {
      setMusicPlayerVisibility(true);
    }
  }, []);

  // ==================== 播放控制 ====================

  const playSong = useCallback(
    (song: ProcessedAudioItem, source: MusicSourceTab) => {
      const songs = source === 'local' ? localSongs : onlineSongs;
      if (songs.length === 0) return;

      const targetIndex = findSongIndex(songs, song);
      const safeIndex = targetIndex >= 0 ? targetIndex : 0;

      setError(null);
      ensureGlobalPlayer();
      setMusicSourcePreference(source);

      if (!manager.isPlayerInitialized()) {
        // 首次点歌才真正初始化，避免打开页面就预加载整首音频
        manager.init(songs, {
          autoPlay: true,
          initialIndex: safeIndex,
          initialTime: 0,
        });
      } else {
        const managerList = manager.getPlaylist();

        if (!arePlaylistsEqual(managerList, songs)) {
          // 切库前先暂停，避免 updatePlaylist 在“本地 → 在线”时
          // 自动播放新列表第一首，和用户点的歌冲突
          if (manager.isPlayingState()) manager.pause();
          manager.updatePlaylist(songs);
        }

        const nextIndex = findSongIndex(manager.getPlaylist(), songs[safeIndex]);
        manager.playAt(nextIndex >= 0 ? nextIndex : 0, true);
      }

      sync();
    },
    [ensureGlobalPlayer, localSongs, manager, onlineSongs, sync]
  );

  const playAll = useCallback(
    (source: MusicSourceTab) => {
      const songs = source === 'local' ? localSongs : onlineSongs;
      if (songs.length === 0) return;

      setError(null);
      ensureGlobalPlayer();
      setMusicSourcePreference(source);

      if (!manager.isPlayerInitialized()) {
        manager.init(songs, { autoPlay: true, initialIndex: 0, initialTime: 0 });
      } else {
        if (manager.isPlayingState()) manager.pause();
        if (!arePlaylistsEqual(manager.getPlaylist(), songs)) {
          manager.updatePlaylist(songs);
        }
        const nextIndex = findSongIndex(manager.getPlaylist(), songs[0]);
        manager.playAt(nextIndex >= 0 ? nextIndex : 0, true);
      }

      sync();
    },
    [ensureGlobalPlayer, localSongs, manager, onlineSongs, sync]
  );

  const shufflePlay = useCallback(
    (source: MusicSourceTab) => {
      const songs = source === 'local' ? localSongs : onlineSongs;
      if (songs.length === 0) return;

      manager.setPlayMode('random');
      const randomIndex = Math.floor(Math.random() * songs.length);
      playSong(songs[randomIndex], source);
    },
    [localSongs, manager, onlineSongs, playSong]
  );

  const toggle = useCallback(() => {
    if (!manager.isPlayerInitialized()) {
      playAll('local');
      return;
    }
    manager.toggle();
    sync();
  }, [manager, playAll, sync]);

  const next = useCallback(() => {
    manager.next();
    sync();
  }, [manager, sync]);

  const prev = useCallback(() => {
    manager.prev();
    sync();
  }, [manager, sync]);

  const seek = useCallback(
    (time: number) => {
      manager.seek(time);
    },
    [manager]
  );

  const setVolume = useCallback(
    (nextVolume: number) => {
      manager.setVolume(nextVolume);
      setVolumeState(nextVolume);
    },
    [manager]
  );

  const toggleMute = useCallback(() => {
    const nextMuted = !manager.isMuted();
    manager.setMuted(nextMuted);
    setIsMuted(nextMuted);
  }, [manager]);

  const cyclePlayMode = useCallback(() => {
    const mode = manager.togglePlayMode();
    setPlayMode(mode);
  }, [manager]);

  const clearHistory = useCallback(() => {
    manager.clearHistory();
    setHistory([]);
  }, [manager]);

  const clearError = useCallback(() => setError(null), []);

  const reloadOnline = useCallback(async () => {
    setOnlineStatus('loading');
    try {
      const online = await musicConfigManager.loadOnlineProcessedAudioListAsync({
        forceRefresh: true,
      });
      setOnlineSongs(online);
      setOnlineStatus(online.length > 0 ? 'ready' : 'failed');
    } catch {
      setOnlineSongs([]);
      setOnlineStatus('failed');
    }
  }, []);

  return {
    localSongs,
    onlineSongs,
    localStatus,
    onlineStatus,
    playlist,
    currentSong,
    currentIndex,
    isPlaying,
    isLoading,
    playMode,
    volume,
    isMuted,
    history,
    error,
    playSong,
    playAll,
    shufflePlay,
    toggle,
    next,
    prev,
    seek,
    setVolume,
    toggleMute,
    cyclePlayMode,
    clearHistory,
    clearError,
    reloadOnline,
  };
}

/**
 * 播放进度订阅 Hook
 *
 * 单独拆出来，让进度每 250ms 更新时只重渲染进度条/歌词，
 * 不会带着整页歌单（最多 800 首）一起重渲染。
 */
export function useMusicTime(): { currentTime: number; duration: number } {
  const manager = useMemo(() => HowlerPlayerManager.getInstance(), []);
  const [time, setTime] = useState({ currentTime: 0, duration: 0 });

  useEffect(() => {
    const sync = () => {
      setTime({
        currentTime: manager.getCurrentTime(),
        duration: manager.getDuration(),
      });
    };

    sync();
    const events = ['timeupdate', 'listswitch', 'song-change', 'load', 'play', 'pause', 'ended'];
    events.forEach(event => manager.addEventListener(event, sync));

    return () => {
      events.forEach(event => manager.removeEventListener(event, sync));
    };
  }, [manager]);

  return time;
}
