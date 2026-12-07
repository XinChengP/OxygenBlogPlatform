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
 *
 * 展示分三层：
 * - 收起态：大号收集数、百分比、下一个里程碑还差几首；
 * - 「最近认识」：最近收集的歌 + 随机待收集推荐；
 * - 「全部曲目」：搜索 + 已认识/未认识筛选 + 分页浏览完整曲库。
 */

import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Music2,
  Search,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { MOTION_EASE } from '@/utils/motion';
import { shuffle, type GuessSong } from './songBank';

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

/** 最近收集 / 待收集推荐的展示数量 */
const RECENT_LIMIT = 6;

/** 全部曲目每页数量：2 列 × 12 行 */
const PAGE_SIZE = 24;

/** 收集里程碑：收起态提示「下一个目标还差几首」 */
const COLLECT_MILESTONES: readonly number[] = [10, 50, 100, 300, 500];

type CollectionTab = 'recent' | 'all';
type CollectionFilter = 'all' | 'owned' | 'unowned';

const FILTER_LABELS: Record<CollectionFilter, string> = {
  all: '全部',
  owned: '已认识',
  unowned: '未认识',
};

/** 单首歌曲的小卡片：封面 + 歌名，可选右上角状态标记 */
function SongChip({
  song,
  owned,
  showState = false,
}: {
  song: GuessSong;
  owned: boolean;
  showState?: boolean;
}) {
  return (
    <li className="flex min-w-0 items-center gap-1.5 rounded-lg border border-border/50 bg-card/50 p-1">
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
          <Music2 className="h-3 w-3 text-primary" aria-hidden="true" />
        )}
      </span>
      <span
        className={cn(
          'truncate text-[10px]',
          owned ? 'text-foreground' : 'text-muted-foreground'
        )}
        title={song.name}
      >
        {song.name}
      </span>
      {showState && (
        <span className="ml-auto shrink-0">
          {owned ? (
            <Check
              className="h-3 w-3 text-emerald-500 dark:text-emerald-400"
              aria-label="已认识"
            />
          ) : (
            <span className="text-[9px] text-muted-foreground">未收集</span>
          )}
        </span>
      )}
    </li>
  );
}

export function CollectionPanel({
  bank,
  collected,
  forceCollapsed = false,
}: CollectionPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState<CollectionTab>('recent');
  const [filter, setFilter] = useState<CollectionFilter>('all');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);

  const isExpanded = expanded && !forceCollapsed;

  const {
    ownedCount,
    ownedNames,
    percent,
    recent,
    suggestions,
    nextMilestone,
    filtered,
    pageCount,
    pageItems,
    safePage,
  } = useMemo(() => {
    const collectedSet = new Set(collected);
    const owned = bank.filter((song) => collectedSet.has(song.name)).length;
    const ratio = bank.length > 0 ? owned / bank.length : 0;

    // 收集顺序是加入顺序，从后往前取最近认识、且当前曲库里还在的歌
    const byName = new Map(bank.map((song) => [song.name, song]));
    const recentSongs: GuessSong[] = [];
    for (
      let i = collected.length - 1;
      i >= 0 && recentSongs.length < RECENT_LIMIT;
      i -= 1
    ) {
      const song = byName.get(collected[i]);
      if (song) recentSongs.push(song);
    }

    // 待收集推荐：从未收集的歌里随机取几首，每次依赖变化才重算
    const unownedPool = bank.filter((song) => !collectedSet.has(song.name));
    const suggested = shuffle(unownedPool).slice(0, RECENT_LIMIT);

    const milestone = COLLECT_MILESTONES.find((value) => value > owned);

    // 全部曲目：按状态 + 关键字筛选
    const lowerKeyword = keyword.trim().toLowerCase();
    const list = bank.filter((song) => {
      const isOwned = collectedSet.has(song.name);
      if (filter === 'owned' && !isOwned) return false;
      if (filter === 'unowned' && isOwned) return false;
      if (lowerKeyword && !song.name.toLowerCase().includes(lowerKeyword)) {
        return false;
      }
      return true;
    });

    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    const currentPage = Math.min(page, pages);
    const items = list.slice(
      (currentPage - 1) * PAGE_SIZE,
      currentPage * PAGE_SIZE
    );

    return {
      ownedCount: owned,
      ownedNames: collectedSet,
      percent: ratio,
      recent: recentSongs,
      suggestions: suggested,
      nextMilestone: milestone,
      filtered: list,
      pageCount: pages,
      pageItems: items,
      safePage: currentPage,
    };
  }, [bank, collected, filter, keyword, page]);

  const percentLabel = Math.round(percent * 100);

  /** 切换主标签 / 筛选 / 搜索都回到第一页，避免停在越界页码 */
  const handleTabChange = (next: CollectionTab) => {
    setTab(next);
    setPage(1);
  };

  const handleFilterChange = (next: CollectionFilter) => {
    setFilter(next);
    setPage(1);
  };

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
          '-m-1 flex w-full items-center gap-2.5 rounded-lg p-1 text-left transition-colors duration-200 hover:bg-primary/5',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background'
        )}
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary-strong">
          <BookOpen className="h-4 w-4" aria-hidden="true" />
        </span>

        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-foreground">
            曲库图鉴
          </span>
          <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">
            {nextMilestone
              ? `已收集 ${percentLabel}% · 下一目标 ${nextMilestone} 首，还差 ${nextMilestone - ownedCount} 首`
              : `已收集 ${percentLabel}% · 里程碑全部达成`}
          </span>
        </span>

        {/* 大号收集数：视觉重心放在「已认识多少」上 */}
        <span className="shrink-0 text-right">
          <span className="block text-xl font-bold leading-none text-primary tabular-nums">
            {ownedCount}
          </span>
          <span className="mt-0.5 block text-[10px] leading-none text-muted-foreground tabular-nums">
            / {bank.length}
          </span>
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
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
        aria-hidden="true"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-primary via-[#4db8ff] to-[#0099cc] transition-[width] duration-300"
          style={{ width: `${Math.min(100, percentLabel)}%` }}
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
            <div className="mt-3 space-y-3">
              {/* 分段标签：最近认识 / 全部曲目 */}
              <div className="flex gap-1 rounded-lg bg-muted/50 p-1">
                {(
                  [
                    { id: 'recent', label: '最近认识' },
                    { id: 'all', label: `全部曲目 ${bank.length}` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleTabChange(item.id)}
                    aria-pressed={tab === item.id}
                    className={cn(
                      'flex-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors duration-200',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60',
                      tab === item.id
                        ? 'bg-card text-primary shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {tab === 'recent' ? (
                <>
                  <section>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-[10px] text-muted-foreground">
                        最近认识
                      </span>
                      <span className="text-[10px] text-muted-foreground tabular-nums">
                        {recent.length > 0 ? `共 ${ownedCount} 首` : ''}
                      </span>
                    </div>
                    {recent.length > 0 ? (
                      <ul className="grid grid-cols-2 gap-1.5">
                        {recent.map((song) => (
                          <SongChip key={song.name} song={song} owned />
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[10px] text-muted-foreground">
                        还没有收集到歌曲，答对一题就会记进图鉴。
                      </p>
                    )}
                  </section>

                  {suggestions.length > 0 && (
                    <section>
                      <div className="mb-1.5 flex items-center gap-1 text-[10px] text-muted-foreground">
                        <Sparkles className="h-3 w-3 text-primary/70" aria-hidden="true" />
                        待收集推荐
                      </div>
                      <ul className="grid grid-cols-2 gap-1.5">
                        {suggestions.map((song) => (
                          <SongChip key={song.name} song={song} owned={false} />
                        ))}
                      </ul>
                    </section>
                  )}

                  <p className="text-[10px] text-muted-foreground">
                    当前曲库还有 {Math.max(0, bank.length - ownedCount)} 首没听过
                  </p>
                </>
              ) : (
                <>
                  {/* 搜索 + 状态筛选 */}
                  <div className="space-y-2">
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={keyword}
                        onChange={(event) => {
                          setKeyword(event.target.value);
                          setPage(1);
                        }}
                        placeholder="搜索歌名"
                        aria-label="搜索歌名"
                        className="w-full rounded-lg border border-border/60 bg-card/60 py-1 pl-7 pr-2 text-[11px] text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                      />
                    </div>

                    <div className="flex gap-1">
                      {(
                        Object.keys(FILTER_LABELS) as CollectionFilter[]
                      ).map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => handleFilterChange(item)}
                          aria-pressed={filter === item}
                          className={cn(
                            'rounded-md border px-2 py-0.5 text-[10px] transition-colors duration-200',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60',
                            filter === item
                              ? 'border-primary/40 bg-primary/10 text-primary-strong'
                              : 'border-border/60 bg-card/50 text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {FILTER_LABELS[item]}
                        </button>
                      ))}
                      <span className="ml-auto self-center text-[10px] text-muted-foreground tabular-nums">
                        {filtered.length} 首
                      </span>
                    </div>
                  </div>

                  {pageItems.length > 0 ? (
                    <ul className="grid grid-cols-2 gap-1.5">
                      {pageItems.map((song) => (
                        <SongChip
                          key={song.name}
                          song={song}
                          owned={ownedNames.has(song.name)}
                          showState
                        />
                      ))}
                    </ul>
                  ) : (
                    <p className="py-3 text-center text-[10px] text-muted-foreground">
                      没有符合条件的歌曲
                    </p>
                  )}

                  {/* 分页：曲库可能近千首，不做一次性渲染 */}
                  {pageCount > 1 && (
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setPage((previous) => Math.max(1, previous - 1))}
                        disabled={safePage <= 1}
                        aria-label="上一页"
                        className="inline-flex h-6 items-center gap-0.5 rounded-md border border-border/60 bg-card/50 px-1.5 text-[10px] text-muted-foreground transition hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronLeft className="h-3 w-3" aria-hidden="true" />
                        上一页
                      </button>

                      <span className="text-[10px] text-muted-foreground tabular-nums">
                        {safePage} / {pageCount}
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          setPage((previous) => Math.min(pageCount, previous + 1))
                        }
                        disabled={safePage >= pageCount}
                        aria-label="下一页"
                        className="inline-flex h-6 items-center gap-0.5 rounded-md border border-border/60 bg-card/50 px-1.5 text-[10px] text-muted-foreground transition hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        下一页
                        <ChevronRight className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
