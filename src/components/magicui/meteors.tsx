"use client";

import { cn } from "@/utils";
import React, { useEffect, useState } from "react";

interface MeteorsProps {
  number?: number;
  minDelay?: number;
  maxDelay?: number;
  minDuration?: number;
  maxDuration?: number;
  angle?: number;
  className?: string;
}

interface MeteorStyle {
  head: React.CSSProperties;
  tailWidth: number;
}

// 流星沿 rotate(-angle) 方向 translateX(-travel) 飞行。
// 实测（angle=215, travel=500）：dx≈-171, dy≈+470。
// 所以每 px 行程：水平 -171/500，垂直 +470/500。
// 大部分流星用完整行程消失在下方；只有会掠过中间两位洛天依的那几颗，
// 缩短行程，让它在红线附近（约视口高度 37%）就消失，不穿过人物。
const FULL_TRAVEL = 500;
const DX_PER_PX = -171 / FULL_TRAVEL;
const DY_PER_PX = 470 / FULL_TRAVEL;

const Meteors = ({
  number = 20,
  minDelay = 0.2,
  maxDelay = 1.2,
  minDuration = 2,
  maxDuration = 10,
  angle = 215,
  className,
}: MeteorsProps) => {
  const [meteorStyles, setMeteorStyles] = useState<MeteorStyle[]>([]);

  useEffect(() => {
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    // 两位洛天依所在的中间横向安全带（留一点余量）。
    // 流星起点是 left，水平落点 = left + (-travel)*cos(215°)。
    const figureLeft = viewportW * 0.3;
    const figureRight = viewportW * 0.7;

    // 所有流星共用同一个方向（只随机起点、延迟和速度），
    // 保持一致的下落斜线，不出现横飞、竖飞或左右乱窜。
    const styles = [...new Array(number)].map(() => {
      const speed =
        Math.floor(Math.random() * (maxDuration - minDuration) + minDuration);
      const speedRatio =
        (maxDuration - speed) / Math.max(1, maxDuration - minDuration);

      const left = Math.floor(Math.random() * viewportW);
      // 完整行程的水平落点
      const landingX = left + FULL_TRAVEL * DX_PER_PX;
      const crossesFigure = landingX > figureLeft && landingX < figureRight;

      // 会穿过人物：缩短行程，让消失点上移到红线附近（视口高度约 37%）。
      // 起点在 -5% 高度，按每 px 下降 DY_PER_PX 反推所需行程。
      const startY = -viewportH * 0.05;
      const targetY = viewportH * 0.37;
      const shortenedTravel = (targetY - startY) / DY_PER_PX;
      const travel = crossesFigure
        ? Math.min(FULL_TRAVEL, Math.max(1, Math.round(shortenedTravel)))
        : FULL_TRAVEL;

      return {
        head: {
          "--angle": -angle + "deg",
          "--travel": `${travel}px`,
          top: "-5%",
          left: `calc(0% + ${left}px)`,
          animationDelay:
            Math.random() * (maxDelay - minDelay) + minDelay + "s",
          animationDuration: speed + "s",
        } as React.CSSProperties,
        // 只有尾迹长短随速度略有差异，方向始终一致
        tailWidth: Math.round(42 + speedRatio * 20),
      };
    });
    setMeteorStyles(styles);
  }, [number, minDelay, maxDelay, minDuration, maxDuration, angle]);

  return (
    <>
      {meteorStyles.map((meteor, idx) => (
        // 流星头部 - 使用天依蓝主题色，与网站整体色调保持一致
        <span
          key={idx}
          style={meteor.head}
          className={cn(
            "pointer-events-none absolute size-0.5 rotate-[var(--angle)] animate-meteor rounded-full bg-primary/60 shadow-[0_0_0_1px_rgba(102,204,255,0.15)] meteor-optimized",
            className,
          )}
        >
          {/* 流星尾部 - 主题色渐变拖尾，长度按各自速度变化 */}
          <div
            style={{ width: meteor.tailWidth }}
            className="pointer-events-none absolute top-1/2 -z-10 h-px -translate-y-1/2 bg-gradient-to-r from-primary/50 to-transparent gpu-accelerated"
          />
        </span>
      ))}
    </>
  );
};

export default Meteors;
