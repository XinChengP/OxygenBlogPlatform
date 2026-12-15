'use client';

/**
 * 音乐馆歌词面板
 *
 * - 仅用当前歌曲自带的 LRC（本地曲目随仓库发布，在线曲目由 Meting 返回）；
 * - 使用 timeupdate 订阅并二分查找当前行，不参与整页歌单渲染；
 * - 点击任意一行可跳转到该句对应的秒数。
 */

import React, { useEffect, useRef, useState } from 'react';
import { MicVocal, Music2 } from 'lucide-react';

import { findCurrentLineIndex, parseLrc } from '@/utils/lrcParser';
import type { LrcLine } from '@/utils/lrcParser';
import { getAssetPath } from '@/utils/assetUtils';
import type { ProcessedAudioItem } from '@/types/music';
import { useMusicTime } from '@/hooks/useMusicEngine';

/** 歌词文本缓存：同一首歌切回来不重复请求 */
const lyricsCache = new Map<string, LrcLine[]>();

/**
 * 去掉只有时间戳、没有正文的占位行
 *
 * 很多 LRC 用空行标记间奏，若原样渲染会变成一排「···」，
 * 看起来像歌词解析失败；直接过滤后，间奏期间会保持上一句高亮。
 */
function stripEmptyLyricLines(lines: LrcLine[]): LrcLine[] {
  return lines.filter(line => line.text.trim().length > 0);
}

interface MusicLyricsProps {
  /** 当前播放歌曲 */
  song: ProcessedAudioItem | null;
  /** 点击歌词跳转（秒） */
  onSeek: (time: number) => void;
  /** 是否正在播放（用于前奏提示） */
  isPlaying?: boolean;
}

type LyricsStatus = 'idle' | 'loading' | 'ready' | 'empty';

const MusicLyrics = React.memo(function MusicLyrics({
  song,
  onSeek,
  isPlaying = false,
}: MusicLyricsProps) {
  const { currentTime, duration } = useMusicTime();

  const [lines, setLines] = useState<LrcLine[]>([]);
  const [status, setStatus] = useState<LyricsStatus>('idle');

  const containerRef = useRef<HTMLDivElement>(null);
  const activeLineRef = useRef<HTMLButtonElement>(null);
  /** 用户手动滚动歌词后的一小段时间内暂停自动跟随，避免抢滚动条 */
  const userScrollUntilRef = useRef(0);

  const lrcUrl = song?.lrc ? getAssetPath(song.lrc) : '';

  // ==================== 歌词加载 ====================

  useEffect(() => {
    if (!lrcUrl) {
      setLines([]);
      setStatus('idle');
      return;
    }

    const cached = lyricsCache.get(lrcUrl);
    if (cached) {
      const cleaned = stripEmptyLyricLines(cached);
      setLines(cleaned);
      setStatus(cleaned.length > 0 ? 'ready' : 'empty');
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    setStatus('loading');

    fetch(lrcUrl, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.text();
      })
      .then(text => {
        if (cancelled) return;
        const parsed = stripEmptyLyricLines(parseLrc(text));
        lyricsCache.set(lrcUrl, parsed);
        setLines(parsed);
        setStatus(parsed.length > 0 ? 'ready' : 'empty');
      })
      .catch(() => {
        if (cancelled) return;
        setLines([]);
        setStatus('empty');
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [lrcUrl]);

  // ==================== 当前行定位 ====================

  const activeIndex = findCurrentLineIndex(lines, currentTime);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // 用户刚手动滚动过：这一小段时间内不要强行把视图拉回当前行
    if (Date.now() < userScrollUntilRef.current) return;

    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior = reduceMotion ? 'auto' : 'smooth';

    // 切歌后还没唱到第一句：把滚动位置拉回顶部，避免沿用上一首的滚动位置
    if (activeIndex < 0) {
      container.scrollTo({ top: 0, behavior });
      return;
    }

    const activeLine = activeLineRef.current;
    if (!activeLine) return;

    /*
      用 rect 计算相对滚动容器的位置。
      offsetTop 依赖 offsetParent，歌词面板没有定位祖先时会算到卡片外层，
      导致自动滚动偏上/偏下；rect 方案不受页面结构影响。
    */
    const containerRect = container.getBoundingClientRect();
    const lineRect = activeLine.getBoundingClientRect();
    const target =
      container.scrollTop +
      (lineRect.top - containerRect.top) -
      container.clientHeight / 2 +
      lineRect.height / 2;

    container.scrollTo({
      top: Math.max(0, target),
      behavior,
    });
  }, [activeIndex, lines]);

  // ==================== 渲染 ====================

  const renderContent = () => {
    if (!song) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
          <div className="relative flex h-12 w-12 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-primary shadow-[0_0_24px_rgba(102,204,255,0.2)]">
            <Music2 className="h-5 w-5" strokeWidth={1.8} />
            <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border border-primary/15 bg-background text-[9px] font-semibold text-primary-strong shadow-sm">
              ♪
            </span>
          </div>
          <div>
            <p className="text-sm font-medium text-foreground/80">歌词会在这里滚动</p>
            <p className="mt-1 text-xs text-muted-foreground">点一首歌，跟着天依一起唱</p>
          </div>
          <div aria-hidden="true" className="flex items-end gap-1 opacity-35">
            {[8, 14, 20, 11, 16].map((height, index) => (
              <span
                key={index}
                className="w-1 rounded-full bg-gradient-to-t from-primary/30 to-primary/70"
                style={{ height }}
              />
            ))}
          </div>
        </div>
      );
    }

    if (status === 'loading') {
      return (
        <div className="space-y-3 py-4" aria-hidden="true">
          {[88, 70, 94, 64, 82, 58].map((width, index) => (
            <div
              key={index}
              className="h-4 animate-pulse rounded-full bg-muted/70"
              style={{ width: `${width}%` }}
            />
          ))}
        </div>
      );
    }

    if (lines.length === 0) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-muted-foreground">
          <MicVocal className="h-8 w-8 text-primary/40" strokeWidth={1.6} />
          <p className="text-sm">
            {song.source === 'local' ? '这首歌还没有歌词' : '暂时拿不到这首歌的歌词'}
          </p>
        </div>
      );
    }

    return (
      <div
        ref={containerRef}
        className="music-lyrics-scroll relative h-full overflow-y-auto overscroll-contain pr-2"
        onWheel={() => {
          userScrollUntilRef.current = Date.now() + 3200;
        }}
        onTouchMove={() => {
          userScrollUntilRef.current = Date.now() + 3200;
        }}
        style={{
          maskImage:
            'linear-gradient(to bottom, transparent, black 12%, black 88%, transparent)',
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent, black 12%, black 88%, transparent)',
        }}
      >
        <div className="space-y-1.5 py-10">
          {activeIndex < 0 && isPlaying && (
            <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground/80">
              <span className="flex h-3.5 items-end gap-0.5" aria-hidden="true">
                <span
                  className="w-0.5 origin-bottom animate-[music-bar_0.8s_ease-in-out_infinite] rounded-full bg-primary/60 motion-reduce:animate-none"
                  style={{ height: '50%' }}
                />
                <span
                  className="w-0.5 origin-bottom animate-[music-bar_1.05s_ease-in-out_infinite] rounded-full bg-primary/80 motion-reduce:animate-none"
                  style={{ height: '100%' }}
                />
                <span
                  className="w-0.5 origin-bottom animate-[music-bar_0.9s_ease-in-out_infinite] rounded-full bg-primary/50 motion-reduce:animate-none"
                  style={{ height: '35%' }}
                />
              </span>
              <span>前奏中</span>
              {duration > 0 && (
                <span className="ml-auto text-[11px] tabular-nums text-muted-foreground/60">
                  {Math.max(0, Math.ceil((lines[0]?.time ?? 0) - currentTime))} 秒后开始
                </span>
              )}
            </div>
          )}

          {lines.map((line, index) => {
            const isActive = index === activeIndex;
            const distance = activeIndex < 0 ? index : Math.abs(index - activeIndex);

            let toneClass = 'border-transparent text-muted-foreground/50';
            if (isActive) {
              // 高亮只改颜色、字重与背景，不再放大字号，避免每句切换时行高变化把滚动位置带动
              toneClass =
                'border-primary bg-gradient-to-r from-primary/15 via-primary/8 to-transparent font-semibold text-primary-strong';
            } else if (distance === 1) {
              toneClass = 'border-transparent text-foreground/80';
            } else if (distance <= 3) {
              toneClass = 'border-transparent text-muted-foreground/70';
            }

            return (
              <button
                key={`${line.time}-${index}`}
                ref={isActive ? activeLineRef : undefined}
                type="button"
                onClick={() => {
                  // 点击跳转本身属于用户意图，清掉滚动保护，让高亮行立刻居中
                  userScrollUntilRef.current = 0;
                  onSeek(line.time);
                }}
                className={`flex w-full items-center rounded-lg border-l-2 px-3 py-2 text-left text-sm transition-all duration-300 hover:border-primary/30 hover:bg-primary/5 hover:text-foreground sm:text-base ${toneClass}`}
                style={{ minHeight: '2.75rem' }}
                title="点击跳转到这一句"
              >
                {line.text}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-[240px] flex-col">
      <div className="mb-3 flex items-center gap-2 text-sm font-medium text-foreground">
        <MicVocal className="h-4 w-4 text-primary" strokeWidth={1.8} />
        <span>歌词</span>
        {song && (
          <span className="ml-auto truncate pl-3 text-xs font-normal text-muted-foreground">
            {song.name}
          </span>
        )}
      </div>
      <div className="min-h-0 flex-1">{renderContent()}</div>
    </div>
  );
});

MusicLyrics.displayName = 'MusicLyrics';

export default MusicLyrics;
