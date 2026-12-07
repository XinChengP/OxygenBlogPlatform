'use client';

/**
 * 结算页的错题回顾
 *
 * 猜歌最有价值的时刻是「这首我没听过」，所以答错的歌不能只是标红，
 * 这里把本局错题列出来，点「去听」直接交给站内播放器播放整首。
 */

import { Check, Music2, Play } from 'lucide-react';
import { cn } from '@/utils/cn';
import type { GuessSong } from './songBank';

interface WrongAnswerListProps {
  /** 本局答错的歌，按题目顺序 */
  songs: readonly GuessSong[];
  /** 刚点了「去听」的歌名，用于按钮短暂反馈 */
  playedName: string | null;
  onPlay: (song: GuessSong) => void;
}

export function WrongAnswerList({
  songs,
  playedName,
  onPlay,
}: WrongAnswerListProps) {
  if (songs.length === 0) return null;

  return (
    <div className="mt-6 text-left">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          本局错题 · {songs.length} 首
        </span>
        <span className="text-[10px] text-muted-foreground">
          点「去听」播放整首
        </span>
      </div>

      <ul className="max-h-56 space-y-2 overflow-y-auto pr-1">
        {songs.map((song) => {
          const played = playedName === song.name;

          return (
            <li
              key={song.name}
              className="flex items-center gap-2.5 rounded-xl border border-border/60 bg-card/50 p-2"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary/10 ring-1 ring-border/50">
                {song.cover ? (
                  <img
                    src={song.cover}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                    onError={(event) => {
                      event.currentTarget.style.display = 'none';
                    }}
                  />
                ) : (
                  <Music2 className="h-4 w-4 text-primary" aria-hidden="true" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-foreground">
                  {song.name}
                </div>
                <div className="truncate text-[11px] text-muted-foreground">
                  {song.artist}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onPlay(song)}
                className={cn(
                  // 圆角与全站小号控件保持一致（rounded-lg），不用胶囊形
                  'inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60',
                  played
                    ? 'border-emerald-400/60 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                    : 'border-primary/30 bg-primary/10 text-primary-strong hover:bg-primary/15'
                )}
              >
                {played ? (
                  <Check className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Play className="h-3 w-3" aria-hidden="true" />
                )}
                {played ? '已开始' : '去听'}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
