'use client';

/**
 * 音乐馆「正在播放」卡片
 *
 * 卡片内布局参考播放器：左侧黑胶唱机，右侧曲目信息与滚动歌词，
 * 底部一条横贯卡片的进度与控制条。外层仍是全站统一的磨砂卡片，
 * 与音乐馆页头、曲库卡片的视觉语言保持一致。
 */

import React, { useState } from 'react';
import {
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';

import ArtistName from '@/components/music/ArtistName';
import MusicLyrics from '@/components/music/MusicLyrics';
import PlayingBars from '@/components/music/PlayingBars';
import ProgressBar from '@/components/music/ProgressBar';
import VinylStage from '@/components/music/VinylStage';
import VolumeSlider from '@/components/music/VolumeSlider';
import { useMusicTime } from '@/hooks/useMusicEngine';
import type { MusicEngine } from '@/hooks/useMusicEngine';
import type { ProcessedAudioItem, PlayMode } from '@/types/music';

interface MusicNowPlayingProps {
  engine: MusicEngine;
}

const PLAY_MODE_CONFIG: Record<
  PlayMode,
  { label: string; icon: typeof Repeat }
> = {
  list: { label: '列表循环', icon: Repeat },
  random: { label: '随机播放', icon: Shuffle },
  single: { label: '单曲循环', icon: Repeat1 },
};

interface QuickPickProps {
  song: ProcessedAudioItem;
  onPlay: () => void;
}

function QuickPick({ song, onPlay }: QuickPickProps) {
  const [coverError, setCoverError] = useState(false);

  return (
    <button
      type="button"
      onClick={onPlay}
      aria-label={`播放 ${song.name} - ${song.artist}`}
      className="group flex min-w-0 items-center gap-3 rounded-xl border border-transparent px-2 py-1.5 text-left transition-colors duration-200 hover:border-primary/20 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
    >
      <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-muted ring-1 ring-black/5 dark:ring-white/5">
        {song.cover && !coverError ? (
          <img
            src={song.cover}
            alt=""
            width={36}
            height={36}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setCoverError(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center">
            <Music2 className="h-4 w-4 text-primary/50" strokeWidth={1.6} />
          </span>
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">
          {song.name}
        </span>
        <span className="block truncate text-[11px] text-muted-foreground">
          <ArtistName text={song.artist} />
        </span>
      </span>

      <Play
        className="h-3.5 w-3.5 shrink-0 text-primary-strong opacity-0 transition-opacity duration-200 group-hover:opacity-100"
        strokeWidth={2}
        fill="currentColor"
      />
    </button>
  );
}

const MusicNowPlaying = React.memo(function MusicNowPlaying({
  engine,
}: MusicNowPlayingProps) {
  const { currentSong, isPlaying, playMode, volume, isMuted } = engine;
  const { currentTime, duration } = useMusicTime();

  const modeConfig = PLAY_MODE_CONFIG[playMode];
  const ModeIcon = modeConfig.icon;
  const hasLocalSongs = engine.localSongs.length > 0;
  const sourceLabel = currentSong
    ? currentSong.source === 'local'
      ? '本地精选'
      : '在线歌单'
    : '';

  const controlButtonClass =
    'glass-card-strong inline-flex h-10 w-10 items-center justify-center rounded-full border border-primary/20 text-foreground transition-colors duration-200 hover:border-primary/50 hover:bg-primary/10 hover:text-primary-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60';

  return (
    <section
      aria-label="正在播放"
      className="glass-card-strong relative overflow-hidden rounded-2xl border border-primary/15 p-5 shadow-card sm:p-7"
    >
      {/* 氛围层：当前封面做超模糊底色，无封面时退回天依蓝光斑 */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {currentSong?.cover && (
          <div
            className="absolute inset-0 scale-110 bg-cover bg-center blur-3xl"
            style={{
              backgroundImage: `url(${JSON.stringify(currentSong.cover)})`,
              opacity: 0.24,
            }}
          />
        )}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(135deg, color-mix(in srgb, var(--card) 84%, transparent), color-mix(in srgb, var(--card) 70%, transparent) 50%, color-mix(in srgb, var(--card) 86%, transparent))',
          }}
        />
        <div className="absolute -left-20 -top-24 h-64 w-64 rounded-full bg-primary/15 blur-3xl" />
        <div className="absolute -bottom-28 -right-20 h-72 w-72 rounded-full bg-sky-400/10 blur-3xl" />
        <div className="absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent" />
      </div>

      <div className="relative z-10">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-center lg:gap-8">
          {/* ==================== 左：黑胶唱机 ==================== */}
          <div className="flex flex-col items-center justify-center">
            <VinylStage song={currentSong} isPlaying={isPlaying} />
          </div>

          {/* ==================== 右：曲目信息 + 歌词 ==================== */}
          <div className="flex min-w-0 flex-col lg:border-l lg:border-primary/10 lg:pl-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary-strong shadow-sm">
                <Sparkles className="h-3 w-3" strokeWidth={2} />
                {currentSong ? sourceLabel : '天依音乐馆'}
              </span>
              {currentSong && (
                <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  {isPlaying ? (
                    <PlayingBars className="h-3" />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/50" />
                  )}
                  {isPlaying ? '正在播放' : '已暂停'}
                </span>
              )}
            </div>

            <h2 className="mt-3 truncate font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {currentSong?.name ?? '还没有开始播放'}
            </h2>
            <p className="mt-1.5 truncate text-sm text-muted-foreground">
              {currentSong ? (
                <ArtistName text={currentSong.artist} />
              ) : (
                '从下面的歌单里挑一首，让天依唱给你听'
              )}
            </p>

            {!currentSong && hasLocalSongs && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => engine.playAll('local')}
                  className="inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-[0_8px_22px_rgba(102,204,255,0.35)] transition-all duration-200 hover:border-primary/70 hover:bg-primary-strong hover:shadow-[0_10px_26px_rgba(102,204,255,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                >
                  <Play className="h-4 w-4" strokeWidth={2} fill="currentColor" />
                  播放精选
                </button>
                <button
                  type="button"
                  onClick={() => engine.shufflePlay('local')}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-card/70 px-4 py-2 text-sm text-muted-foreground transition-colors duration-200 hover:border-primary/40 hover:text-primary-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                >
                  <Shuffle className="h-4 w-4" strokeWidth={2} />
                  随便听听
                </button>
              </div>
            )}

            {/* 歌词 / 推荐：固定高度，避免歌词滚动把整张卡片无限拉长 */}
            <div
              className="mt-4"
              style={{ height: 'clamp(300px, 34vw, 380px)' }}
            >
              {currentSong ? (
                <MusicLyrics song={currentSong} onSeek={engine.seek} isPlaying={isPlaying} />
              ) : engine.localSongs.length > 0 ? (
                <div className="h-full overflow-y-auto rounded-xl border border-primary/10 bg-background/40 p-3">
                  <div className="mb-2 flex items-center gap-2 px-1 text-sm font-medium text-foreground">
                    <Sparkles className="h-4 w-4 text-primary" strokeWidth={1.8} />
                    从这里开始
                    <span className="ml-auto text-[11px] font-normal text-muted-foreground">
                      天依精选
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-0.5 sm:grid-cols-2">
                    {engine.localSongs.slice(0, 8).map(song => (
                      <QuickPick
                        key={`${song.name}-${song.artist}`}
                        song={song}
                        onPlay={() => engine.playSong(song, 'local')}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <MusicLyrics song={null} onSeek={engine.seek} />
              )}
            </div>
          </div>
        </div>

        {/* ==================== 底部控制条 ==================== */}
        <div className="relative mt-5 pt-3">
          {/* 分隔线换成两端渐隐的天依蓝细线，与卡片顶部高光呼应，不再横切整张卡片 */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/35 to-transparent"
          />
          <ProgressBar
            currentTime={currentTime}
            duration={duration}
            onSeek={engine.seek}
          />

          <div className="mt-1 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div className="flex items-center justify-start">
              <button
                type="button"
                onClick={engine.cyclePlayMode}
                className={controlButtonClass}
                aria-label={`播放模式：${modeConfig.label}`}
                title={`播放模式：${modeConfig.label}`}
              >
                <ModeIcon className="h-4 w-4" strokeWidth={2} />
              </button>
            </div>

            <div className="flex items-center justify-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={engine.prev}
                className={controlButtonClass}
                aria-label="上一首"
                title="上一首"
              >
                <SkipBack className="h-4 w-4" strokeWidth={2} />
              </button>

              <button
                type="button"
                onClick={engine.toggle}
                className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-primary/40 bg-primary text-primary-foreground shadow-lg transition-transform duration-200 hover:scale-105 hover:bg-primary-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                aria-label={isPlaying ? '暂停' : '播放'}
                title={isPlaying ? '暂停' : '播放'}
              >
                {isPlaying ? (
                  <Pause className="h-5 w-5" strokeWidth={2} fill="currentColor" />
                ) : (
                  <Play className="ml-0.5 h-5 w-5" strokeWidth={2} fill="currentColor" />
                )}
              </button>

              <button
                type="button"
                onClick={engine.next}
                className={controlButtonClass}
                aria-label="下一首"
                title="下一首"
              >
                <SkipForward className="h-4 w-4" strokeWidth={2} />
              </button>
            </div>

            {/* Live2D 看板娘固定在视口右下角（right:80px、层级 10000），
                卡片右侧需要让出她的宽度，否则音量滑块会被画布盖住点不到；
                视口足够宽（≥1936px）时卡片已完全避开，取消内缩恢复对称 */}
            <div className="flex items-center justify-end gap-2 sm:gap-3 lg:pr-56 min-[1936px]:pr-0">
              <button
                type="button"
                onClick={engine.toggleMute}
                className={controlButtonClass}
                aria-label={isMuted ? '取消静音' : '静音'}
                title={isMuted ? '取消静音' : '静音'}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-4 w-4" strokeWidth={2} />
                ) : (
                  <Volume2 className="h-4 w-4" strokeWidth={2} />
                )}
              </button>
              <div className="hidden w-24 sm:block">
                <VolumeSlider
                  volume={volume}
                  isMuted={isMuted}
                  onVolumeChange={engine.setVolume}
                  onToggleMute={engine.toggleMute}
                  showMuteButton={false}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});

MusicNowPlaying.displayName = 'MusicNowPlaying';

export default MusicNowPlaying;
