'use client';

import React, { Fragment, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Fuse from 'fuse.js';
import type { IFuseOptions, FuseResult, RangeTuple } from 'fuse.js';
import { motion, AnimatePresence } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import {
  Search, X, FileText, Loader2, CornerDownLeft, Command,
  Moon, Shuffle, Sparkles, Disc3, Music2, Headphones, History,
  Image as ImageIcon, MessageCircle, MessageSquare, Wrench,
  ScrollText, Link2, Home, Clock, Share2, RefreshCw, ExternalLink,
} from 'lucide-react';
import { useBodyScrollLock } from '@/hooks/useBodyScrollLock';
import { Z_INDEX } from '@/utils/zIndex';
import { loadSearchIndex } from '@/utils/searchIndex';
import type { SearchIndexEntry } from '@/utils/searchIndex';
import { OPEN_SEARCH_EVENT, consumeSearchOpenRequest } from '@/utils/searchEvents';
import { copyToClipboard } from '@/utils/clipboard';
import { fireworksEngine } from '@/utils/fireworksEngine';

/** 搜索结果最大返回条数 */
const MAX_RESULTS = 8;

/** 空搜索态展示的「最新文章」条数 */
const RECENT_COUNT = 5;

/** 从路径名中提取文章 slug（排除 /blogs 列表页），自动解码中文 */
function getSlugFromPathname(pathname: string | null): string | null {
  if (!pathname) return null;
  const match = pathname.match(/\/blogs\/([^/?#]+)/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

/** 随机美图浮层的数据结构 */
interface RandomGalleryImage {
  src: string;
  title: string;
  category: string;
}

/** 正文命中片段的截取半径（命中位置前后各取多少字符） */
const SNIPPET_RADIUS = 60;

/**
 * fuse.js 实例配置
 * keys 权重：标题最重要，其次是标签、摘要，正文权重最低
 * ignoreLocation 让命中判断只看相关性、不受关键词出现在文本中的位置影响
 */
const fuseOptions: IFuseOptions<SearchIndexEntry> = {
  keys: [
    { name: 'title', weight: 0.4 },
    { name: 'tags', weight: 0.3 },
    { name: 'excerpt', weight: 0.2 },
    { name: 'plainContent', weight: 0.1 },
  ],
  threshold: 0.4,
  ignoreLocation: true,
  includeMatches: true,
  // 中文没有空格分词，最小匹配一个字符即可
  minMatchCharLength: 1,
};

/**
 * 合并重叠/相邻的命中区间
 * fuse.js 返回的 indices 可能互相重叠，直接切片渲染会出现重复文字
 * 注：fuse.js 的 RangeTuple 是 [start, end] 闭区间元组
 */
function mergeIndices(indices: readonly RangeTuple[]): RangeTuple[] {
  const sorted = [...indices].sort((a, b) => a[0] - b[0]);
  const merged: RangeTuple[] = [];

  for (const [start, end] of sorted) {
    const last = merged[merged.length - 1];
    // 与上一区间重叠或相邻（end + 1 >= start）时合并
    if (last && end + 1 >= last[0] && start <= last[1] + 1) {
      last[0] = Math.min(last[0], start);
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }

  return merged;
}

/** 高亮标记的统一样式：天依蓝底色 + 半透明强调 */
const MARK_CLASS = 'bg-primary/15 text-primary-strong font-semibold rounded-sm px-0.5';

/**
 * 按命中区间渲染带高亮的文本
 * 无命中数据时原样返回文本本身
 */
function renderHighlighted(
  text: string,
  indices?: readonly RangeTuple[],
): React.ReactNode {
  if (!text) return null;
  if (!indices || indices.length === 0) return text;

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  const merged = mergeIndices(indices);

  merged.forEach(([start, end], i) => {
    // 区间可能越界（值不一致时 fuse 偶发），做边界保护
    const safeStart = Math.max(0, Math.min(start, text.length));
    const safeEnd = Math.max(safeStart, Math.min(end, text.length - 1));
    if (safeStart > cursor) {
      parts.push(<span key={`p${i}`}>{text.slice(cursor, safeStart)}</span>);
    }
    parts.push(
      <mark key={`m${i}`} className={MARK_CLASS}>
        {text.slice(safeStart, safeEnd + 1)}
      </mark>,
    );
    cursor = safeEnd + 1;
  });

  if (cursor < text.length) {
    parts.push(<span key="tail">{text.slice(cursor)}</span>);
  }

  return parts;
}

/**
 * 从正文命中区间中截取摘要片段
 * 取第一个命中位置前后各 SNIPPET_RADIUS 字符，并在片段内保留高亮区间
 */
function buildContentSnippet(
  content: string,
  indices: readonly RangeTuple[],
): { text: string; indices: RangeTuple[] } | null {
  if (!indices || indices.length === 0 || !content) return null;

  // fuse 返回的 indices 不保证按位置升序，先排序再取最早命中
  const sortedIndices = [...indices].sort((a, b) => a[0] - b[0]);
  const firstHit = sortedIndices[0][0];
  const start = Math.max(0, firstHit - SNIPPET_RADIUS);
  const end = Math.min(content.length, firstHit + SNIPPET_RADIUS);
  const prefix = start > 0 ? '…' : '';
  const text = `${prefix}${content.slice(start, end)}${end < content.length ? '…' : ''}`;

  // 平移命中区间到片段内部，供高亮渲染
  // 前缀省略号也占 1 个字符，偏移量为 start - prefix.length（不是 start + 1，
  // 方向反了会让高亮整体左移 2 个字符）
  const offset = start - prefix.length;
  const shifted = sortedIndices
    .map(([s, e]) => [s - offset, e - offset] as RangeTuple)
    .filter(([s, e]) => e >= 0 && s < text.length);

  return { text, indices: shifted };
}

/** 日期展示格式：YYYY.MM.DD */
function formatDate(date: string): string {
  if (!date) return '';
  return date.replaceAll('-', '.');
}

/**
 * 列表项统一样式（Raycast 风格的圆角胶囊行）：
 * 选项之间留出细微呼吸感，选中态由调用处追加天依蓝渐变底色
 */
const RESULT_BASE_CLASS =
  'group flex items-start gap-3 rounded-xl px-3 py-2.5 cursor-pointer transition-all duration-200';

/** 选中态行背景：自左向右渐淡的天依蓝 */
const ROW_ACTIVE_CLASS = 'bg-gradient-to-r from-primary/15 via-primary/10 to-primary/5';
/** 未选中态行悬停背景 */
const ROW_HOVER_CLASS = 'hover:bg-primary/5';

/** 左侧图标外框统一尺寸：让指令行与文章行的文字起始位置严格对齐 */
const ROW_ICON_BOX_CLASS =
  'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border transition-colors duration-200';

/** 底部快捷键栏键帽统一样式：浅底细边带 1px 底部微阴影，模拟真实键帽触感 */
const KBD_CLASS =
  'inline-flex min-w-[22px] items-center justify-center rounded-md border border-border/80 bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-foreground/70 shadow-[0_1px_0_0_rgba(0,0,0,0.08)]';

/**
 * 快捷指令定义：让现有 Ctrl+K 弹窗同时承担「搜文章」与「执行全站指令」职责
 * keywords 支持中文别名、拼音/英文词，过滤时大小写不敏感
 */
interface CommandDef {
  id: string;
  title: string;
  keywords: string[];
  description: string;
  icon: LucideIcon;
  run: () => void | Promise<void>;
}

/** 弹窗统一选项项：指令与文章共用同一套键盘序号，上下键在两者之间无缝移动 */
type DialogEntry =
  | { kind: 'command'; command: CommandDef; groupLabel?: string }
  | { kind: 'post'; item: SearchIndexEntry; result?: FuseResult<SearchIndexEntry>; groupLabel?: string };

/** 空输入时默认展示的精选快捷指令 id */
const FEATURED_COMMAND_IDS = [
  'random-post',
  'toggle-theme',
  'fireworks',
  'daily-song',
  'guess-song',
  'goto-music',
];

export default function SearchDialog() {
  const router = useRouter();
  const pathname = usePathname();
  const isAdminRoute = pathname?.startsWith('/admin') ?? false;
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState<SearchIndexEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // 选中项索引：-1 表示未选中（回车不做任何操作）
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const previousPathnameRef = useRef(pathname);

  // 随机画廊美图浮层状态与候选池缓存（避免「换一张」重复请求图床清单）
  const [randomImageOpen, setRandomImageOpen] = useState(false);
  const [randomImage, setRandomImage] = useState<RandomGalleryImage | null>(null);
  const [randomImageLoading, setRandomImageLoading] = useState(false);
  const galleryPoolRef = useRef<RandomGalleryImage[]>([]);
  // 指令执行后的轻提示文案
  const [toastText, setToastText] = useState<string | null>(null);

  // 轻提示自动消失
  useEffect(() => {
    if (!toastText) return;
    const timer = window.setTimeout(() => setToastText(null), 2400);
    return () => window.clearTimeout(timer);
  }, [toastText]);

  /** 拉取画廊候选池并随机抽一张非表情包美图 */
  const pickRandomGalleryImage = useCallback(async () => {
    setRandomImageLoading(true);
    try {
      if (galleryPoolRef.current.length === 0) {
        const { fetchRemoteImagesWithFallback } = await import('@/utils/galleryShared');
        const images = await fetchRemoteImagesWithFallback();
        galleryPoolRef.current = images
          .filter((img) => img.src && img.category !== '表情包')
          .map((img) => ({
            src: img.src,
            title: img.alt || '画廊作品',
            category: img.subCategory || img.category || '精选',
          }));
      }
      const pool = galleryPoolRef.current;
      if (pool.length > 0) {
        let next = pool[Math.floor(Math.random() * pool.length)];
        // 池子大于 1 张时避免「换一张」连续抽到同一张
        if (pool.length > 1 && randomImage && next.src === randomImage.src) {
          next = pool[(pool.indexOf(next) + 1) % pool.length];
        }
        setRandomImage(next);
      } else {
        setToastText('画廊暂时没有可抽取的图片');
      }
    } catch {
      setToastText('画廊图片加载失败，请稍后再试');
    } finally {
      setRandomImageLoading(false);
    }
  }, [randomImage]);

  const openRandomImage = useCallback(() => {
    setIsOpen(false);
    setRandomImageOpen(true);
    void pickRandomGalleryImage();
  }, [pickRandomGalleryImage]);

  useBodyScrollLock(isOpen);

  /** fuse 实例：索引加载完成后重建 */
  const fuse = useMemo(
    () => (index ? new Fuse(index, fuseOptions) : null),
    [index],
  );

  /**
   * 搜索结果
   * 空关键词时展示最新的 RECENT_COUNT 篇文章作为默认入口
   */
  const results = useMemo<FuseResult<SearchIndexEntry>[]>(() => {
    if (!fuse || !query.trim()) return [];
    return fuse.search(query.trim()).slice(0, MAX_RESULTS);
  }, [fuse, query]);

  /** 关闭弹窗（提前声明，供下方快捷指令回调引用） */
  const closeDialog = useCallback(() => setIsOpen(false), []);

  /** 全部可执行指令库 */
  const commands = useMemo<CommandDef[]>(() => {
    const jump = (url: string) => {
      closeDialog();
      // 与 goToPost 一致保留尾斜杠，符合静态导出 trailingSlash 约定
      router.push(url.endsWith('/') ? url : `${url}/`);
    };

    return [
      {
        id: 'random-post',
        title: '随便看看 · 随机打开一篇文章',
        keywords: ['随机', '盲盒', '随便看看', 'random'],
        description: '从全部文章中抽一篇去看看',
        icon: Shuffle,
        run: async () => {
          closeDialog();
          const list = index ?? (await loadSearchIndex().catch(() => []));
          if (list.length > 0) {
            const pick = list[Math.floor(Math.random() * list.length)];
            router.push(`/blogs/${encodeURIComponent(pick.slug)}/`);
          }
        },
      },
      {
        id: 'toggle-theme',
        title: '切换深色 / 浅色主题',
        keywords: ['深色', '浅色', '暗黑', '夜间', '主题', 'dark', 'light', 'theme'],
        description: '在亮色与暗色模式之间切换',
        icon: Moon,
        run: () => {
          const isDark = document.documentElement.classList.toggle('dark');
          try {
            localStorage.setItem('theme', isDark ? 'dark' : 'light');
          } catch {
            // 存储不可用时仅保留本次页面内的主题切换
          }
          closeDialog();
        },
      },
      {
        id: 'fireworks',
        title: '放一场烟花',
        keywords: ['烟花', '礼花', '庆祝', '彩蛋', 'firework'],
        description: '和天依一起放烟花awa',
        icon: Sparkles,
        run: () => {
          closeDialog();
          // 等弹窗淡出动画结束后再放烟花，画面更干净
          window.setTimeout(() => fireworksEngine.start('心想事成，天天开心～', 5000), 200);
        },
      },
      {
        id: 'daily-song',
        title: '去抽今日歌签',
        keywords: ['歌签', '抽签', '今日歌签', '每日一签', '运势', 'fortune'],
        description: '抽一首今日宜听的小曲er~',
        icon: Disc3,
        run: () => jump('/tools/daily-song'),
      },
      {
        id: 'guess-song',
        title: '玩天依猜歌',
        keywords: ['猜歌', '天依猜歌', '听歌猜曲', 'guess'],
        description: '猜猜我是谁（',
        icon: Music2,
        run: () => jump('/tools/guess-song'),
      },
      {
        id: 'goto-music',
        title: '打开音乐馆',
        keywords: ['音乐', '听歌', '歌单', '音乐馆', 'music'],
        description: '去黑胶播放器听天依的歌',
        icon: Headphones,
        run: () => jump('/music'),
      },
      {
        id: 'goto-archive',
        title: '去时光河流（归档）',
        keywords: ['归档', '时光河流', '时间线', 'archive'],
        description: '按时间波浪回顾全部文章',
        icon: History,
        run: () => jump('/archive'),
      },
      {
        id: 'goto-gallery',
        title: '去画廊看美图',
        keywords: ['画廊', '图片', '美图', '相册', 'gallery'],
        description: '浏览天依精选图库',
        icon: ImageIcon,
        run: () => jump('/gallery'),
      },
      {
        id: 'goto-moments',
        title: '看个人动态',
        keywords: ['动态', '日常', 'moments'],
        description: '看看最近的生活点滴',
        icon: MessageCircle,
        run: () => jump('/moments'),
      },
      {
        id: 'goto-guestbook',
        title: '去留言板留言',
        keywords: ['留言', '留言板', '评论', 'guestbook'],
        description: '留下一句话或天依表情',
        icon: MessageSquare,
        run: () => jump('/guestbook'),
      },
      {
        id: 'goto-tools',
        title: '去小工具页',
        keywords: ['工具', '小工具', 'tools'],
        description: '拼音、Markdown、阵容模拟等工具',
        icon: Wrench,
        run: () => jump('/tools'),
      },
      {
        id: 'goto-changelogs',
        title: '看开发日志',
        keywords: ['日志', '更新日志', '开发日志', '更新记录', 'changelog'],
        description: '看看博客最近的代码改动',
        icon: ScrollText,
        run: () => jump('/changelogs'),
      },
      {
        id: 'copy-link',
        title: '复制当前页面链接',
        keywords: ['复制链接', '分享链接', 'copy', 'url'],
        description: '一键复制到剪贴板',
        icon: Link2,
        run: async () => {
          await copyToClipboard(window.location.href).catch(() => false);
          closeDialog();
        },
      },
      {
        id: 'random-image',
        title: '随机看一张天依美图',
        keywords: ['看图', '美图', '随机图片', '随机美图', '插画', '画廊随机', '盲盒图'],
        description: '从图床画廊里抽一张美图直接欣赏',
        icon: ImageIcon,
        run: () => openRandomImage(),
      },
      {
        id: 'copy-share',
        title: '复制当前文章分享文案',
        keywords: ['分享文案', '复制标题', '标题链接', '推荐文章', 'share'],
        description: '生成「标题 + 链接」并复制到剪贴板',
        icon: Share2,
        run: async () => {
          const slug = getSlugFromPathname(pathname);
          const currentPost = slug && index ? index.find((i) => i.slug === slug) : undefined;
          const title = currentPost?.title || document.querySelector('h1')?.textContent?.trim() || document.title;
          const text = slug
            ? `推荐一篇不错的文章：《${title}》\n${window.location.href}`
            : `${document.title}\n${window.location.href}`;
          await copyToClipboard(text).catch(() => false);
          closeDialog();
          setToastText('已复制分享文案，去粘贴给朋友吧～');
        },
      },
      {
        id: 'back-home',
        title: '回到首页',
        keywords: ['首页', '主页', 'home'],
        description: '返回博客首屏',
        icon: Home,
        run: () => jump('/'),
      },
    ];
  }, [closeDialog, index, openRandomImage, pathname, router]);

  /** 根据当前输入匹配的指令：无输入时给精选指令，有输入时按标题/关键词匹配（最多 4 条） */
  const matchedCommands = useMemo<CommandDef[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return FEATURED_COMMAND_IDS.map((id) => commands.find((c) => c.id === id)).filter(
        (c): c is CommandDef => Boolean(c),
      );
    }
    return commands
      .filter((cmd) => {
        if (cmd.title.toLowerCase().includes(q)) return true;
        return cmd.keywords.some((kw) => kw.toLowerCase().includes(q));
      })
      .slice(0, 4);
  }, [commands, query]);

  /**
   * 合并后的统一展示列表：指令在前、文章在后，每条带上首次出现的分组标题
   * 不依赖索引是否加载完成，索引加载中也能直接使用上方快捷指令
   */
  const entries = useMemo<DialogEntry[]>(() => {
    const q = query.trim();
    const list: DialogEntry[] = [];

    // 空输入默认态：最新文章放在最上面，快捷指令放在下方
    if (!q && index) {
      index.slice(0, RECENT_COUNT).forEach((item, idx) => {
        list.push({ kind: 'post', item, groupLabel: idx === 0 ? '最新文章' : undefined });
      });
      matchedCommands.forEach((command, idx) => {
        list.push({ kind: 'command', command, groupLabel: idx === 0 ? '快捷指令' : undefined });
      });
      return list;
    }

    // 有搜索词（或索引尚未加载完成时）：匹配指令在前，文章结果在后
    matchedCommands.forEach((command, idx) => {
      list.push({ kind: 'command', command, groupLabel: idx === 0 ? '快捷指令' : undefined });
    });
    if (index && q) {
      results.forEach((r, idx) => {
        list.push({
          kind: 'post',
          item: r.item,
          result: r,
          groupLabel: idx === 0 ? '相关文章' : undefined,
        });
      });
    }
    return list;
  }, [index, matchedCommands, query, results]);

  /** 打开弹窗：重置状态并按需加载索引 */
  const openDialog = useCallback(() => {
    setIsOpen(true);
    setQuery('');
    setActiveIndex(-1);
    setLoadError(null);
    if (!index) {
      loadSearchIndex()
        .then(setIndex)
        .catch((err: Error) => setLoadError(err.message || '索引加载失败'));
    }
  }, [index]);

  // 懒加载期间记录的打开意图：挂载后立即打开
  useEffect(() => {
    if (consumeSearchOpenRequest()) openDialog();
  }, [openDialog]);

  /** 索引加载失败后重试 */
  const retryLoadIndex = useCallback(() => {
    setLoadError(null);
    loadSearchIndex()
      .then(setIndex)
      .catch((err: Error) => setLoadError(err.message || '索引加载失败'));
  }, []);

  // 全局快捷键与自定义事件监听
  useEffect(() => {
    const handleKeydown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable = !!target?.closest(
        'input, textarea, select, [contenteditable="true"], [contenteditable=""]',
      );

      // Ctrl+K（Windows）/ Cmd+K（Mac）唤起；输入框/后台页面不拦截
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (isEditable || isAdminRoute) return;
        e.preventDefault();
        openDialog();
        return;
      }

      if (!isOpen) return;

      // Esc 关闭（焦点不在输入框时也能关闭）
      if (e.key === 'Escape') {
        closeDialog();
        return;
      }

      // Tab 焦点陷阱：把焦点限制在弹窗内
      if (e.key === 'Tab') {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusable = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.offsetParent !== null);
        if (focusable.length === 0) {
          e.preventDefault();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;

        if (e.shiftKey && (active === first || !dialog.contains(active))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    const handleOpenEvent = () => {
      consumeSearchOpenRequest();
      openDialog();
    };

    window.addEventListener('keydown', handleKeydown);
    window.addEventListener(OPEN_SEARCH_EVENT, handleOpenEvent);
    return () => {
      window.removeEventListener('keydown', handleKeydown);
      window.removeEventListener(OPEN_SEARCH_EVENT, handleOpenEvent);
    };
  }, [openDialog, closeDialog, isAdminRoute, isOpen]);

  // 路由变化时强制关闭，避免弹窗停留在新页面上（首次挂载不触发）
  useEffect(() => {
    if (previousPathnameRef.current === pathname) return;
    previousPathnameRef.current = pathname;
    setIsOpen(false);
  }, [pathname]);

  // 打开时记录焦点并聚焦输入框，关闭后把焦点还给触发元素
  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const timer = setTimeout(() => inputRef.current?.focus(), 50);
    return () => {
      clearTimeout(timer);
      previousFocusRef.current?.focus?.();
    };
  }, [isOpen]);

  // 查询变化时重置选中项
  useEffect(() => setActiveIndex(-1), [query, setActiveIndex]);

  /**
   * 跳转到文章页
   * slug 含中文时需编码，与 RSS 生成链接的口径一致
   */
  const goToPost = useCallback(
    (slug: string) => {
      closeDialog();
      // trailingSlash: true，静态导出产物为 /blogs/<slug>/index.html
      router.push(`/blogs/${encodeURIComponent(slug)}/`);
    },
    [closeDialog, router],
  );

  /** 执行统一列表项：指令执行其 run 回调，文章跳转详情页 */
  const executeEntry = useCallback(
    (entry: DialogEntry) => {
      if (entry.kind === 'command') {
        void entry.command.run();
      } else {
        goToPost(entry.item.slug);
      }
    },
    [goToPost],
  );

  /** 键盘导航：上下选择、回车执行（指令或文章共用同一序号） */
  const handleInputKeydown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (entries.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((activeIndex + 1) % entries.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((activeIndex - 1 + entries.length) % entries.length);
      } else if (e.key === 'Enter') {
        // 未用方向键选择时默认执行第一条（无输入时是第一条快捷指令，有输入时优先匹配项）
        e.preventDefault();
        const target = entries[activeIndex >= 0 ? activeIndex : 0];
        if (target) executeEntry(target);
      }
    },
    [entries, activeIndex, executeEntry],
  );

  // 选中项滚动到可视区域
  useEffect(() => {
    const listEl = listRef.current;
    if (!listEl || activeIndex < 0) return;
    const activeEl = listEl.querySelector<HTMLElement>(
      `[data-result-index="${activeIndex}"]`,
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  /**
   * 单条结果渲染
   * 标题高亮取 fuse 的 title 命中区间；正文命中时展示上下文片段
   */
  const renderResult = (result: FuseResult<SearchIndexEntry>, displayIndex: number) => {
    const { item, matches } = result;
    const titleMatch = matches?.find((m) => m.key === 'title');
    const contentMatch = matches?.find((m) => m.key === 'plainContent');
    const snippet = contentMatch
      ? buildContentSnippet(item.plainContent, contentMatch.indices)
      : null;
    const isActive = displayIndex === activeIndex;

    return (
      <div
        key={item.slug}
        id={`search-result-${displayIndex}`}
        data-result-index={displayIndex}
        role="option"
        aria-selected={isActive}
        onClick={() => goToPost(item.slug)}
        onMouseEnter={() => setActiveIndex(displayIndex)}
        className={`${RESULT_BASE_CLASS} ${isActive ? ROW_ACTIVE_CLASS : ROW_HOVER_CLASS}`}
      >
        <span
          className={`${ROW_ICON_BOX_CLASS} ${
            isActive
              ? 'border-transparent bg-gradient-to-br from-[#4ab5f0] to-[#66ccff] text-white shadow-sm'
              : 'border-border/50 bg-muted/50 text-muted-foreground/60 group-hover:text-primary/80'
          }`}
        >
          <FileText className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 self-center">
          <div className="flex items-baseline justify-between gap-3">
            <p className="truncate text-sm font-medium text-foreground">
              {renderHighlighted(item.title, titleMatch?.indices)}
            </p>
            <span className="flex-shrink-0 text-[11px] text-muted-foreground/60">
              {formatDate(item.date)}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground/80">
            {item.category}
            {item.tags.length > 0 && ` · ${item.tags.slice(0, 3).join(' / ')}`}
          </p>
          {snippet ? (
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {renderHighlighted(snippet.text, snippet.indices)}
            </p>
          ) : item.excerpt ? (
            <p className="mt-1 line-clamp-1 text-xs leading-relaxed text-muted-foreground/90">
              {item.excerpt}
            </p>
          ) : null}
        </div>
        <CornerDownLeft
          className={`mt-2.5 h-3.5 w-3.5 flex-shrink-0 text-[#359bd8] dark:text-primary transition-opacity duration-200 ${
            isActive ? 'opacity-100' : 'opacity-0'
          }`}
          aria-hidden="true"
        />
      </div>
    );
  };

  /** 最新文章行（无 fuse 命中信息时使用） */
  const renderRecentPost = (item: SearchIndexEntry, displayIndex: number) => {
    const isActive = displayIndex === activeIndex;
    return (
      <div
        key={item.slug}
        id={`search-result-${displayIndex}`}
        data-result-index={displayIndex}
        role="option"
        aria-selected={isActive}
        onClick={() => goToPost(item.slug)}
        onMouseEnter={() => setActiveIndex(displayIndex)}
        className={`${RESULT_BASE_CLASS} ${isActive ? ROW_ACTIVE_CLASS : ROW_HOVER_CLASS}`}
      >
        <span
          className={`${ROW_ICON_BOX_CLASS} ${
            isActive
              ? 'border-transparent bg-gradient-to-br from-[#4ab5f0] to-[#66ccff] text-white shadow-sm'
              : 'border-border/50 bg-muted/50 text-muted-foreground/60 group-hover:text-primary/80'
          }`}
        >
          <FileText className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 self-center">
          <div className="flex items-baseline justify-between gap-3">
            <p className="truncate text-sm font-medium text-foreground">
              {item.title}
            </p>
            <span className="flex-shrink-0 text-[11px] text-muted-foreground/60">
              {formatDate(item.date)}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground/80">{item.category}</p>
        </div>
        <CornerDownLeft
          className={`h-3.5 w-3.5 flex-shrink-0 self-center text-[#359bd8] dark:text-primary transition-opacity duration-200 ${
            isActive ? 'opacity-100' : 'opacity-0'
          }`}
          aria-hidden="true"
        />
      </div>
    );
  };

  /** 单条快捷指令渲染 */
  const renderCommand = (cmd: CommandDef, displayIndex: number) => {
    const Icon = cmd.icon;
    const isActive = displayIndex === activeIndex;
    return (
      <div
        key={`cmd-${cmd.id}`}
        id={`search-result-${displayIndex}`}
        data-result-index={displayIndex}
        role="option"
        aria-selected={isActive}
        onClick={() => executeEntry({ kind: 'command', command: cmd })}
        onMouseEnter={() => setActiveIndex(displayIndex)}
        className={`${RESULT_BASE_CLASS} ${isActive ? ROW_ACTIVE_CLASS : ROW_HOVER_CLASS}`}
      >
        <span
          className={`${ROW_ICON_BOX_CLASS} ${
            isActive
              ? 'border-transparent bg-gradient-to-br from-[#4ab5f0] to-[#66ccff] text-white shadow-sm'
              : 'border-primary/25 bg-primary/10 text-primary group-hover:bg-primary/15'
          }`}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 self-center">
          <p className="text-sm font-medium text-foreground">{cmd.title}</p>
          <p className="mt-0.5 text-xs text-muted-foreground/80">{cmd.description}</p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-2 self-center">
          <span className="rounded-md bg-gradient-to-r from-[#4ab5f0] to-[#66ccff] px-1.5 py-0.5 text-[10px] font-medium text-white shadow-sm">
            指令
          </span>
          <CornerDownLeft
            className={`h-3.5 w-3.5 text-[#359bd8] dark:text-primary transition-opacity duration-200 ${
              isActive ? 'opacity-100' : 'opacity-0'
            }`}
            aria-hidden="true"
          />
        </div>
      </div>
    );
  };

  // 随机美图浮层打开时支持 Esc 关闭
  useEffect(() => {
    if (!randomImageOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setRandomImageOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [randomImageOpen]);

  // 后台页面不提供前台搜索
  if (isAdminRoute) return null;

  return (
    <>
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="search-dialog-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 flex items-start justify-center bg-black/50 backdrop-blur-[2px] px-4 pt-[10vh]"
          style={{ zIndex: Z_INDEX.modalBackdrop }}
          onClick={closeDialog}
          role="dialog"
          aria-modal="true"
          aria-label="站内搜索"
        >
          <motion.div
            ref={dialogRef}
            initial={{ opacity: 0, scale: 0.96, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -12 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="glass-card-strong w-full max-w-2xl overflow-hidden rounded-2xl border ring-1 ring-primary/15"
            data-palette="command-center"
            style={{ zIndex: Z_INDEX.modal }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* 搜索输入区：加大触控高度，移除夹在图标与输入框之间的小标签，右侧放 Esc 键帽与关闭按钮 */}
            <div className="flex items-center gap-3 border-b border-border/40 px-5 py-4">
              <Search className="h-5 w-5 flex-shrink-0 text-primary" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleInputKeydown}
                placeholder="搜索文章，或输入指令（试试：烟花、深色、歌签）…"
                className="w-full bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground/45"
                aria-label="搜索关键词"
                role="combobox"
                aria-expanded={isOpen}
                aria-controls="search-result-list"
                aria-autocomplete="list"
                aria-activedescendant={activeIndex >= 0 ? `search-result-${activeIndex}` : undefined}
              />
              <button
                type="button"
                onClick={closeDialog}
                title="按 Esc 关闭"
                className={`hidden flex-shrink-0 items-center transition-colors hover:border-primary/40 hover:text-primary sm:inline-flex ${KBD_CLASS}`}
              >
                ESC
              </button>
              <button
                type="button"
                onClick={closeDialog}
                aria-label="关闭搜索"
                className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-muted-foreground/60 transition-colors hover:bg-primary/10 hover:text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 结果区域：区分加载中 / 加载失败 / 正常渲染 */}
            <span role="status" aria-live="polite" className="sr-only">
              {index && query.trim() ? `${results.length} 条搜索结果` : ''}
            </span>
            <div
              ref={listRef}
              id="search-result-list"
              role="listbox"
              aria-label="搜索结果"
              className="max-h-[54vh] overflow-y-auto px-2.5 py-2 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
            >
              {/* 统一渲染指令与文章：分组小标题带小图标与右侧延伸细线，视觉更轻盈 */}
              {entries.map((entry, idx) => (
                <Fragment key={entry.kind === 'command' ? `cmd-${entry.command.id}` : `post-${entry.item.slug}`}>
                  {entry.groupLabel && (
                    <div className="flex items-center gap-2 px-3 pt-3 pb-2 first:pt-1 text-[11px] font-semibold tracking-wider text-muted-foreground/75">
                      {entry.groupLabel === '快捷指令' ? (
                        <Command className="h-3 w-3 text-primary" aria-hidden="true" />
                      ) : entry.groupLabel === '最新文章' ? (
                        <Clock className="h-3 w-3 text-primary" aria-hidden="true" />
                      ) : (
                        <Search className="h-3 w-3 text-primary" aria-hidden="true" />
                      )}
                      <span>{entry.groupLabel}</span>
                      <span className="h-px flex-1 bg-border/60" aria-hidden="true" />
                    </div>
                  )}
                  {entry.kind === 'command'
                    ? renderCommand(entry.command, idx)
                    : entry.result
                      ? renderResult(entry.result, idx)
                      : renderRecentPost(entry.item, idx)}
                </Fragment>
              ))}

              {/* 索引未就绪时，不阻塞上方快捷指令，只在底部提示文章搜索加载状态 */}
              {!index && !loadError && (
                <div className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground/70">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  正在加载文章搜索索引…（上方快捷指令可直接使用）
                </div>
              )}
              {loadError && (
                <div className="flex flex-col items-center gap-3 py-6 text-center text-sm text-muted-foreground">
                  <span>{loadError}（快捷指令仍可正常使用）</span>
                  <button
                    type="button"
                    onClick={retryLoadIndex}
                    className="rounded-full bg-primary/10 px-3 py-1.5 text-xs text-primary transition-colors hover:bg-primary/20"
                  >
                    重新加载文章索引
                  </button>
                </div>
              )}
              {index && query.trim() !== '' && results.length === 0 && matchedCommands.length === 0 && (
                <div className="py-10 text-center text-sm text-muted-foreground">
                  没有找到与「{query}」相关的文章或指令
                </div>
              )}
            </div>

            {/* 底部操作提示条：左侧品牌标识，右侧真实键帽组 */}
            <div className="flex items-center justify-between gap-3 border-t border-border/40 bg-muted/20 px-4 py-2.5">
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground/70">
                <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
                <span className="font-medium text-foreground/75">指令中心</span>
                <span className="hidden text-muted-foreground/50 sm:inline">· 输入中文关键词即可执行指令</span>
              </div>
              <div className="flex items-center gap-3.5 text-[11px] text-muted-foreground/75">
                <span className="flex items-center gap-1">
                  <kbd className={KBD_CLASS}>↑</kbd>
                  <kbd className={KBD_CLASS}>↓</kbd>
                  <span className="ml-0.5">选择</span>
                </span>
                <span className="flex items-center gap-1">
                  <kbd className={KBD_CLASS}>
                    <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
                  </kbd>
                  <span className="ml-0.5">执行</span>
                </span>
                <span className="hidden items-center gap-1 sm:flex">
                  <kbd className={KBD_CLASS}>Ctrl K</kbd>
                  <span className="ml-0.5">呼出</span>
                </span>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>

      {/* 随机天依美图浮层（由「随机看一张天依美图」指令唤起） */}
      <AnimatePresence>
        {randomImageOpen && (
          <motion.div
            key="random-gallery-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 flex items-center justify-center bg-black/60 px-4 backdrop-blur-sm"
            style={{ zIndex: Z_INDEX.modalBackdrop }}
            onClick={() => setRandomImageOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="随机画廊美图"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: -10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -10 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="glass-card-strong w-full max-w-3xl overflow-hidden rounded-2xl border ring-1 ring-primary/15"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-border/40 px-5 py-3.5">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <ImageIcon className="h-4 w-4 text-primary" />
                  <span>随机画廊美图</span>
                  {randomImage && (
                    <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-normal text-primary">
                      {randomImage.category}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setRandomImageOpen(false)}
                  aria-label="关闭美图浮层"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground/60 transition-colors hover:bg-primary/10 hover:text-primary"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex min-h-[280px] items-center justify-center bg-black/5 p-3">
                {randomImage && !randomImageLoading ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={randomImage.src}
                    alt={randomImage.title}
                    className="max-h-[65vh] max-w-full rounded-xl object-contain shadow-card"
                  />
                ) : (
                  <div className="flex items-center gap-2 py-16 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    正在从图床挑一张好看的图片…
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/40 px-5 py-3.5">
                <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{randomImage?.title || ''}</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void pickRandomGalleryImage()}
                    disabled={randomImageLoading}
                    className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#4ab5f0] to-[#66ccff] px-3.5 py-1.5 text-xs font-medium text-white shadow-sm transition hover:opacity-90 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${randomImageLoading ? 'animate-spin' : ''}`} />
                    换一张
                  </button>
                  {randomImage && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          void copyToClipboard(randomImage.src).catch(() => false);
                          setToastText('图片链接已复制～');
                        }}
                        className="flex items-center gap-1 rounded-xl border border-primary/25 bg-primary/5 px-3 py-1.5 text-xs text-foreground transition hover:bg-primary/10"
                      >
                        <Link2 className="h-3.5 w-3.5 text-primary" /> 复制链接
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRandomImageOpen(false);
                          router.push('/gallery/');
                        }}
                        className="flex items-center gap-1 rounded-xl border border-border px-3 py-1.5 text-xs text-muted-foreground transition hover:text-primary"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> 去画廊
                      </button>
                    </>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 轻提示浮条（复制成功等操作反馈） */}
      <AnimatePresence>
        {toastText && (
          <motion.div
            key="command-toast"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.18 }}
            className="glass-card-strong fixed top-6 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium text-foreground"
            style={{ zIndex: Z_INDEX.modal + 20 }}
            role="status"
          >
            <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
            {toastText}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
