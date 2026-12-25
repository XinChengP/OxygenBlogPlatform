/**
 * 小工具页面
 * 提供多种实用小工具，按归属分组筛选
 */
'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  FileText,
  Languages,
  Gamepad2,
  Music2,
  QrCode,
  Cog,
  Piano,
  MessagesSquare,
  Images,
  HardDriveDownload,
  ListChecks,
  Film,
  Gauge,
  NotebookPen,
  ArrowUpRight,
  ArrowRight,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { MOTION_DISTANCE, MOTION_DURATION, MOTION_EASE, MOTION_STAGGER } from '@/utils/motion';
import {
  getActiveTools,
  getToolsByGroup,
  TOOL_GROUPS,
  ToolGroup,
  ToolItem
} from '@/setting/toolsSetting';
import { useBackgroundStyle } from '@/hooks/useBackgroundStyle';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import { trackPageView } from '@/components/Analytics';

/**
 * 工具图标映射
 *
 * 全站按钮、导航与卡片都用 Lucide 线性图标，工具卡原先的 emoji 与整体风格不统一。
 * 这里按 toolsSetting 里的 icon 键名统一映射，新增工具只需补一个键；
 * 忘记配时回退到扳手，避免卡片出现空白图标块。
 */
const TOOL_ICON_MAP: Record<string, LucideIcon> = {
  markdown: FileText,
  pinyin: Languages,
  gamepad: Gamepad2,
  music: Music2,
  qrcode: QrCode,
  cog: Cog,
  piano: Piano,
  message: MessagesSquare,
  images: Images,
  'hard-drive': HardDriveDownload,
  'list-checks': ListChecks,
  film: Film,
  gauge: Gauge,
  // 手写笔记 / PDF 批注类工具使用「笔记本 + 笔」线性图标，贴合书写语义
  'notebook-pen': NotebookPen,
};

const DEFAULT_TOOL_ICON = Wrench;

interface ToolCardProps {
  tool: ToolItem;
  index: number;
}

// GitHub 仓库图标（内联 SVG，避免引入图标库）
function GitHubIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

function ToolCard({ tool, index }: ToolCardProps) {
  /* framer-motion 的动画是 JS 驱动的内联样式，globals.css 里的
     prefers-reduced-motion 规则管不到，必须在 JS 层单独门控 */
  const shouldReduceMotion = useReducedMotion();
  /* 统一线性图标：emoji 在不同系统渲染差异大，也压不住全站的天依蓝线条风格 */
  const Icon = TOOL_ICON_MAP[tool.icon] ?? DEFAULT_TOOL_ICON;

  /* 工具卡采用近实底 bg-card/95 与归档卡片一致：
     卡片数量已超过 10 张，全页玻璃模糊的合成开销不划算，
     把毛玻璃留给导航栏与浮层 */
  const cardClass = "rounded-xl p-6 border border-border bg-card/95"
    + " hover:shadow-card-hover hover:border-primary/30"
    + " transition-[box-shadow,border-color] duration-300 flex flex-col";

  /* 底部按钮行按工具类型分流：
     - 站内工具 + repoUrl：左侧「立即使用」主按钮 + 右侧「前往仓库」次按钮并排
     - 站内工具无 repoUrl：仅「立即使用」
     - 外部工具（external: true）：仅「前往仓库 / 前往使用」（新标签页打开）
     外链统一加 rel="noopener noreferrer" 防止标签页劫持；
     外部链接不加 data-skip-external-guard，保持全站外链守卫统一拦截提醒 */
  const isSiteLink = tool.external && tool.externalKind === 'site';

  /* 右上角 GitHub 图标：只给确实有 GitHub 仓库的工具显示（站内工具的 repoUrl，
     或外部工具指向 github.com 的 path）；纯外部网站不显示 */
  const isGitHubUrl = (url?: string) => !!url && /github\.com\//i.test(url);
  const repoHref = [tool.repoUrl, tool.external ? tool.path : undefined].find(isGitHubUrl);

  // 主操作：实心淡蓝底，视觉权重最高
  const primaryClass = "flex-1 px-4 py-2 rounded-md border border-primary/40 bg-primary/10 text-primary"
    + " hover:bg-primary/20 hover:border-primary/70 active:bg-primary/25 active:scale-[0.98]"
    + " transition-[background-color,border-color,transform] duration-200"
    + " flex items-center justify-center gap-2";

  // 次操作：幽灵样式，让「立即使用」明确成为主路径
  const secondaryClass = "flex-1 px-4 py-2 rounded-md border border-border text-muted-foreground"
    + " hover:text-primary hover:border-primary/40 hover:bg-primary/5 active:scale-[0.98]"
    + " transition-[background-color,border-color,color,transform] duration-200"
    + " flex items-center justify-center gap-2";

  const renderActionButtons = () => {
    if (tool.external) {
      return (
        <a
          href={tool.path}
          target="_blank"
          rel="noopener noreferrer"
          className={primaryClass}
        >
          <span>{isSiteLink ? '前往使用' : '前往仓库'}</span>
          <ArrowUpRight className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
        </a>
      );
    }

    return (
      <>
        {/* 主按钮：站内路由跳转 */}
        <Link href={tool.path!} className={primaryClass}>
          <span>立即使用</span>
          <ArrowRight className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
        </Link>
        {/* 次按钮：配置了源码仓库地址才显示「前往仓库」 */}
        {tool.repoUrl && (
          <a
            href={tool.repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="查看源码仓库"
            /* 可访问名称必须包含按钮上的可见文字「前往仓库」，
               否则读屏用户听到的与视觉用户看到的不一致 */
            aria-label={`前往仓库：查看 ${tool.name} 的源码仓库`}
            className={secondaryClass}
          >
            <span>前往仓库</span>
            <ArrowUpRight className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
          </a>
        )}
      </>
    );
  };

  return (
    /* 圆角统一标准卡片档 rounded-xl；CSS 过渡只管阴影/边框色，
       位移由 Framer Motion 驱动（-3 与全站卡片一致），避免双重过渡。
       flex flex-col：纵向弹性容器，配合按钮行的 mt-auto 实现按钮贴底——
       网格内同行卡片默认等高拉伸，简介长短不一时按钮行仍对齐卡片底边 */
    <motion.div
      className={cardClass}
      initial={shouldReduceMotion ? false : { opacity: 0, y: MOTION_DISTANCE }}
      animate={{ opacity: 1, y: 0 }}
      /* 逐项延迟从每张 0.1s 收到 0.06s：
         工具卡十来张，原参数会让末尾卡片等待超过 1 秒，
         看起来像"卡了一下"才出现 */
      transition={{ duration: MOTION_DURATION, ease: MOTION_EASE, delay: index * MOTION_STAGGER }}
      whileHover={shouldReduceMotion ? undefined : { y: -3 }}
    >
      <div className="flex items-center gap-3 mb-4">
        {/* 图标容器沿用全站 primary/10 底色 + 天依蓝线稿，与关于页/学习页图标块一致 */}
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary-strong shadow-sm">
          <Icon className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold text-foreground leading-snug">
            {tool.name}
          </h3>
          {/* 朋友作品把署名提到标题下方并加强对比，让这组卡片一眼看出是谁做的 */}
          {tool.group === 'friends' && tool.author && (
            <p className="text-xs text-primary-strong mt-0.5">
              {tool.author}
            </p>
          )}
        </div>
        {/* 右上角源码仓库图标：有 GitHub 仓库才显示，灰色低调、悬停变天依蓝 */}
        {repoHref && (
          <a
            href={repoHref}
            target="_blank"
            rel="noopener noreferrer"
            title="查看源码仓库"
            aria-label={`查看 ${tool.name} 的源码仓库`}
            className="ml-auto p-2 rounded-md text-muted-foreground
                       hover:text-primary hover:bg-primary/10
                       transition-colors duration-200"
          >
            <GitHubIcon className="w-5 h-5" />
          </a>
        )}
      </div>
      <p className={`text-sm text-muted-foreground ${tool.author ? 'mb-1' : 'mb-4'}`}>
        {tool.description}
      </p>
      {/* 作者署名：仅非「盆友们的」分组配置了 author 的工具展示，避免标题下重复出现 */}
      {tool.author && tool.group !== 'friends' && (
        <p className="text-xs text-muted-foreground mb-4">
          作者：{tool.author}
        </p>
      )}
      {/* 按钮行：flex 容器让按钮并排且等宽（无次按钮时主按钮占满整行）；
          mt-auto 吸收简介剩余空间，强制按钮行贴住卡片底部 */}
      <div className="flex gap-2 mt-auto">
        {renderActionButtons()}
      </div>
    </motion.div>
  );
}

export default function ToolsPage() {
  const { containerStyle } = useBackgroundStyle('tools');
  const [activeGroup, setActiveGroup] = useState<ToolGroup | 'all'>('all');

  // 页面数据只算一次，避免重复过滤
  const activeTools = useMemo(() => getActiveTools(), []);
  const groupCounts = useMemo(() => {
    const counts: Record<ToolGroup, number> = { site: 0, github: 0, friends: 0 };
    activeTools.forEach((tool) => { counts[tool.group] += 1; });
    return counts;
  }, [activeTools]);

  const visibleTools = useMemo(
    () => activeGroup === 'all' ? activeTools : getToolsByGroup(activeGroup),
    [activeGroup, activeTools],
  );

  // 小工具页面浏览统计 - 在组件挂载时上报
  useEffect(() => {
    // 延迟上报，确保 SDK 已加载
    const timer = setTimeout(() => {
      trackPageView('小工具首页', {
        toolCount: activeTools.length
      });
    }, 1000);

    return () => clearTimeout(timer);
  }, [activeTools.length]);

  return (
    <main
      className={`min-h-screen transition-colors duration-300 ${containerStyle.className}`}
      style={containerStyle.style}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        {/* 页面标题 */}
        <PageHeader
          title="小工具"
          description="在线即用的小工具与开源项目，全部免费使用"
          size="lg"
          className="mb-10"
        />

        {/* 分组筛选：按「谁做的 / 入口在哪」划分，替代已失效的特色/普通两档 */}
        <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="工具分组筛选">
            <button
              type="button"
              role="tab"
              aria-selected={activeGroup === 'all'}
              onClick={() => setActiveGroup('all')}
              className={`px-4 py-1.5 rounded-full text-sm font-medium border transition-colors duration-200 ${
                activeGroup === 'all'
                  ? 'bg-primary/15 border-primary/50 text-primary-strong'
                  : 'bg-card/80 border-border text-muted-foreground hover:text-primary hover:border-primary/30'
              }`}
            >
              全部 <span className="opacity-70">{activeTools.length}</span>
            </button>
            {TOOL_GROUPS.map((group) => (
              <button
                key={group.id}
                type="button"
                role="tab"
                aria-selected={activeGroup === group.id}
                onClick={() => setActiveGroup(group.id)}
                className={`px-4 py-1.5 rounded-full text-sm font-medium border transition-colors duration-200 ${
                  activeGroup === group.id
                    ? 'bg-primary/15 border-primary/50 text-primary-strong'
                    : 'bg-card/80 border-border text-muted-foreground hover:text-primary hover:border-primary/30'
                }`}
              >
                {group.label} <span className="opacity-70">{groupCounts[group.id]}</span>
              </button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground shrink-0">
            当前显示 {visibleTools.length} / {activeTools.length} 个工具
          </p>
        </div>

        {/* 统一网格：不再区分特色区与普通区的列数与间距 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {visibleTools.map((tool, index) => (
            <ToolCard key={tool.id} tool={tool} index={index} />
          ))}
        </div>
      </div>
    </main>
  );
}
