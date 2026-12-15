'use client';

/**
 * 音乐馆「在线歌单」列表
 *
 * 网易云歌单最多约 800 首，不做一次性渲染：
 * - 搜索在客户端对歌名/歌手做过滤，命中的关键字会高亮；
 * - 默认只渲染前 60 首，滚动到底部附近再点「加载更多」；
 * - 行高紧凑，封面懒加载，避免一次性拉取几百张图。
 *
 * 视觉上与「天依精选」卡片、播放历史共用一套歌单语言：
 * 磨砂面板 + 顶部高光 + 悬停浮起的圆角行，序号位置悬停变为播放按钮，
 * 当前曲目用天依蓝描边、渐变底和跳动音条标出。
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ListMusic,
  Music2,
  Play,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';

import ArtistName from '@/components/music/ArtistName';
import PlayingBars from '@/components/music/PlayingBars';
import type { MusicOnlineStatus } from '@/hooks/useMusicEngine';
import type { ProcessedAudioItem } from '@/types/music';

interface MusicOnlineListProps {
  songs: ProcessedAudioItem[];
  status: MusicOnlineStatus;
  currentSong: ProcessedAudioItem | null;
  isPlaying: boolean;
  onPlay: (song: ProcessedAudioItem) => void;
  onReload: () => void;
}

const PAGE_SIZE = 60;

/**
 * 歌名 / 歌手搜索高亮
 *
 * 用下标的 indexOf 切片而不是正则拼接，避免用户输入的括号等字符
 * 破坏匹配；query 已在外部 trim + 转小写。
 */
function HighlightText({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>;

  const lower = text.toLowerCase();
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let match = lower.indexOf(query, cursor);
  let key = 0;

  while (match !== -1) {
    if (match > cursor) {
      nodes.push(<span key={key++}>{text.slice(cursor, match)}</span>);
    }
    nodes.push(
      <mark
        key={key++}
        className="rounded-sm bg-primary/25 px-0.5 text-inherit dark:bg-primary/30"
      >
        {text.slice(match, match + query.length)}
      </mark>
    );
    cursor = match + query.length;
    match = lower.indexOf(query, cursor);
  }

  if (cursor < text.length) {
    nodes.push(<span key={key++}>{text.slice(cursor)}</span>);
  }

  return <>{nodes}</>;
}

/**
 * 列表封面：加载失败时回退到音符占位，悬停时封面轻微放大
 */
function TrackCover({
  song,
  className = '',
}: {
  song: ProcessedAudioItem;
  className?: string;
}) {
  const [coverError, setCoverError] = useState(false);

  return (
    <span
      className={`relative block h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-muted shadow-sm ring-1 ring-black/5 dark:ring-white/10 ${className}`}
    >
      {song.cover && !coverError ? (
        <img
          src={song.cover}
          alt=""
          width={48}
          height={48}
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setCoverError(true)}
          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-110"
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/20 to-card">
          <Music2 className="h-4 w-4 text-primary/55" strokeWidth={1.7} />
        </span>
      )}
      {/* 顶部微光，让浅色封面也有轮廓 */}
      <span className="pointer-events-none absolute inset-0 rounded-xl bg-gradient-to-b from-white/15 via-transparent to-black/10" />
    </span>
  );
}

const MusicOnlineList = React.memo(function MusicOnlineList({
  songs,
  status,
  currentSong,
  isPlaying,
  onPlay,
  onReload,
}: MusicOnlineListProps) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const normalizedQuery = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    if (!normalizedQuery) return songs;

    return songs.filter(song => {
      return (
        song.name.toLowerCase().includes(normalizedQuery) ||
        song.artist.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [normalizedQuery, songs]);

  useEffect(() => {
    setLimit(PAGE_SIZE);
  }, [normalizedQuery]);

  const visible = filtered.slice(0, limit);
  const remaining = filtered.length - visible.length;
  const loadedPercent =
    filtered.length === 0 ? 0 : Math.min(100, (visible.length / filtered.length) * 100);

  const isCurrentSong = (song: ProcessedAudioItem) =>
    Boolean(
      currentSong &&
        currentSong.source !== 'local' &&
        currentSong.name === song.name &&
        currentSong.artist === song.artist
    );

  // ==================== 加载 / 失败状态 ====================

  if (songs.length === 0) {
    if (status === 'loading') {
      return (
        <div
          className="glass-card-strong overflow-hidden rounded-2xl border border-border/70"
          aria-label="在线歌单加载中"
          aria-busy="true"
        >
          <div className="flex flex-col gap-3 border-b border-border/50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="h-10 w-full animate-pulse rounded-full bg-muted sm:max-w-md" />
            <div className="h-6 w-24 animate-pulse rounded-full bg-muted/70" />
          </div>
          <div className="space-y-1 p-2 sm:p-3">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="flex items-center gap-4 rounded-xl px-3 py-2">
                <div className="h-4 w-5 animate-pulse rounded bg-muted/70" />
                <div className="h-11 w-11 animate-pulse rounded-xl bg-muted" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-1/3 animate-pulse rounded-full bg-muted" />
                  <div className="h-3 w-1/5 animate-pulse rounded-full bg-muted/70" />
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    return (
      <div className="glass-card flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border px-6 py-14 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-400/10 text-amber-500">
          <AlertCircle className="h-6 w-6" strokeWidth={1.6} />
        </span>
        <div>
          <p className="font-medium text-foreground">在线歌单暂时没有加载出来</p>
          <p className="mt-1 text-sm text-muted-foreground">
            可能是网易云接口波动，不影响本地精选曲目。
          </p>
        </div>
        <button
          type="button"
          onClick={onReload}
          className="mt-1 inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/10 px-4 py-2 text-sm font-medium text-primary-strong transition-colors duration-200 hover:border-primary/70 hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
        >
          <RefreshCw className="h-4 w-4" strokeWidth={2} />
          重新加载
        </button>
      </div>
    );
  }

  // ==================== 正常列表 ====================

  return (
    <section
      aria-label="在线歌单曲目"
      className="glass-card-strong relative overflow-hidden rounded-2xl border border-border/70"
    >
      {/* 顶部一线天依蓝高光，和正在播放卡片保持同一质感 */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent"
      />

      {/* ==================== 搜索与计数工具栏 ==================== */}
      <div className="relative border-b border-border/50 px-3 py-3.5 sm:px-5 sm:py-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-md">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.8}
            />
            {/* type="search" 在 Chrome/Edge/Safari 下会自带一个原生清除按钮，
                与下方自绘的 X 叠成两个删除按钮；这里用任意变体隐藏原生伪元素，
                保留 search 语义（移动端键盘搜索键），只留下与全站风格一致的圆钮 */}
            <input
              type="search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="搜索歌名或歌手"
              aria-label="搜索在线歌单"
              className="h-10 w-full rounded-full border border-border/70 bg-background/70 pl-10 pr-10 text-sm text-foreground shadow-inner outline-none transition-colors duration-200 placeholder:text-muted-foreground focus:border-primary/60 focus:bg-background focus:ring-4 focus:ring-primary/15 [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                aria-label="清除搜索"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary-strong tabular-nums">
              <ListMusic className="h-3.5 w-3.5" strokeWidth={1.9} />
              {normalizedQuery
                ? `找到 ${filtered.length} 首`
                : `共 ${songs.length} 首`}
            </span>
            {normalizedQuery && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="rounded-full px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:text-primary-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
              >
                清除筛选
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ==================== 曲目列表 / 空结果 ==================== */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2.5 px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary-strong">
            <Music2 className="h-5 w-5" strokeWidth={1.7} />
          </span>
          <p className="text-sm text-muted-foreground">
            没有找到包含「{query.trim()}」的歌曲
          </p>
          <button
            type="button"
            onClick={() => setQuery('')}
            className="text-xs font-medium text-primary-strong underline decoration-primary/40 underline-offset-4 transition-colors hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
          >
            清空搜索，看看全部 {songs.length} 首
          </button>
        </div>
      ) : (
        <>
          <ul className="grid grid-cols-1 gap-0.5 p-2 sm:p-3 lg:grid-cols-2 lg:gap-x-3">
            {visible.map((song, index) => {
              const current = isCurrentSong(song);

              return (
                <li key={`${song.name}-${song.artist}-${index}`}>
                  <button
                    type="button"
                    onClick={() => onPlay(song)}
                    aria-label={`播放 ${song.name} - ${song.artist}`}
                    aria-current={current ? 'true' : undefined}
                    className={`group relative flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 sm:gap-4 sm:px-3.5 ${
                      current
                        ? 'bg-gradient-to-r from-primary/15 via-primary/8 to-transparent shadow-[inset_0_0_0_1px_rgba(102,204,255,0.28)]'
                        : 'hover:bg-primary/[0.06]'
                    }`}
                  >
                    {current && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1/2 h-8 w-[3px] -translate-y-1/2 rounded-full bg-primary shadow-[0_0_10px_rgba(102,204,255,0.8)]"
                      />
                    )}

                    {/* 序号：悬停 / 聚焦时切换为圆形播放按钮；播放中显示跳动音条 */}
                    <span className="relative flex h-9 w-9 shrink-0 items-center justify-center">
                      {current && isPlaying ? (
                        <PlayingBars className="h-3.5" />
                      ) : (
                        <span
                          className={`text-xs tabular-nums transition-opacity duration-200 group-hover:opacity-0 group-focus-visible:opacity-0 ${
                            current
                              ? 'font-semibold text-primary-strong'
                              : 'text-muted-foreground'
                          }`}
                        >
                          {String(index + 1).padStart(2, '0')}
                        </span>
                      )}
                      {!(current && isPlaying) && (
                        <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-all duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
                          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_4px_12px_rgba(102,204,255,0.45)]">
                            <Play className="ml-0.5 h-3.5 w-3.5" strokeWidth={2} fill="currentColor" />
                          </span>
                        </span>
                      )}
                    </span>

                    <TrackCover song={song} />

                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate text-sm font-medium tracking-tight sm:text-[15px] ${
                          current ? 'text-primary-strong' : 'text-foreground'
                        }`}
                      >
                        <HighlightText text={song.name} query={normalizedQuery} />
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                        {normalizedQuery ? (
                          <HighlightText text={song.artist} query={normalizedQuery} />
                        ) : (
                          <ArtistName text={song.artist} />
                        )}
                      </span>
                    </span>

                    {current ? (
                      <span className="hidden shrink-0 items-center gap-1.5 rounded-full border border-primary/25 bg-card/70 px-2.5 py-1 text-[11px] font-medium text-primary-strong sm:inline-flex">
                        {isPlaying ? '正在播放' : '已暂停'}
                      </span>
                    ) : (
                      <span className="hidden shrink-0 items-center gap-1 text-[11px] font-medium text-primary-strong opacity-0 transition-opacity duration-200 group-hover:opacity-100 sm:inline-flex">
                        播放
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          {/* ==================== 加载更多：进度 + 剩余数量 ==================== */}
          <div className="border-t border-border/50 px-4 py-4 sm:px-5">
            {remaining > 0 ? (
              <div className="flex flex-col items-center gap-2.5">
                <div
                  className="h-1 w-full max-w-[260px] overflow-hidden rounded-full bg-foreground/10"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={filtered.length}
                  aria-valuenow={visible.length}
                  aria-label="歌单已显示进度"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-primary/50 to-primary transition-[width] duration-500 ease-out"
                    style={{ width: `${loadedPercent}%` }}
                  />
                </div>
                <p className="text-[11px] tabular-nums text-muted-foreground">
                  已显示 {visible.length} / {filtered.length} 首
                </p>
                <button
                  type="button"
                  onClick={() => setLimit(current => current + PAGE_SIZE)}
                  className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/5 px-5 py-2 text-sm font-medium text-primary-strong transition-all duration-200 hover:border-primary/50 hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                >
                  <ChevronDown className="h-4 w-4" strokeWidth={2} />
                  加载更多（还有 {remaining} 首）
                </button>
              </div>
            ) : (
              <p className="text-center text-[11px] text-muted-foreground">
                已显示全部 {filtered.length} 首
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
});

MusicOnlineList.displayName = 'MusicOnlineList';

export default MusicOnlineList;
