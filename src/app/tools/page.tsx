/**
 * 小工具页面
 * 提供多种实用小工具
 */
'use client';

import React, { useEffect } from 'react';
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
  ExternalLink,
  Wrench,
  ArrowUpRight,
  ArrowRight,
  type LucideIcon,
} from 'lucide-react';
import { MOTION_DISTANCE, MOTION_DURATION, MOTION_DURATION_SLOW, MOTION_STAGGER } from '@/utils/motion';
import { useTheme } from 'next-themes';
import {
  getActiveTools,
  getFeaturedTools,
  ToolItem
} from '@/setting/toolsSetting';
import { useBackgroundStyle } from '@/hooks/useBackgroundStyle';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import { trackToolView, trackPageView } from '@/components/Analytics';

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
};

const DEFAULT_TOOL_ICON = Wrench;



// 工具卡片组件
// 文字颜色改用语义令牌（text-foreground/text-muted-foreground），
// 不再需要 isDark 手动切换硬编码的灰色系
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

  /* 工具卡迁入全站玻璃令牌：强档 glass-card-strong（近实底 + 细微通透），
     与文章正文面板同档；卡量少（<10），backdrop-blur 合成开销可忽略 */
  const getGlassStyle = (baseStyle: string) => {
    return `${baseStyle} glass-card-strong`;
  };

  /* 右上角仓库图标入口：
     - 站内工具取 repoUrl（源码仓库地址）
     - 外部工具的主按钮本身就是仓库链接，复用 path 即可
     未配置仓库地址的工具（如阵容搭配模拟器）不显示图标 */

  // 仓库地址：站内工具用 repoUrl，外部工具用 path
  const repoHref = tool.repoUrl ?? (tool.external ? tool.path : undefined);

  /* 外部网站类工具（externalKind: 'site'）与 GitHub 仓库类外部工具区分展示：
     网站类按钮文案为「前往使用」、右上角用外链图标，
     避免把网页工具误标成「前往仓库」 */
  const isSiteLink = tool.external && tool.externalKind === 'site';

  /* 底部按钮行按工具类型分流：
     - 站内工具 + repoUrl：左侧「立即使用」主按钮 + 右侧「前往仓库」次按钮并排
     - 站内工具无 repoUrl：仅「立即使用」
     - 外部工具（external: true）：仅「前往仓库」（新标签页打开 GitHub 仓库）
     外链统一加 rel="noopener noreferrer" 防止标签页劫持；
     外部链接不加 data-skip-external-guard，保持全站外链守卫统一拦截提醒 */
  const renderActionButtons = () => {
    // 所有按钮统一使用同一套天依蓝样式，视觉保持一致；
    // 文字直接用主题色 text-primary（亮色模式下也是天依蓝本身），不再压深
    const primaryClass = "flex-1 px-4 py-2 rounded-md border border-primary/40 bg-primary/10 text-primary"
      + " hover:bg-primary/20 hover:border-primary/70 active:bg-primary/25 active:scale-[0.98]"
      + " transition-[background-color,border-color,transform] duration-200"
      + " flex items-center justify-center gap-2";

    // 外部工具：主按钮即工具地址，无需第二个按钮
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
        {/* 次按钮：配置了源码仓库地址才显示「前往仓库」，样式与主按钮一致 */}
        {tool.repoUrl && (
          <a
            href={tool.repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="查看源码仓库"
            /* 可访问名称必须包含按钮上的可见文字「前往仓库」，
               否则读屏用户听到的与视觉用户看到的不一致 */
            aria-label={`前往仓库：查看 ${tool.name} 的源码仓库`}
            className={primaryClass}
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
      key={tool.id}
      className={getGlassStyle("rounded-xl p-6 border hover:shadow-card-hover hover:border-primary/30 transition-[box-shadow,border-color] duration-300 flex flex-col")}
      initial={shouldReduceMotion ? false : { opacity: 0, y: MOTION_DISTANCE }}
      animate={{ opacity: 1, y: 0 }}
      /* 逐项延迟从每张 0.1s 收到 0.06s：
         工具卡最多十来张，原参数会让末尾卡片等待超过 1 秒，
         看起来像"卡了一下"才出现 */
      transition={{ duration: MOTION_DURATION, delay: index * MOTION_STAGGER }}
      whileHover={shouldReduceMotion ? undefined : { y: -3 }}
    >
      <div className="flex items-center gap-3 mb-4">
        {/* 图标容器沿用全站 primary/10 底色 + 天依蓝线稿，与关于页/学习页图标块一致 */}
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary-strong shadow-sm">
          <Icon className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
        </span>
        <h3 className="text-lg font-semibold text-foreground">
          {tool.name}
        </h3>
        {/* 右上角源码仓库图标：配置了仓库地址才显示，灰色低调、悬停变天依蓝 */}
        {repoHref && (
          <a
            href={repoHref}
            target="_blank"
            rel="noopener noreferrer"
            title={isSiteLink ? '打开外部网站' : '查看源码仓库'}
            aria-label={isSiteLink ? `打开 ${tool.name} 外部网站` : `查看 ${tool.name} 的源码仓库`}
            className="ml-auto p-2 rounded-md text-muted-foreground
                       hover:text-primary hover:bg-primary/10
                       transition-colors duration-200"
          >
            {/* 网站类外链用外链图标，GitHub 仓库继续用 GitHub 图标 */}
            {isSiteLink ? (
              <ExternalLink className="w-5 h-5" strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <GitHubIcon className="w-5 h-5" />
            )}
          </a>
        )}
      </div>
      {/* 配置了作者时收紧简介下间距，避免简介与作者行之间出现多余空白 */}
      <p className={`text-sm text-muted-foreground ${tool.author ? 'mb-1' : 'mb-4'}`}>
        {tool.description}
      </p>
      {/* 作者署名：仅配置了 author 的工具展示，未配置的工具不占额外高度 */}
      {tool.author && (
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
  const { resolvedTheme } = useTheme();
  const { containerStyle } = useBackgroundStyle('tools');

  // 小工具页面浏览统计 - 在组件挂载时上报
  useEffect(() => {
    // 延迟上报，确保 SDK 已加载
    const timer = setTimeout(() => {
      trackPageView('小工具首页', {
        toolCount: getActiveTools().length
      });
    }, 1000);

    return () => clearTimeout(timer);
  }, []);

  const isDark = resolvedTheme === 'dark';

  // 页面数据：特色工具与普通工具分开渲染，避免重复展示
  const featuredTools = getFeaturedTools();
  // 普通工具 = 全部激活工具排除已在特色区展示的
  const normalTools = getActiveTools().filter(tool => !tool.featured);

  return (
    <main
      className={`min-h-screen transition-colors duration-300 ${isDark ? 'dark' : ''} ${containerStyle.className}`}
      style={containerStyle.style}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        {/* 页面标题 */}
        <PageHeader
          title="小工具"
          description="超绝小工具"
          size="lg"
          className="mb-12"
        />

        {/* 主内容区（移除分类侧边栏后改为全宽单列布局）
            静态导出时不要用 initial opacity:0 门控正文：
            慢网/弱设备水合前整页会是空白，LCP 也被推后。
            这里直接从最终状态渲染，卡片自身仍有轻微的入场位移。 */}
        <motion.main
          initial={false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: MOTION_DURATION_SLOW, delay: 0.2 }}
        >
          {/* 工具统计信息 */}
          <div className="mb-8">
            <p className="text-sm text-muted-foreground">
              共收录 {getActiveTools().length} 个实用工具，更多工具持续开发中
            </p>
          </div>

          {/* 特色工具展示 */}
          {featuredTools.length > 0 && (
            <div className="mb-10">
              {/* 卡片标题是 h3，这里补一个 h2 承接 h1 → h3，避免标题层级跳级 */}
              <h2 className="sr-only">特色工具</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {featuredTools.map((tool, index) => (
                  <ToolCard key={tool.id} tool={tool} index={index} />
                ))}
              </div>
            </div>
          )}

          {/* 普通工具展示区域（排除特色工具后的剩余激活工具） */}
          {normalTools.length > 0 && (
            <div>
              <h2 className="sr-only">全部工具</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {normalTools.map((tool, index) => (
                  <ToolCard key={tool.id} tool={tool} index={index} />
                ))}
              </div>
            </div>
          )}
        </motion.main>
      </div>


    </main>
  );
}