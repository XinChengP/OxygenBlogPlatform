'use client';

/**
 * 音乐馆页面
 *
 * 页面结构与其它内容页保持一致：页头 + 统计胶囊 + 「正在播放」卡片 +
 * 曲库分区（天依精选 / 在线歌单 / 最近播放）+ 底部迷你播放条。
 */

import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  Disc3,
  Headphones,
  History,
  MicVocal,
  Music2,
  Play,
  Radio,
  Shuffle,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';

import ArtistName from '@/components/music/ArtistName';
import MusicNowPlaying from '@/components/music/MusicNowPlaying';
import MusicOnlineList from '@/components/music/MusicOnlineList';
import PlayingBars from '@/components/music/PlayingBars';
import PageHeader from '@/components/ui/PageHeader';
import { useBackgroundStyle } from '@/hooks/useBackgroundStyle';
import { useMusicEngine } from '@/hooks/useMusicEngine';
import type { MusicHistoryItem, ProcessedAudioItem } from '@/types/music';

type MusicTab = 'local' | 'online' | 'history';

interface LocalTrackCardProps {
  song: ProcessedAudioItem;
  /** 在该曲单中的顺序（从 0 开始，展示为两位数角标） */
  index: number;
  isCurrent: boolean;
  isPlaying: boolean;
  onPlay: () => void;
}

/**
 * 本地精选卡片
 *
 * 封面加载失败时回退到音符占位；悬停才出现的播放按钮不做键盘焦点陷阱，
 * 整张卡本身可点击。视觉上做成「唱片封套」：封面为主角，左上角序号角标，
 * 悬停浮起并露出天依蓝播放圆钮，与在线歌单的行内播放按钮呼应。
 */
const LocalTrackCard = React.memo(function LocalTrackCard({
  song,
  index,
  isCurrent,
  isPlaying,
  onPlay,
}: LocalTrackCardProps) {
  const [coverError, setCoverError] = useState(false);

  return (
    <button
      type="button"
      onClick={onPlay}
      aria-label={`播放 ${song.name} - ${song.artist}`}
      aria-current={isCurrent ? 'true' : undefined}
      className={`group glass-card-strong relative flex flex-col rounded-xl border p-2 text-left transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
        isCurrent
          ? 'border-primary/45 bg-card/95 shadow-[0_14px_38px_rgba(102,204,255,0.24)] ring-1 ring-primary/20'
          : 'border-border/60 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-card-hover'
      }`}
    >
      <span className="relative block aspect-square overflow-hidden rounded-xl bg-muted shadow-sm ring-1 ring-black/5 dark:ring-white/10">
        {song.cover && !coverError ? (
          <img
            src={song.cover}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setCoverError(true)}
            className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/20 to-card">
            <Music2 className="h-8 w-8 text-primary/50" strokeWidth={1.5} />
          </span>
        )}

        {/* 常驻底部压暗，保证歌词角标与播放按钮在浅色封面也有轮廓 */}
        <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-black/0 to-transparent opacity-80" />
        <span className="pointer-events-none absolute inset-0 bg-primary/10 opacity-0 transition-opacity duration-300 group-hover:opacity-100" />

        {/* 悬停播放圆钮：整体放大 + 上浮，键盘聚焦时同样可见 */}
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100">
          <span className="flex h-12 w-12 translate-y-1.5 scale-90 items-center justify-center rounded-full border border-white/40 bg-primary text-primary-foreground shadow-[0_10px_28px_rgba(102,204,255,0.55)] ring-4 ring-white/20 transition-all duration-300 group-hover:translate-y-0 group-hover:scale-100">
            <Play className="ml-0.5 h-5 w-5" strokeWidth={2} fill="currentColor" />
          </span>
        </span>

        {isCurrent ? (
          <span className="absolute left-2 top-2 flex h-6 items-center gap-1.5 rounded-full border border-white/50 bg-background/80 px-2 shadow-sm backdrop-blur-sm">
            {isPlaying ? (
              <PlayingBars className="h-3" />
            ) : (
              <span className="h-1.5 w-1.5 rounded-full bg-primary shadow-[0_0_8px_rgba(102,204,255,0.9)]" />
            )}
            <span className="text-[10px] font-semibold tabular-nums text-primary-strong">
              {String(index + 1).padStart(2, '0')}
            </span>
          </span>
        ) : (
          <span className="absolute left-2 top-2 inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-black/45 px-1.5 text-[10px] font-semibold tabular-nums text-white/90 backdrop-blur-sm">
            {String(index + 1).padStart(2, '0')}
          </span>
        )}

        {song.lrc && (
          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full border border-white/25 bg-black/40 px-1.5 py-0.5 text-[9px] font-medium leading-none text-white/90 backdrop-blur-sm">
            <MicVocal className="h-2.5 w-2.5" strokeWidth={2} />
            歌词
          </span>
        )}
      </span>

      <span className="mt-2.5 block px-1">
        <span
          className={`block truncate text-sm font-semibold tracking-tight transition-colors duration-200 ${
            isCurrent
              ? 'text-primary-strong'
              : 'text-foreground group-hover:text-primary-strong'
          }`}
          title={song.name}
        >
          {song.name}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
          <ArtistName text={song.artist} />
        </span>
      </span>
    </button>
  );
});

const LocalTrackCardMemo = LocalTrackCard;

/**
 * 把播放历史项解析成当前曲库中的可播放歌曲
 *
 * 历史只存了歌名与歌手（不存音频地址），在线歌单更新后可能找不到，
 * 此时保留展示但不再允许点击。
 */
function resolveHistoryItem(
  item: MusicHistoryItem,
  localSongs: ProcessedAudioItem[],
  onlineSongs: ProcessedAudioItem[]
): { song: ProcessedAudioItem; source: 'local' | 'online' } | null {
  const local = localSongs.find(
    song => song.name === item.name && song.artist === item.artist
  );
  if (local) return { song: local, source: 'local' };

  const online = onlineSongs.find(
    song => song.name === item.name && song.artist === item.artist
  );
  if (online) return { song: online, source: 'online' };

  return null;
}

/** 播放历史时间：显示为“月/日 时:分” */
function formatPlayedAt(timestamp: number): string {
  return new Date(timestamp).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface HistoryRowProps {
  item: MusicHistoryItem;
  /** 在历史列表中的顺序（从 0 开始，展示为两位数序号） */
  index: number;
  resolved: { song: ProcessedAudioItem; source: 'local' | 'online' } | null;
  isCurrent: boolean;
  isPlaying: boolean;
  onPlay: () => void;
}

/**
 * 播放历史行
 *
 * 与在线歌单共用一套行样式：序号悬停变播放圆钮、圆角封面、
 * 天依蓝渐变底标记当前曲目；已不在当前曲库的记录保留展示但不可点。
 */
const HistoryRow = React.memo(function HistoryRow({
  item,
  index,
  resolved,
  isCurrent,
  isPlaying,
  onPlay,
}: HistoryRowProps) {
  const [coverError, setCoverError] = useState(false);
  const cover = resolved?.song.cover;

  return (
    <li>
      <button
        type="button"
        onClick={onPlay}
        disabled={!resolved}
        aria-label={
          resolved
            ? `播放 ${item.name} - ${item.artist}`
            : `${item.name} 已不在当前歌单`
        }
        aria-current={isCurrent ? 'true' : undefined}
        className={`group relative flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 sm:gap-4 sm:px-3.5 ${
          isCurrent
            ? 'bg-gradient-to-r from-primary/15 via-primary/8 to-transparent shadow-[inset_0_0_0_1px_rgba(102,204,255,0.28)]'
            : resolved
              ? 'hover:bg-primary/[0.06]'
              : 'cursor-not-allowed opacity-55'
        }`}
      >
        {isCurrent && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1/2 h-8 w-[3px] -translate-y-1/2 rounded-full bg-primary shadow-[0_0_10px_rgba(102,204,255,0.8)]"
          />
        )}

        <span className="relative flex h-9 w-9 shrink-0 items-center justify-center">
          {isCurrent && isPlaying ? (
            <PlayingBars className="h-3.5" />
          ) : (
            <span
              className={`text-xs tabular-nums transition-opacity duration-200 ${
                resolved ? 'group-hover:opacity-0 group-focus-visible:opacity-0' : ''
              } ${
                isCurrent
                  ? 'font-semibold text-primary-strong'
                  : 'text-muted-foreground'
              }`}
            >
              {String(index + 1).padStart(2, '0')}
            </span>
          )}
          {resolved && !(isCurrent && isPlaying) && (
            <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-all duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_4px_12px_rgba(102,204,255,0.45)]">
                <Play className="ml-0.5 h-3.5 w-3.5" strokeWidth={2} fill="currentColor" />
              </span>
            </span>
          )}
        </span>

        <span className="relative block h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-muted shadow-sm ring-1 ring-black/5 dark:ring-white/10">
          {cover && !coverError ? (
            <img
              src={cover}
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
          <span className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/15 via-transparent to-black/10" />
        </span>

        <span className="min-w-0 flex-1">
          <span
            className={`block truncate text-sm font-medium tracking-tight sm:text-[15px] ${
              isCurrent ? 'text-primary-strong' : 'text-foreground'
            }`}
          >
            {item.name}
          </span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            <ArtistName text={item.artist} />
          </span>
        </span>

        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="rounded-full border border-border/60 bg-background/50 px-2 py-0.5 text-[10px] tabular-nums text-muted-foreground">
            {formatPlayedAt(item.playedAt)}
          </span>
          {!resolved && (
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
              已不在歌单
            </span>
          )}
        </span>
      </button>
    </li>
  );
});

export default function MusicPageClient() {
  const { containerStyle } = useBackgroundStyle('music');
  const engine = useMusicEngine();

  const [tab, setTab] = useState<MusicTab>('local');

  const {
    localSongs,
    onlineSongs,
    localStatus,
    onlineStatus,
    currentSong,
    isPlaying,
    history,
  } = engine;

  const currentSongKey = currentSong ? `${currentSong.name}|${currentSong.artist}` : '';

  const isCurrentLocal = (song: ProcessedAudioItem) =>
    Boolean(
      currentSong &&
        currentSong.source === 'local' &&
        `${currentSong.name}|${currentSong.artist}` === `${song.name}|${song.artist}`
    );

  const tabs = useMemo(
    () => [
      {
        id: 'local' as const,
        label: '天依精选',
        icon: Headphones,
        count: localSongs.length,
      },
      {
        id: 'online' as const,
        label: '在线歌单',
        icon: Radio,
        count: onlineStatus === 'ready' ? onlineSongs.length : undefined,
      },
      {
        id: 'history' as const,
        label: '最近播放',
        icon: History,
        count: history.length,
      },
    ],
    [history.length, localSongs.length, onlineSongs.length, onlineStatus]
  );

  const renderLocalSongs = () => {
    if (localStatus === 'loading') {
      return (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, index) => (
            <div
              key={index}
              className="glass-card rounded-xl border border-border/60 p-2"
            >
              <div className="aspect-square animate-pulse rounded-xl bg-muted" />
              <div className="mt-2.5 h-3.5 w-3/4 animate-pulse rounded-full bg-muted" />
              <div className="mt-2 h-3 w-1/2 animate-pulse rounded-full bg-muted/70" />
            </div>
          ))}
        </div>
      );
    }

    if (localSongs.length === 0) {
      return (
        <div className="glass-card flex flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-border px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary-strong">
            <Music2 className="h-5 w-5" strokeWidth={1.7} />
          </span>
          <p className="text-sm text-muted-foreground">
            本地精选没有加载出来，试试刷新页面
          </p>
        </div>
      );
    }

    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
        {localSongs.map((song, index) => (
          <LocalTrackCardMemo
            key={`${song.name}-${song.artist}`}
            song={song}
            index={index}
            isCurrent={isCurrentLocal(song)}
            isPlaying={isPlaying}
            onPlay={() => engine.playSong(song, 'local')}
          />
        ))}
      </div>
    );
  };

  const renderHistory = () => {
    if (history.length === 0) {
      return (
        <div className="glass-card flex flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-border px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary-strong">
            <History className="h-5 w-5" strokeWidth={1.7} />
          </span>
          <p className="text-sm text-muted-foreground">
            还没有播放记录，去听一首吧
          </p>
        </div>
      );
    }

    return (
      <section
        aria-label="最近播放记录"
        className="glass-card-strong relative overflow-hidden rounded-2xl border border-border/70"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent"
        />
        <ul className="space-y-0.5 p-2 sm:p-3">
          {history.map((item, index) => {
            const resolved = resolveHistoryItem(item, localSongs, onlineSongs);
            const isCurrent = currentSongKey === `${item.name}|${item.artist}`;

            return (
              <HistoryRow
                key={`${item.id}-${item.playedAt}`}
                item={item}
                index={index}
                resolved={resolved}
                isCurrent={isCurrent}
                isPlaying={isPlaying}
                onPlay={() => {
                  if (resolved) engine.playSong(resolved.song, resolved.source);
                }}
              />
            );
          })}
        </ul>
      </section>
    );
  };

  return (
    <main
      className={`min-h-screen transition-colors duration-300 ${containerStyle.className}`}
      style={containerStyle.style}
    >
      {/* 迷你播放条已移除，底部统一使用常规留白，不再为固定栏额外让出空间 */}
      <div className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        {/* 页头统一走全站 PageHeader：标题尺寸、投影与入场动效同画廊、动态页一致 */}
        <div className="mx-auto mb-8 max-w-4xl">
          <PageHeader
            title="音乐馆"
            description="天依的歌声与歌单，陪你慢慢逛"
            icon={<Disc3 className="h-full w-full" strokeWidth={1.6} />}
            size="lg"
          />

          {/* 曲目统计胶囊：把三个分区的数量提前摊开，省得逐个切 tab 才知道有多少 */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/15 glass-card-strong px-3 py-1 text-[11px] text-muted-foreground">
              <Headphones className="h-3 w-3 text-primary" strokeWidth={1.9} />
              本地精选
              <span className="font-semibold tabular-nums text-primary-strong">
                {localStatus === 'loading' ? '—' : localSongs.length}
              </span>
              首
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/15 glass-card-strong px-3 py-1 text-[11px] text-muted-foreground">
              <Radio className="h-3 w-3 text-primary" strokeWidth={1.9} />
              在线歌单
              <span className="font-semibold tabular-nums text-primary-strong">
                {onlineStatus === 'ready' ? onlineSongs.length : '—'}
              </span>
              首
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/15 glass-card-strong px-3 py-1 text-[11px] text-muted-foreground">
              <History className="h-3 w-3 text-primary" strokeWidth={1.9} />
              最近播放
              <span className="font-semibold tabular-nums text-primary-strong">
                {history.length}
              </span>
              条
            </span>
          </div>
        </div>

        {/* 播放错误提示 */}
        {engine.error && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
            <p className="flex-1">{engine.error}</p>
            <button
              type="button"
              onClick={engine.clearError}
              className="rounded-full p-1 transition-colors hover:bg-amber-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
              aria-label="关闭提示"
            >
              <X className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        )}

        {/* 正在播放卡片 */}
        <MusicNowPlaying engine={engine} />

        {/* 分区切换与批量操作：批量按钮紧跟歌单标签左侧排列，选完歌单即可就近播放，
            不再孤立放在最右端（原位置在首屏下方恰好落入右下角看板娘立绘区，按钮会被遮挡） */}
        <div className="mb-5 mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-start sm:gap-4">
          <div
            role="tablist"
            aria-label="音乐馆分区"
            className="glass-card-strong inline-flex w-full overflow-x-auto rounded-2xl border border-border/60 p-1 sm:w-auto"
          >
            {tabs.map(item => {
              const Icon = item.icon;
              const active = tab === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={`music-panel-${item.id}`}
                  onClick={() => setTab(item.id)}
                  className={`relative inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 sm:flex-none ${
                    active
                      ? 'text-primary-foreground'
                      : 'text-muted-foreground hover:bg-primary/5 hover:text-primary-strong'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="music-tab-pill"
                      className="absolute inset-0 rounded-xl bg-gradient-to-br from-primary via-primary to-primary/85 shadow-[0_6px_18px_rgba(102,204,255,0.4)]"
                      transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-2">
                    <Icon className="h-4 w-4" strokeWidth={1.9} />
                    {item.label}
                    {typeof item.count === 'number' && (
                      <span
                        className={`hidden rounded-full px-1.5 py-0.5 text-[10px] tabular-nums transition-colors duration-200 sm:inline ${
                          active
                            ? 'bg-white/25 text-white'
                            : 'bg-primary/10 text-primary-strong'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tab !== 'history' && (
              <>
                <button
                  type="button"
                  onClick={() => engine.playAll(tab)}
                  disabled={
                    tab === 'local'
                      ? localSongs.length === 0
                      : onlineSongs.length === 0
                  }
                  className="inline-flex items-center gap-2 rounded-full border border-primary/50 bg-gradient-to-br from-primary via-primary to-primary/85 px-4 py-2 text-sm font-medium text-primary-foreground shadow-[0_8px_22px_rgba(102,204,255,0.34)] transition-all duration-200 hover:border-primary/70 hover:brightness-105 hover:shadow-[0_10px_26px_rgba(102,204,255,0.44)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Play className="h-4 w-4" strokeWidth={2} fill="currentColor" />
                  播放全部
                </button>
                <button
                  type="button"
                  onClick={() => engine.shufflePlay(tab)}
                  disabled={
                    tab === 'local'
                      ? localSongs.length === 0
                      : onlineSongs.length === 0
                  }
                  className="glass-card-strong inline-flex items-center gap-2 rounded-full border border-border/70 px-4 py-2 text-sm text-muted-foreground transition-colors duration-200 hover:border-primary/40 hover:text-primary-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Shuffle className="h-4 w-4" strokeWidth={2} />
                  随机
                </button>
              </>
            )}

            {tab === 'history' && history.length > 0 && (
              <button
                type="button"
                onClick={engine.clearHistory}
                className="glass-card-strong inline-flex items-center gap-2 rounded-full border border-border/70 px-4 py-2 text-sm text-muted-foreground transition-colors duration-200 hover:border-red-400/40 hover:text-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/60"
              >
                <Trash2 className="h-4 w-4" strokeWidth={2} />
                清空记录
              </button>
            )}
          </div>
        </div>

        {/* 分区内容 */}
        <div
          id={`music-panel-${tab}`}
          role="tabpanel"
          aria-label={tabs.find(item => item.id === tab)?.label}
        >
          {tab === 'local' && renderLocalSongs()}

          {tab === 'online' && (
            <MusicOnlineList
              songs={onlineSongs}
              status={onlineStatus}
              currentSong={currentSong}
              isPlaying={isPlaying}
              onPlay={song => engine.playSong(song, 'online')}
              onReload={() => {
                void engine.reloadOnline();
              }}
            />
          )}

          {tab === 'history' && renderHistory()}
        </div>

        {/* 在线歌单来源说明 */}
        <p className="mt-8 flex items-center justify-center gap-1.5 text-center text-[11px] text-muted-foreground">
          
        </p>
      </div>
    </main>
  );
}
