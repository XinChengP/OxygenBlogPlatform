'use client';

/**
 * 限时模式倒计时
 *
 * 用「截止时间戳」而不是「每次减 100ms」来计算剩余时间：
 * 浏览器在后台标签页会节流定时器，递减写法会越走越慢，
 * 时间戳写法即使被节流，恢复时也能立刻对上真实剩余时间。
 */

import { useEffect, useRef, useState } from 'react';

export interface UseTimedCountdownOptions {
  /** 是否正在计时；揭晓答案后传 false 即可暂停 */
  active: boolean;
  /** 每题总时长（毫秒） */
  durationMs: number;
  /** 换题时传入题目索引，用来重置计时 */
  resetKey: number | string;
  /** 倒计时归零时触发，每题只会触发一次 */
  onTimeout: () => void;
}

export interface TimedCountdownState {
  /** 剩余毫秒数，最小为 0 */
  remainingMs: number;
  /** 剩余比例 0-1，用于进度条与速度加分 */
  remainingRatio: number;
}

/** 刷新频率：100ms 既够顺滑，又不会让组件重渲染过于频繁 */
const TICK_MS = 100;

export function useTimedCountdown({
  active,
  durationMs,
  resetKey,
  onTimeout,
}: UseTimedCountdownOptions): TimedCountdownState {
  const [remainingMs, setRemainingMs] = useState(durationMs);

  // 超时回调可能随渲染变化（依赖当前题目），用 ref 保证定时器里拿到最新闭包
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;

  useEffect(() => {
    setRemainingMs(durationMs);
    if (!active) return;

    const deadline = Date.now() + durationMs;
    let fired = false;

    const tick = () => {
      const left = Math.max(0, deadline - Date.now());
      setRemainingMs(left);

      if (left <= 0 && !fired) {
        fired = true;
        onTimeoutRef.current();
      }
    };

    const timer = window.setInterval(tick, TICK_MS);
    return () => window.clearInterval(timer);
  }, [active, durationMs, resetKey]);

  return {
    remainingMs,
    remainingRatio: durationMs > 0 ? remainingMs / durationMs : 0,
  };
}
