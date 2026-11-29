'use client';

/**
 * 猜歌与站内播放器的桥接
 *
 * 结算页的错题回顾需要「立刻听整首」，这里负责把猜歌里的 GuessSong
 * 映射到播放器当前真实曲目并播放。
 *
 * 关键点：按「歌名 + 歌手」重新匹配，而不是直接复用游戏里的音频地址——
 * 在线歌单的签名地址约 20 分钟就会失效，结算时那串地址很可能已经过期。
 */

import { musicConfigManager } from '@/utils/musicConfigManager';
import { howlerPlayerManager } from '@/utils/howlerPlayerManager';
import type { ProcessedAudioItem } from '@/types/music';
import type { GuessSong } from './songBank';

export type PlaySongResult = 'played' | 'missing';

/** 优先「歌名 + 歌手」完全匹配，再退化成只匹配歌名（在线歌单偶尔缺歌手字段） */
function findSongIndex(
  list: readonly ProcessedAudioItem[],
  song: GuessSong
): number {
  const exact = list.findIndex(
    (item) => item.name === song.name && item.artist === song.artist
  );
  if (exact >= 0) return exact;
  return list.findIndex((item) => item.name === song.name);
}

/**
 * 在全局播放器里播放指定歌曲
 *
 * @returns played 表示已交给播放器；missing 表示当前曲库里找不到这首歌
 */
export function playSongInGlobalPlayer(song: GuessSong): PlaySongResult {
  if (typeof window === 'undefined') return 'missing';

  const playlist = musicConfigManager.getProcessedAudioList();
  const targetIndex = findSongIndex(playlist, song);
  if (targetIndex < 0) return 'missing';

  // 播放器还没初始化（用户没展开过侧边播放器）：用完整列表初始化并直接播目标歌
  if (!howlerPlayerManager.isPlayerInitialized()) {
    howlerPlayerManager.init(playlist, {
      autoPlay: true,
      initialIndex: targetIndex,
      initialTime: 0,
    });
    return 'played';
  }

  const currentList = howlerPlayerManager.getPlaylist();
  const existingIndex = findSongIndex(currentList, song);
  if (existingIndex >= 0) {
    howlerPlayerManager.playAt(existingIndex, true);
    return 'played';
  }

  // 当前列表里没有这首歌（典型情况：本地兜底列表时点了在线错题）：
  // 先追加到末尾再播，updatePlaylist 会尽量保留正在播放的那一首
  howlerPlayerManager.updatePlaylist([...currentList, playlist[targetIndex]]);
  const nextIndex = findSongIndex(howlerPlayerManager.getPlaylist(), song);
  if (nextIndex < 0) return 'missing';

  howlerPlayerManager.playAt(nextIndex, true);
  return 'played';
}
