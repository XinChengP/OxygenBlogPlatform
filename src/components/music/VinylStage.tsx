'use client';

/**
 * 沉浸式黑胶唱机舞台
 *
 * 只负责视觉：黑胶唱片、封面标签、唱臂与柔光。
 * 播放状态只驱动标签旋转和唱臂轻微落下，不参与任何音频逻辑。
 */

import React, { useEffect, useState } from 'react';
import { Music2 } from 'lucide-react';

import type { ProcessedAudioItem } from '@/types/music';

interface VinylStageProps {
  /** 当前歌曲；为空时展示默认唱片标签 */
  song: ProcessedAudioItem | null;
  /** 是否正在播放 */
  isPlaying: boolean;
}

const VinylStage = React.memo(function VinylStage({
  song,
  isPlaying,
}: VinylStageProps) {
  const [coverError, setCoverError] = useState(false);

  useEffect(() => {
    setCoverError(false);
  }, [song?.url]);

  const showCover = Boolean(song?.cover && !coverError);

  return (
    <div
      aria-hidden="true"
      className="relative mx-auto flex w-full items-center justify-center py-4 lg:py-0"
    >
      <div
        className="relative aspect-square"
        style={{ width: 'min(100%, 22rem)' }}
      >
        {/* 背后柔光与落地阴影 */}
        <div
          className="absolute rounded-full bg-primary/15 blur-3xl"
          style={{ inset: '-12%' }}
        />
        <div
          className="absolute rounded-full bg-slate-950/35 blur-2xl"
          style={{ left: '12%', right: '12%', bottom: '-6%', height: '14%' }}
        />

        {/* 黑胶唱片 */}
        <div
          className="relative h-full w-full rounded-full ring-1 ring-white/15"
          style={{
            background:
              'radial-gradient(circle at 32% 26%, #26384a 0%, #0f1926 38%, #05080e 74%)',
            boxShadow:
              '0 30px 80px rgba(2,8,20,0.5), inset 0 0 0 1px rgba(255,255,255,0.06), inset 0 0 40px rgba(0,0,0,0.65)',
          }}
        >
          {/* 唱片纹路 */}
          <div
            className="absolute inset-0 rounded-full opacity-50"
            style={{
              backgroundImage:
                'repeating-radial-gradient(circle at center, rgba(255,255,255,0.04) 0 1px, transparent 1px 6px), repeating-radial-gradient(circle at center, rgba(0,0,0,0.45) 0 2px, transparent 2px 9px)',
            }}
          />
          {/* 旋转高光 */}
          <div
            className="absolute inset-0 rounded-full opacity-60"
            style={{
              backgroundImage:
                'conic-gradient(from 205deg at 50% 50%, rgba(255,255,255,0.14), transparent 18%, transparent 40%, rgba(255,255,255,0.05) 52%, transparent 66%, rgba(255,255,255,0.09) 84%, rgba(255,255,255,0.14))',
            }}
          />
          {/* 外圈银边 */}
          <div className="absolute rounded-full border border-white/10" style={{ inset: '2.5%' }} />
          <div className="absolute rounded-full border border-white/5" style={{ inset: '6%' }} />

          {/* 封面标签：播放时缓慢旋转 */}
          <div
            className="absolute overflow-hidden rounded-full border-[5px] border-slate-950/70 shadow-[0_10px_30px_rgba(0,0,0,0.5)] ring-1 ring-white/30 animate-spin motion-reduce:animate-none"
            style={{
              inset: '25%',
              animationDuration: '22s',
              animationPlayState: isPlaying ? 'running' : 'paused',
            }}
          >
            {showCover ? (
              <img
                src={song?.cover}
                alt=""
                loading="lazy"
                decoding="async"
                draggable={false}
                onError={() => setCoverError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                className="flex h-full w-full flex-col items-center justify-center"
                style={{
                  background:
                    'linear-gradient(135deg, rgba(102,204,255,0.55), rgba(102,204,255,0.2) 52%, #0f172a)',
                }}
              >
                <Music2 className="h-10 w-10 text-white/80" strokeWidth={1.4} />
                <span className="mt-1 text-xs tracking-widest text-white/60">
                  MUSIC
                </span>
              </div>
            )}

            {/* 标签高光 */}
            <span
              className="pointer-events-none absolute inset-0 rounded-full opacity-30 mix-blend-screen"
              style={{
                backgroundImage:
                  'linear-gradient(135deg, rgba(255,255,255,0.55), transparent 45%, rgba(255,255,255,0.1) 75%, rgba(255,255,255,0.4))',
              }}
            />
          </div>

          {/* 播放时的呼吸光圈 */}
          <div
            className={`pointer-events-none absolute rounded-full border border-primary/30 transition-opacity duration-500 ${
              isPlaying ? 'opacity-70' : 'opacity-0'
            }`}
            style={{ inset: '1%' }}
          />
        </div>

        {/* 唱臂：顶部转轴 + 弯曲臂身 + 唱头 */}
        <svg
          viewBox="0 0 300 300"
          className="pointer-events-none absolute overflow-visible drop-shadow-xl"
          style={{ right: '-10%', top: '-8%', width: '90%' }}
        >
          <defs>
            <linearGradient id="vinyl-tonearm" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#f8fafc" />
              <stop offset="58%" stopColor="#e2e8f0" />
              <stop offset="100%" stopColor="#94a3b8" />
            </linearGradient>
          </defs>
          <g
            style={{
              transformOrigin: '240px 30px',
              transform: isPlaying ? 'rotate(3deg)' : 'rotate(-1.5deg)',
              transition: 'transform 900ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {/* 转轴 */}
            <circle
              cx="240"
              cy="30"
              r="18"
              fill="rgba(226,232,240,0.28)"
              stroke="rgba(255,255,255,0.55)"
              strokeWidth="1.6"
            />
            <circle cx="240" cy="30" r="6.5" fill="rgba(248,250,252,0.92)" />
            <path
              d="M240 30 L268 20"
              stroke="rgba(226,232,240,0.7)"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <circle
              cx="273"
              cy="18"
              r="9"
              fill="rgba(203,213,225,0.9)"
              stroke="rgba(255,255,255,0.5)"
              strokeWidth="1.2"
            />

            {/* 臂身 */}
            <path
              d="M240 34 C245 120 228 198 202 250"
              fill="none"
              stroke="url(#vinyl-tonearm)"
              strokeWidth="7.5"
              strokeLinecap="round"
            />
            <path
              d="M240 34 C245 120 228 198 202 250"
              fill="none"
              stroke="rgba(255,255,255,0.35)"
              strokeWidth="1.5"
              strokeLinecap="round"
            />

            {/* 唱头 */}
            <g transform="translate(202 250) rotate(-16)">
              <rect
                x="-13"
                y="-6"
                width="26"
                height="30"
                rx="6"
                fill="rgba(248,250,252,0.96)"
              />
              <rect
                x="-7"
                y="20"
                width="14"
                height="10"
                rx="3"
                fill="#66ccff"
              />
              <rect
                x="-1.5"
                y="29"
                width="3"
                height="8"
                rx="1.5"
                fill="rgba(248,250,252,0.96)"
              />
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
});

VinylStage.displayName = 'VinylStage';

export default VinylStage;
