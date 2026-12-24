'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/**
 * 博客聊天气泡动画运行时
 *
 * 气泡装饰帧通过 CSS 变量 --qc-frame-current 切换 border-image-source。
 * 这里先在页面存在聊天气泡时预加载并解码实际会用到的全部帧（含对方镜像素材），
 * 全部就绪后再逐帧更新；首次加载期间只显示第一帧。
 *
 * 动画由 requestAnimationFrame 驱动，并在页面隐藏时主动停止、回到前台后从
 * 当前帧继续，避免后台定时器节流在切回前台时集中补帧导致闪烁。
 */

const FRAME_INTERVAL = 100;
const CORNER_DIRS = ['tl', 'tr', 'bl', 'br'] as const;

const frameName = (index: number): string => `${String(index + 1).padStart(4, '0')}@2x.png`;

interface BubbleFrameItem {
  el: HTMLElement;
  key: string;
  count: number;
}

interface FrameSetInfo {
  base: string;
  count: number;
  corners: boolean;
}

const DEFAULT_NETEASE_API = 'https://api.qijieya.cn/meting/';
const FALLBACK_NETEASE_API = 'https://api.injahow.cn/meting/';
const VOICE_WAVE_HEIGHTS = [6, 11, 16, 10, 7, 12, 18, 9, 14, 6, 11, 15, 8, 13, 7, 10, 5, 9];

type VoiceState = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

interface VoiceItem {
  el: HTMLElement;
  urls: string[];
  probeUrl?: string;
  href?: string;
  duration: number;
  currentTime: number;
  manualDuration: boolean;
  timeEl: HTMLElement;
  waveEl: HTMLElement;
  state: VoiceState;
}

const parseVoiceDuration = (raw: string | undefined): number => {
  const value = Number.parseFloat(raw ?? '');
  return Number.isFinite(value) && value > 0 ? value : 0;
};

/** 短语音显示秒，长语音显示“分′秒″”，避免长音频把气泡撑得过宽 */
const formatVoiceClock = (seconds: number): string => {
  const total = Math.max(0, Math.floor(seconds));
  if (total < 60) return `${total}″`;
  return `${Math.floor(total / 60)}′${String(total % 60).padStart(2, '0')}″`;
};

const formatVoiceDuration = (seconds: number): string =>
  seconds > 0 ? formatVoiceClock(Math.max(1, Math.round(seconds))) : '语音';

const voiceBarCount = (seconds: number): number => {
  if (seconds >= 60) return 19;
  if (seconds >= 20) return 13;
  if (seconds >= 8) return 9;
  return 5;
};

const renderVoiceBars = (wave: HTMLElement, seconds: number): void => {
  const count = voiceBarCount(seconds);
  if (wave.childElementCount === count) return;
  wave.replaceChildren(
    ...Array.from({ length: count }, (_, index) => {
      const bar = document.createElement('i');
      bar.style.height = `${VOICE_WAVE_HEIGHTS[index % VOICE_WAVE_HEIGHTS.length]}px`;
      bar.style.animationDelay = `${-((index % 7) * 0.11).toFixed(2)}s`;
      return bar;
    })
  );
};

const voiceWidth = (seconds: number): string => {
  if (seconds <= 0) return '144px';
  const width = 108 + Math.min(seconds, 60) * 2.1;
  return `${Math.max(116, Math.min(208, width))}px`;
};

const buildMetingUrl = (api: string, id: string): string => {
  const base = api.trim();
  const query = `server=netease&type=url&id=${encodeURIComponent(id)}`;
  return base.includes('?') ? `${base}&${query}` : `${base}?${query}`;
};

const ensureVoiceMarkup = (el: HTMLElement, seconds: number): { timeEl: HTMLElement; waveEl: HTMLElement } => {
  let icon = el.querySelector<HTMLElement>('.qc-voice__icon');
  let wave = el.querySelector<HTMLElement>('.qc-voice__wave');
  let time = el.querySelector<HTMLElement>('.qc-voice__time');

  if (!icon || !wave || !time) {
    icon = document.createElement('span');
    icon.className = 'qc-voice__icon';
    icon.setAttribute('aria-hidden', 'true');

    wave = document.createElement('span');
    wave.className = 'qc-voice__wave';
    wave.setAttribute('aria-hidden', 'true');

    time = document.createElement('span');
    time.className = 'qc-voice__time';
    el.replaceChildren(icon, wave, time);
  }

  renderVoiceBars(wave, seconds);
  return { timeEl: time, waveEl: wave };
};

const buildVoiceItem = (el: HTMLElement): VoiceItem => {
  const source = (el.dataset.source || 'file').trim().toLowerCase();
  const directSrc = (el.dataset.src || el.dataset.url || '').trim();
  const duration = parseVoiceDuration(el.dataset.duration);
  const manualDuration = duration > 0;
  const { timeEl, waveEl } = ensureVoiceMarkup(el, duration);
  const urls: string[] = [];
  let probeUrl: string | undefined;
  let href = el.dataset.href?.trim() || undefined;

  if (source === 'netease') {
    const id = (el.dataset.id || el.dataset.songId || '').trim();
    if (id) {
      const primary = el.dataset.api?.trim() || DEFAULT_NETEASE_API;
      const fallback = el.dataset.fallbackApi?.trim() || FALLBACK_NETEASE_API;
      urls.push(buildMetingUrl(primary, id));
      if (fallback && fallback !== primary) urls.push(buildMetingUrl(fallback, id));
      if (!href) href = `https://music.163.com/song?id=${encodeURIComponent(id)}`;
    } else if (directSrc) {
      urls.push(directSrc);
      probeUrl = directSrc;
    }
  } else if (directSrc) {
    urls.push(directSrc);
    probeUrl = directSrc;
  }

  return {
    el,
    urls,
    probeUrl,
    href,
    duration,
    currentTime: 0,
    manualDuration,
    timeEl,
    waveEl,
    state: 'idle',
  };
};

const setVoiceState = (item: VoiceItem, state: VoiceState): void => {
  item.state = state;
  item.el.classList.toggle('qc-voice--playing', state === 'playing');
  item.el.classList.toggle('qc-voice--loading', state === 'loading');
  item.el.classList.toggle('qc-voice--error', state === 'error');
  item.el.setAttribute('data-state', state);

  const seconds = item.duration > 0 ? ` ${Math.round(item.duration)} 秒` : '';
  const labels: Record<VoiceState, string> = {
    idle: `播放语音${seconds}`,
    loading: `正在加载语音${seconds}`,
    playing: `暂停语音${seconds}`,
    paused: `继续播放语音${seconds}`,
    error: item.href ? '语音播放失败，点击打开外部链接' : '语音播放失败，点击重试',
  };
  item.el.setAttribute('aria-label', labels[state]);

  if (state === 'error') {
    item.timeEl.textContent = item.href ? '打开' : '失败';
  } else if (
    item.currentTime > 0 &&
    (state === 'playing' || state === 'paused' || state === 'loading')
  ) {
    item.timeEl.textContent = formatVoiceClock(item.currentTime);
  } else {
    item.timeEl.textContent = formatVoiceDuration(item.duration);
  }
};

const applyVoiceDuration = (item: VoiceItem, seconds: number): void => {
  item.duration = seconds;
  item.el.style.setProperty('--qc-voice-width', voiceWidth(seconds));
  renderVoiceBars(item.waveEl, seconds);
  setVoiceState(item, item.state);
};

export default function BlogChatRuntime() {
  const pathname = usePathname();

  useEffect(() => {
    const bubbles = Array.from(document.querySelectorAll<HTMLElement>('.qc-window .qc-bubble'));
    if (bubbles.length === 0) return;

    // 系统减少动态效果时保持第一帧，不启动逐帧切换
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const items: BubbleFrameItem[] = [];
    for (const el of bubbles) {
      const style = getComputedStyle(el);
      const base = style.getPropertyValue('--qc-frames-base').trim();
      const count = Number.parseInt(style.getPropertyValue('--qc-frame-count'), 10);
      if (base && Number.isFinite(count) && count > 0) {
        const corners = style.getPropertyValue('--qc-frames-mode').trim() === 'corners';
        items.push({ el, key: `${corners ? 'corners' : 'border'}:${base}`, count });
      }
    }
    if (items.length === 0) return;

    // 同一个素材目录只预加载和保存一份帧列表
    const frameSetInfos = new Map<string, FrameSetInfo>();
    for (const { key, count } of items) {
      const [mode, ...rest] = key.split(':');
      const base = rest.join(':');
      const current = frameSetInfos.get(key);
      frameSetInfos.set(key, {
        base,
        count: Math.max(current?.count ?? 0, count),
        corners: mode === 'corners',
      });
    }

    // border 模式每帧一个 URL；corners 模式每帧四个角块 URL
    const framesByKey = new Map<string, string[][]>();
    const allFrames: string[] = [];
    for (const [key, { base, count, corners }] of frameSetInfos) {
      const frames = Array.from({ length: count }, (_, index) => {
        if (corners) {
          return CORNER_DIRS.map((dir) => `${base}/${dir}/${frameName(index)}`);
        }
        return [`${base}/${frameName(index)}`];
      });
      framesByKey.set(key, frames);
      for (const frame of frames) allFrames.push(...frame);
    }

    // 保留 Image 引用，防止后台标签页被回收后切回前台重新解码造成闪烁
    const preloadedImages: HTMLImageElement[] = [];
    const preloadImage = (src: string): Promise<void> =>
      new Promise((resolve) => {
        const img = new Image();
        preloadedImages.push(img);
        const done = () => resolve();
        img.onload = () => {
          if (typeof img.decode === 'function') {
            img.decode().then(done, done);
          } else {
            done();
          }
        };
        img.onerror = done;
        img.src = src;
      });

    let cancelled = false;
    let rafId = 0;
    let step = 0;
    let lastTick = 0;
    let running = false;

    const applyFrame = (currentStep: number) => {
      for (const { el, key, count } of items) {
        const frames = framesByKey.get(key);
        if (!frames) continue;
        const urls = frames[currentStep % count];
        const value = urls.length === 1
          ? `url("${urls[0]}")`
          : urls.map((url) => `url("${url}")`).join(', ');
        el.style.setProperty('--qc-frame-current', value);
      }
    };

    const tick = (now: number) => {
      if (!running) return;
      if (lastTick === 0) {
        lastTick = now;
      } else if (now - lastTick >= FRAME_INTERVAL) {
        // 一帧一帧推进；即使 rAF 出现长间隔也不补播中间所有帧
        const advance = Math.floor((now - lastTick) / FRAME_INTERVAL);
        step += advance;
        lastTick += advance * FRAME_INTERVAL;
        applyFrame(step);
      }
      rafId = requestAnimationFrame(tick);
    };

    const start = () => {
      if (running) return;
      running = true;
      lastTick = 0;
      applyFrame(step);
      rafId = requestAnimationFrame(tick);
    };

    const stop = () => {
      running = false;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
    };

    const onVisibilityChange = () => {
      if (document.hidden) stop();
      else start();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);

    Promise.all(allFrames.map(preloadImage)).then(() => {
      if (cancelled) return;
      if (!document.hidden) start();
    });

    return () => {
      cancelled = true;
      stop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      for (const { el } of items) {
        el.style.removeProperty('--qc-frame-current');
      }
      for (const img of preloadedImages) {
        img.onload = null;
        img.onerror = null;
      }
    };
  }, [pathname]);

  useEffect(() => {
    const voiceElements = Array.from(document.querySelectorAll<HTMLElement>('.qc-window .qc-voice'));
    if (voiceElements.length === 0) return;

    const items = voiceElements.map(buildVoiceItem);
    for (const item of items) {
      item.el.setAttribute('role', 'button');
      item.el.tabIndex = 0;
      item.el.style.setProperty('--qc-voice-width', voiceWidth(item.duration));
      setVoiceState(item, 'idle');
    }

    // 本地/直链音频在未播放前先读取元数据，让气泡直接显示正确时长与宽度
    const probes: HTMLAudioElement[] = [];
    for (const item of items) {
      if (!item.probeUrl || item.manualDuration) continue;
      const probe = new Audio();
      probe.preload = 'metadata';
      const stopProbe = () => {
        probe.onloadedmetadata = null;
        probe.onerror = null;
        probe.removeAttribute('src');
        probe.load();
      };
      probe.onloadedmetadata = () => {
        const seconds = probe.duration;
        if (Number.isFinite(seconds) && seconds > 0 && seconds < 24 * 60 * 60) {
          applyVoiceDuration(item, seconds);
        }
        stopProbe();
      };
      probe.onerror = stopProbe;
      probe.src = item.probeUrl;
      probes.push(probe);
    }

    const audio = new Audio();
    audio.preload = 'none';
    audio.autoplay = false;
    let activeItem: VoiceItem | null = null;
    let loadedItem: VoiceItem | null = null;
    let sourceIndex = 0;
    let userActivated = false;

    const tryPlay = () => {
      // tryPlay 只由点击/键盘或点击后的失败重试触发，这里再置位一次，
      // 避免 play 事件早于 activate 中的赋值到达时被误判为“非用户播放”
      userActivated = true;
      void audio.play().catch(() => undefined);
    };

    // 语音只能由用户点击/键盘操作触发；其他来源的 play 事件一律立即暂停
    const handleUnexpectedPlay = () => {
      if (userActivated) return;
      audio.pause();
      if (activeItem) setVoiceState(activeItem, 'idle');
    };

    const handlePlaying = () => {
      if (!activeItem) return;
      if (!userActivated) {
        audio.pause();
        setVoiceState(activeItem, 'idle');
        return;
      }
      activeItem.currentTime = audio.currentTime;
      setVoiceState(activeItem, 'playing');
    };

    const handleTimeUpdate = () => {
      if (!activeItem || activeItem.state !== 'playing') return;
      activeItem.currentTime = audio.currentTime;
      activeItem.timeEl.textContent = formatVoiceClock(activeItem.currentTime);
    };

    const handleLoadedMetadata = () => {
      if (!activeItem || activeItem.manualDuration) return;
      const seconds = audio.duration;
      if (Number.isFinite(seconds) && seconds > 0 && seconds < 24 * 60 * 60) {
        applyVoiceDuration(activeItem, seconds);
      }
    };

    const handleEnded = () => {
      if (!activeItem) return;
      audio.currentTime = 0;
      activeItem.currentTime = 0;
      setVoiceState(activeItem, 'idle');
      activeItem = null;
      userActivated = false;
    };

    const handleError = () => {
      if (!activeItem) return;
      const failed = activeItem;
      const nextIndex = sourceIndex + 1;
      if (nextIndex < failed.urls.length) {
        sourceIndex = nextIndex;
        failed.currentTime = 0;
        setVoiceState(failed, 'loading');
        audio.src = failed.urls[nextIndex];
        audio.load();
        tryPlay();
        return;
      }
      loadedItem = null;
      activeItem = null;
      failed.currentTime = 0;
      userActivated = false;
      setVoiceState(failed, 'error');
    };

    const activate = (item: VoiceItem) => {
      if (item.state === 'error' && item.href) {
        window.open(item.href, '_blank', 'noopener,noreferrer');
        return;
      }
      if (item.urls.length === 0) {
        if (item.href) window.open(item.href, '_blank', 'noopener,noreferrer');
        return;
      }

      userActivated = true;

      if (activeItem === item && !audio.paused) {
        item.currentTime = audio.currentTime;
        userActivated = false;
        audio.pause();
        setVoiceState(item, 'paused');
        return;
      }

      if (activeItem && activeItem !== item) {
        audio.pause();
        activeItem.currentTime = 0;
        setVoiceState(activeItem, 'idle');
      }

      activeItem = item;

      if (loadedItem === item && item.state !== 'error') {
        setVoiceState(item, 'loading');
        tryPlay();
        return;
      }

      sourceIndex = 0;
      loadedItem = item;
      item.currentTime = 0;
      setVoiceState(item, 'loading');
      audio.src = item.urls[0];
      audio.load();
      tryPlay();
    };

    const cleanupListeners: Array<() => void> = [];
    for (const item of items) {
      const onClick = () => activate(item);
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          activate(item);
        }
      };
      item.el.addEventListener('click', onClick);
      item.el.addEventListener('keydown', onKeyDown);
      cleanupListeners.push(() => {
        item.el.removeEventListener('click', onClick);
        item.el.removeEventListener('keydown', onKeyDown);
      });
    }

    audio.addEventListener('play', handleUnexpectedPlay);
    audio.addEventListener('playing', handlePlaying);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);

    return () => {
      cleanupListeners.forEach((cleanup) => cleanup());
      for (const probe of probes) {
        probe.onloadedmetadata = null;
        probe.onerror = null;
        probe.removeAttribute('src');
        probe.load();
      }
      audio.removeEventListener('play', handleUnexpectedPlay);
      audio.removeEventListener('playing', handlePlaying);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
      userActivated = false;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      if (activeItem) setVoiceState(activeItem, 'idle');
    };
  }, [pathname]);

  return null;
}
