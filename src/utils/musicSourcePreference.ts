'use client';

/**
 * 音乐来源偏好
 *
 * 音乐馆可以显式选择「本地精选」或「在线歌单」。悬浮播放器在
 * 管理器已经初始化（典型场景：刚从 /music 切到其他页面）时，
 * 需要沿用用户刚才选择的来源，而不是无条件切回在线歌单——
 * 否则本地歌曲会被在线第一首顶掉，听起来像突然换歌。
 *
 * 只在管理器已初始化时读取；整页刷新后的首次加载仍按原有
 * 「在线优先、本地兜底」逻辑，不改变老用户的首屏行为。
 */

export type MusicSourcePreference = 'local' | 'online';

const STORAGE_KEY = 'music-source-preference';

/** 读取来源偏好；未设置或不可用时按在线歌单处理 */
export function getMusicSourcePreference(): MusicSourcePreference {
  if (typeof window === 'undefined') return 'online';

  try {
    return localStorage.getItem(STORAGE_KEY) === 'local' ? 'local' : 'online';
  } catch {
    return 'online';
  }
}

/** 记录来源偏好 */
export function setMusicSourcePreference(preference: MusicSourcePreference): void {
  if (typeof window === 'undefined') return;

  try {
    localStorage.setItem(STORAGE_KEY, preference);
  } catch {
    // 隐私模式等场景写入失败时忽略，不影响播放
  }
}
