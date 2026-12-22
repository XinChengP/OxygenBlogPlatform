'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/**
 * 博客聊天气泡动画运行时
 *
 * 气泡装饰帧通过 CSS 变量 --qc-frame-current 切换 border-image-source。
 * 这里先在页面存在聊天气泡时预加载并解码实际会用到的全部帧（含对方镜像素材），
 * 全部就绪后再由定时器逐帧更新；首次加载期间只显示第一帧，
 * 避免 CSS 动画在图片未就绪/重建时把整组 PNG 快速闪过一遍。
 */

const FRAME_INTERVAL = 100;

const frameName = (index: number): string => `${String(index + 1).padStart(4, '0')}@2x.png`;

const preloadImage = (src: string): Promise<void> =>
  new Promise((resolve) => {
    const img = new Image();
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

interface BubbleFrameItem {
  el: HTMLElement;
  base: string;
  count: number;
}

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
        items.push({ el, base, count });
      }
    }
    if (items.length === 0) return;

    // 同一个素材目录只预加载和保存一份帧列表
    const baseCounts = new Map<string, number>();
    for (const { base, count } of items) {
      baseCounts.set(base, Math.max(baseCounts.get(base) ?? 0, count));
    }

    const framesByBase = new Map<string, string[]>();
    const allFrames: string[] = [];
    for (const [base, count] of baseCounts) {
      const frames = Array.from({ length: count }, (_, index) => `${base}/${frameName(index)}`);
      framesByBase.set(base, frames);
      allFrames.push(...frames);
    }

    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;

    const applyFrame = (step: number) => {
      for (const { el, base, count } of items) {
        const frames = framesByBase.get(base);
        if (!frames) continue;
        const url = frames[step % count];
        el.style.setProperty('--qc-frame-current', `url("${url}")`);
      }
    };

    Promise.all(allFrames.map(preloadImage)).then(() => {
      if (cancelled) return;

      let step = 0;
      applyFrame(0);
      timer = setInterval(() => {
        step += 1;
        applyFrame(step);
      }, FRAME_INTERVAL);
    });

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      for (const { el } of items) {
        el.style.removeProperty('--qc-frame-current');
      }
    };
  }, [pathname]);

  return null;
}
