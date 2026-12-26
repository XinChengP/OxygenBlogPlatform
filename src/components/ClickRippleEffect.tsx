'use client';

/**
 * 指尖扩散涟漪特效（全站生效 · 已按定稿只保留扩散涟漪，不含星芒/音符/圆点粒子）
 *
 * 定稿参数说明：
 * - 原始涟漪耗时为 300ms 从半径 3px 扩散到 30px；扩散速度降为原来的 70% 后，
 *   扩散相同距离所需时间拉长为 300 / 0.7 ≈ 429ms（速度精确变为 0.7 倍），扩散过程更舒缓；
 * - 覆盖层 fixed 铺满且 pointer-events: none，不拦截任何点击、选字与滚动；
 * - 按需驱动 requestAnimationFrame：涟漪全部消散后立即停止绘制循环，平时零 CPU 占用；
 * - 自动降级与豁免：/admin 后台不启用、系统开启「减少动画」偏好的用户不启用、右键/中键不触发。
 */

import { useCallback, useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { Z_INDEX } from '@/utils/zIndex';

interface Ripple {
  x: number;
  y: number;
  life: number;
  /** 扩散时长：300 / 0.7 ≈ 429ms（原速度 70%） */
  maxLife: number;
  color: string;
}

export default function ClickRippleEffect() {
  const pathname = usePathname();
  const isAdminRoute = pathname?.startsWith('/admin') ?? false;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ripplesRef = useRef<Ripple[]>([]);
  const rafRef = useRef<number>(0);
  const lastTimeRef = useRef<number>(0);

  /** 主绘制循环：只在有存活涟漪时运行，全部消散后自动挂起 */
  const loop = useCallback((now: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dt = lastTimeRef.current ? Math.min(now - lastTimeRef.current, 40) : 16;
    lastTimeRef.current = now;
    const step = dt / 16.67;

    const w = window.innerWidth;
    const h = window.innerHeight;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.clearRect(0, 0, w, h);

    const ripples = ripplesRef.current;
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i];
      r.life += dt;
      const p = r.life / r.maxLife;
      if (p >= 1) {
        ripples.splice(i, 1);
        continue;
      }

      // 与原涟漪相同的扩散轨迹（3px → 30px），由 maxLife 拉长实现速度降为 70%
      const radius = 3 + p * 27;
      ctx.save();
      ctx.globalAlpha = (1 - p) * 0.5;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = (1.6 * (1 - p) + 0.4) * Math.min(step, 1.2);
      ctx.beginPath();
      ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (ripples.length > 0) {
      rafRef.current = requestAnimationFrame(loop);
    } else {
      rafRef.current = 0;
      lastTimeRef.current = 0;
      ctx.clearRect(0, 0, w, h);
    }
  }, []);

  useEffect(() => {
    if (isAdminRoute) return;
    // 尊重系统「减少动画」无障碍偏好
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      // 深色模式用亮天依蓝，浅色天空背景用深一档天依蓝保证轮廓清晰
      const isDark = document.documentElement.classList.contains('dark');
      ripplesRef.current.push({
        x: e.clientX,
        y: e.clientY,
        life: 0,
        maxLife: 429,
        color: isDark ? '#66ccff' : '#2ea8e8',
      });
      if (rafRef.current === 0) {
        lastTimeRef.current = 0;
        rafRef.current = requestAnimationFrame(loop);
      }
    };

    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      ripplesRef.current = [];
    };
  }, [isAdminRoute, loop]);

  if (isAdminRoute) return null;

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 h-full w-full"
      style={{ zIndex: Z_INDEX.fireworks }}
      aria-hidden="true"
      data-effect="click-ripple"
    />
  );
}
