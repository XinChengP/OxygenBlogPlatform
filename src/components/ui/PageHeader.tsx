'use client';

import React from 'react';

/**
 * 页面标题组件的属性接口
 */
interface PageHeaderProps {
  /** 页面标题 */
  title: string;
  /** 页面描述文字 */
  description?: string;
  /** 标题前的图标（emoji字符串或Lucide图标组件） */
  icon?: React.ReactNode | string;
  /** 是否显示装饰性背景 */
  showBackground?: boolean;
  /** 是否显示动画效果 */
  animate?: boolean;
  /** 标题尺寸 */
  size?: 'sm' | 'md' | 'lg';
  /** 自定义类名 */
  className?: string;
  /** 标题自定义类名 */
  titleClassName?: string;
  /** 描述自定义类名 */
  descriptionClassName?: string;
  /** 居中对齐 */
  centered?: boolean;
  /** 显示分隔线 */
  showDivider?: boolean;
  /** 标题渐变样式：全站锁定天依蓝，仅保留默认（前景色）与天依蓝两档；
   *  原 rainbow/sunset/ocean/purple 预设全站零引用且与主题策略冲突，已移除 */
  gradientStyle?: 'default' | 'primary';
}

/**
 * 统一的页面标题组件
 * 提供美观的标题和描述展示，支持动画效果和多种样式配置
 *
 * 入场动画由 globals.css 的 .page-header-enter / .page-header-item 驱动：
 * 原实现为了页头入场引入 framer-motion（容器 -14px→0，子项 14px→0 错峰 60ms），
 * 但仅依赖页头动效的页面（/changelogs、/moments）会因此首屏多下载
 * 约 41KB(gzip) 的动画库；改为纯 CSS 后与首页入场、日志卡片保持同一套节奏。
 * 文字在动画前后 opacity 始终为 1，静态 HTML 首帧即计入 LCP，不拖慢首屏。
 *
 * @example
 * // 基础用法
 * <PageHeader title="博客文章" description="分享技术心得" />
 *
 * @example
 * // 大尺寸标题
 * <PageHeader title="博客文章" description="分享技术心得" size="lg" />
 *
 * @example
 * // 带分隔线
 * <PageHeader title="画廊" description="精选图片集" showDivider />
 */
export default function PageHeader({
  title,
  description,
  icon,
  showBackground = true,
  animate = true,
  size = 'md',
  className = '',
  titleClassName = '',
  descriptionClassName = '',
  centered = true,
  showDivider = false,
  gradientStyle = 'primary',
}: PageHeaderProps) {
  // 根据尺寸配置样式
  const sizeConfig = {
    sm: {
      title: 'text-2xl md:text-3xl font-bold',
      description: 'text-sm md:text-base',
      icon: 'w-6 h-6 md:w-8 md:h-8',
      gap: 'gap-2',
      marginBottom: 'mb-2',
    },
    md: {
      title: 'text-3xl md:text-4xl font-bold',
      description: 'text-base md:text-lg',
      icon: 'w-8 h-8 md:w-10 md:h-10',
      gap: 'gap-3',
      marginBottom: 'mb-3',
    },
    lg: {
      title: 'text-4xl md:text-5xl font-bold',
      description: 'text-lg md:text-xl',
      icon: 'w-10 h-10 md:w-12 md:h-12',
      gap: 'gap-4',
      marginBottom: 'mb-4',
    },
  };

  // 渐变色配置 - 仅保留两档：默认前景色与天依蓝主题渐变
  // 页头直接压在全站天空插画上，渐变下限不能太透，否则亮色下标题融进蓝天
  const gradientConfig = {
    default: 'bg-gradient-to-r from-foreground via-foreground to-foreground/80',
    primary: 'bg-gradient-to-r from-primary via-primary to-primary/85',
  };

  const config = sizeConfig[size];
  const gradientClass = gradientConfig[gradientStyle];

  /* 入场参数与 src/utils/motion.ts 保持一致：
     容器 0.55s、子项 0.35s、位移 14px、缓动 cubic-bezier(0.22, 1, 0.36, 1)、
     子项错峰 60ms（图标 → 标题 → 描述 → 分隔线）。 */
  const enterClass = animate ? 'page-header-enter' : '';
  const itemClass = animate ? 'page-header-item' : '';
  const itemDelay = (step: number): React.CSSProperties | undefined =>
    animate ? { animationDelay: `${(step * 0.06).toFixed(2)}s` } : undefined;

  // 渲染图标
  const renderIcon = () => {
    if (!icon) return null;

    // 如果是字符串（emoji）
    if (typeof icon === 'string') {
      return (
        <span
          className={`text-3xl md:text-4xl drop-shadow-lg ${itemClass}`}
          style={itemDelay(0)}
        >
          {icon}
        </span>
      );
    }

    // 如果是React节点（Lucide图标等）
    return (
      <div
        className={`${config.icon} text-primary drop-shadow-lg ${itemClass}`}
        style={itemDelay(0)}
      >
        {icon}
      </div>
    );
  };

  return (
    <div
      className={`
        ${centered ? 'text-center' : 'text-left'}
        ${showBackground ? 'relative' : ''}
        dark:bg-transparent
        ${enterClass}
        ${className}
      `}
    >
      {/* 装饰性背景 */}
      {showBackground && (
        <div className="absolute inset-0 -z-10 overflow-hidden pointer-events-none dark:bg-transparent">
          {/* 渐变光晕效果 - 深色模式下降低透明度 */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[120%] h-[200%]">
            <div className="absolute inset-0 bg-gradient-to-r from-primary/5 via-transparent to-primary/5 dark:from-transparent dark:to-transparent rounded-full blur-3xl" />
          </div>
          {/* 装饰性圆点 - 深色模式下降低透明度 */}
          <div className="absolute top-0 left-1/4 w-2 h-2 bg-primary/20 dark:bg-primary/10 rounded-full animate-pulse" />
          <div className="absolute bottom-0 right-1/4 w-3 h-3 bg-primary/10 dark:bg-primary/5 rounded-full animate-pulse" />
          {/* 额外的装饰光点 - 深色模式下降低透明度 */}
          <div className="absolute top-1/3 right-1/3 w-1 h-1 bg-primary/30 dark:bg-primary/15 rounded-full" />
          <div className="absolute bottom-1/3 left-1/3 w-1.5 h-1.5 bg-primary/20 dark:bg-primary/10 rounded-full" />
        </div>
      )}

      {/* 标题区域 */}
      <div className={`flex items-center justify-center ${config.gap} ${config.marginBottom}`}>
        {renderIcon()}
        <h1
          className={`
            font-heading
            ${config.title}
            tracking-tight
            ${gradientClass}
            bg-clip-text
            text-transparent
            /* bg-clip-text 文字透明，textShadow 几乎不可见；
               drop-shadow 作用于合成后的字形像素，是渐变字在插画背景上的有效分离手段 */
            drop-shadow-[0_2px_5px_rgba(12,40,85,0.45)]
            dark:drop-shadow-[0_2px_8px_rgba(0,0,0,0.55)]
            ${itemClass}
            ${titleClassName}
          `}
          style={itemDelay(1)}
        >
          {title}
        </h1>
      </div>

      {/* 描述文字 */}
      {description && (
        <p
          className={`
            ${config.description}
            text-muted-foreground
            max-w-2xl
            ${centered ? 'mx-auto' : ''}
            leading-relaxed
            /* 灰字压在云/夜空上对比弱：亮色加白色光晕托底，暗色加深色投影 */
            drop-shadow-[0_1px_2px_rgba(255,255,255,0.85)]
            dark:drop-shadow-[0_1px_3px_rgba(0,0,0,0.7)]
            ${itemClass}
            ${descriptionClassName}
          `}
          style={itemDelay(2)}
        >
          {description}
        </p>
      )}

      {/* 分隔线 */}
      {showDivider && (
        <div
          className={`mt-6 flex justify-center ${itemClass}`}
          style={itemDelay(3)}
        >
          <div className="w-20 h-1 bg-gradient-to-r from-transparent via-primary to-transparent rounded-full opacity-60" />
        </div>
      )}
    </div>
  );
}
