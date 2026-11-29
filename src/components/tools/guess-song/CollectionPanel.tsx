'use client';

/**
 * 曲库图鉴
 *
 * 把「答对过哪些歌」做成收集进度，给 800+ 首的曲库一个长期目标。
 *
 * 曲库会持续更新，所以这里的分母始终取「当前曲库去重后的歌名数」，
 * 而收集集合本身只增不减：
 * - 新歌上架 → 自动出现在待收集里，进度分母变大；
 * - 旧歌下架 → 历史收集保留，不参与当前分母计算，不会出现 38/37 这种越界。
 */

import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BookOpen, ChevronDown, Music2 } from 'lucide-react';
import { cn } from '@/utils/cn';
import { MOTION_EASE } from '@/utils/motion';
import type { GuessSong } from './songBank';

interface CollectionPanelProps {
  /** 当前可用曲库（在线优先，失败时为本地） */
  bank: readonly GuessSong[];
  /** 已收集的歌名（可能包含已下架的歌） */
  collected: readonly string[];
  /**
   * 答题 / 结算阶段强制收起
   *
   * 图鉴是次要信息，游戏进行时展开会占据大量空间、分散注意力；
   * 这里只做「视觉收起」，玩家之前的展开选择会保留，回到菜单自动恢复。
   */
  forceCollapsed?: boolean;
}

/** 最近收集展示数量 */
const RECENT_LIMIT = 6;

export function CollectionPanel({
  bank,
  collected,
  forceCollapsed = false,
}: CollectionPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const isExpanded = expanded && !forceCollapsed;

  const { ownedCount, percent, recent } = useMemo(() => {
    const collectedSet = new Set(collected);
    const owned = bank.filter((song) => collectedSet.has(song.name)).length;
    const ratio = bank.length > 0 ? owned / bank.length : 0;

    // 收集顺序是加入顺序，从后往前取最近认识、且当前曲库里还在的歌
    const byName = new Map(bank.map((song) => [song.name, song]));
    const recentSongs: GuessSong[] = [];
    for (let i = collected.length - 1; i >= 0 && recentSongs.length < RECENT_LIMIT; i -= 1) {
      const song = byName.get(collected[i]);
      if (song) recentSongs.push(song);
    }

    return { ownedCount: owned, percent: ratio, recent: recentSongs };
  }, [bank, collected]);

  return (
    /* 独立卡片：与游戏主面板同级，复用全站玻璃令牌与大面板圆角 */
    <div className="rounded-2xl border glass-card-strong p-3 sm:p-4">
      <button
        type="button"
        onClick={() => setExpanded((previous) => !previous)}
        aria-expanded={isExpanded}
        aria-controls="guess-collection-body"
        className={cn(
          // 整行可点：补上和全站可点击行一致的悬停底色与圆角
          '-m-1 flex w-full items-center gap-2 rounded-lg p-1 text-left transition-colors duration-200 hover:bg-primary/5',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background'
        )}
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
        </span>

        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold text-foreground">
            曲库图鉴
          </span>
          <span className="mt-0.5 block text-[10px] text-muted-foreground">
            曲库更新后，新歌会自动加入待收集
          </span>
        </span>

        <span className="shrink-0 text-xs font-semibold tabular-nums text-primary">
          {ownedCount} / {bank.length}
        </span>

        <ChevronDown
          className={cn(
            'h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200',
            isExpanded && 'rotate-180'
          )}
          aria-hidden="true"
        />
      </button>

      {/* 进度条 */}
      <div
        className="mt-2 h-1 overflow-hidden rounded-full bg-muted"
        aria-hidden="true"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-primary via-[#4db8ff] to-[#0099cc] transition-[width] duration-300"
          style={{ width: `${Math.min(100, Math.round(percent * 100))}%` }}
        />
      </div>

      {/* 展开区用高度过渡，与站内其他折叠面板的出现方式保持一致 */}
      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            key="collection-body"
            id="guess-collection-body"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: MOTION_EASE }}
            className="overflow-hidden"
          >
            <div className="mt-3 space-y-2">
              {recent.length > 0 ? (
                <>
                  <div className="text-[10px] text-muted-foreground">最近认识</div>
                  <ul className="grid grid-cols-2 gap-1.5">
                    {recent.map((song) => (
                      <li
                        key={song.name}
                        className="flex min-w-0 items-center gap-1.5 rounded-lg border border-border/50 bg-card/50 p-1"
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-md bg-primary/10">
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
                            <Music2
                              className="h-3 w-3 text-primary"
                              aria-hidden="true"
                            />
                          )}
                        </span>
                        <span className="truncate text-[10px] text-foreground">
                          {song.name}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="text-[10px] text-muted-foreground">
                  还没有收集到歌曲，答对一题就会记进图鉴。
                </p>
              )}

              <p className="text-[10px] text-muted-foreground">
                当前曲库还有 {Math.max(0, bank.length - ownedCount)} 首没听过
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
