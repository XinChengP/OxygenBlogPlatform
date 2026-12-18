'use client';

import { useState, lazy, Suspense, useEffect, useRef, useCallback, useMemo } from 'react';

import { motion, AnimatePresence } from 'framer-motion';
import ImagePreview from '../../../app/gallery/components/ImagePreview';
import { PreviewImage } from '../../../types/gallery';
import Link from 'next/link';
import {
  CalendarIcon,
  TagIcon,
  UserIcon,
  BookOpenIcon,
  ChatBubbleLeftRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  BookmarkIcon
} from '@heroicons/react/24/outline';


// KaTeX 样式按需加载：见下方 mounted 后的 useEffect，仅在正文确实含公式时引入，
// 避免所有文章页首屏都携带约 25KB 的公式样式表。
// 静态引入：与 guestbook 同理，twikoo-theme.css 随 lazy 组件异步加载会触发
// "preload 未使用"警告，提到首屏 CSS 后消除。
import '@/components/twikoo-theme.css';
import { EndWord } from '../../../setting/blogSetting';
import { useBackgroundStyle } from '../../../hooks/useBackgroundStyle';
import { useTheme } from 'next-themes';
import { Live2DMessageHelper } from '../../../utils/live2dMessageManager';
import { EasterEggMessages } from '@/setting/live2dMessages';
import { MOTION_DISTANCE, MOTION_DURATION, MOTION_DURATION_SLOW } from '../../../utils/motion';
import { trackArticleView } from '../../../components/Analytics';
import { copyToClipboard } from '@/utils/clipboard';
import { isElectron } from '@/utils/isElectron';
import { BlogArticleProvider } from '../../../components/blogs/BlogArticleContext';
import BlogSharePanel from '../../../components/blogs/BlogSharePanel';
import RelatedPosts from '../../../components/blogs/RelatedPosts';
import type { TocItem } from '@/utils/tocUtils';
import {
  buildResponsiveSrcSet,
} from '@/utils/responsiveImage';
import { getResponsiveImageEntry } from '@/utils/blogResponsiveImage';
import { useResponsiveImageFallback } from '@/hooks/useResponsiveImageFallback';
import { useArticleViews } from '@/hooks/useArticleViews';
import { getRandomCoverUrl } from '@/setting/blogSetting';
import ArticleViewCount from '@/components/blogs/ArticleViewCount';
import { saveReadingProgress, getReadingProgress } from '@/utils/readingProgress';

// 动态导入大型组件，优化初始加载性能
const LazyTableOfContents = lazy(() => import('../../../components/TableOfContents'));
const LazyTwikooComments = lazy(() => import('../../../components/TwikooComments'));
const LazyCopyrightNotice = lazy(() => import('../../../components/CopyrightNotice'));

interface BlogPost {
  title: string;
  date: string;
  updatedAt?: string;
  category: string;
  tags: string[];
  readTime: number;
  excerpt: string;
  /** 正文原文仅用于构建期渲染，客户端不再需要 */
  content?: string;
  slug: string;
  author?: string;
  series?: string;
  seriesOrder?: number;
  coverImage?: string;
  canonicalUrl?: string;
  seoTitle?: string;
  seoDescription?: string;
  reference?: Array<{description: string; link: string}>;
  hidden?: boolean;
}

interface SeriesArticle {
  title: string;
  slug: string;
  seriesOrder: number;
  date: string;
}

/**
 * 相关文章条目接口
 *
 * 服务端已在构建期完成打分排序，这里只用于渲染卡片，
 * 因此字段与 utils/relatedPostsUtils.ts 中的 RelatedPost 保持一致。
 */interface RelatedPost {
  title: string;
  slug: string;
  date: string;
  category: string;
  tags: string[];
  excerpt: string;
  readTime: number;
  coverImage?: string;
  series?: string;
}

interface ClientBlogDetailProps {
  blog: BlogPost;
  seriesArticles: SeriesArticle[];
  /** 相关文章推荐列表，由服务端预计算后传入；为空数组时该区域不渲染 */
  relatedArticles?: RelatedPost[];
  /**
   * 服务端构建期渲染好的正文（ServerBlogMarkdown 的输出）。
   * 以 ReactNode 形式传入，静态 HTML 中直接包含正文内容，
   * 本组件只负责提供灯箱/iframe 等交互资源（经 BlogArticleContext）。
   */
  renderedContent: React.ReactNode;
  /** 服务端从 Markdown 提取的目录项，客户端不再接收正文原文 */
  tocItems: TocItem[];
}

// 浏览统计：由 useArticleViews 提供（服务端按「路径+天+访客哈希」去重），
// UI 见 ArticleViewCount（元信息栏）；列表页的浏览角标见 usePostStats

/**
 * 系列进度条（元信息栏下方、正文开始之前）
 *
 * 为什么放这里：阅读决策发生在正文开始之前——
 * 「这是系列第几篇？要不要先读第一篇？」；
 * 大纲面板多数屏幕默认收起、移动端藏在抽屉里，作为系列入口可见性太差。
 *
 * 形态：默认一行紧凑条（系列名 + 进度 + 前后篇跳转），
 * 完整目录默认收起，点「全部 N 篇」展开，不把长列表压在读者眼前。
 */
function SeriesBar({
  series,
  articles,
  currentSlug,
}: {
  series: string;
  articles: SeriesArticle[];
  currentSlug: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const currentIndex = articles.findIndex((article) => article.slug === currentSlug);
  const prevArticle = currentIndex > 0 ? articles[currentIndex - 1] : null;
  const nextArticle =
    currentIndex >= 0 && currentIndex < articles.length - 1
      ? articles[currentIndex + 1]
      : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.35 }}
      className="mb-6 bg-card/60 backdrop-blur-sm rounded-xl border border-border/40 shadow-sm overflow-hidden"
    >
      {/* 一行紧凑条 */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
        <span className="flex items-center gap-1.5 min-w-0 text-xs font-medium text-muted-foreground">
          <BookOpenIcon className="h-3.5 w-3.5 text-primary/70 flex-shrink-0" />
          <span className="truncate">{series} 系列</span>
        </span>
        <span className="flex-shrink-0 px-1.5 py-0.5 rounded-full bg-primary/10 text-primary-strong-strong text-[10px] font-medium tabular-nums">
          {currentIndex >= 0 ? `${currentIndex + 1}/${articles.length}` : `共 ${articles.length} 篇`}
        </span>

        <span className="flex-1" />

        {/* 前后篇快捷跳转：长标题截断，悬停看全名 */}
        {prevArticle && (
          <Link
            href={`/blogs/${encodeURIComponent(prevArticle.slug)}`}
            className="group flex items-center gap-0.5 min-w-0 text-xs text-muted-foreground transition-colors hover:text-primary-strong"
            title={`上一篇：${prevArticle.title}`}
          >
            <ChevronLeftIcon className="h-3.5 w-3.5 flex-shrink-0" />
            <span className="max-w-[96px] sm:max-w-[140px] truncate group-hover:text-primary-strong">
              {prevArticle.title}
            </span>
          </Link>
        )}
        {nextArticle && (
          <Link
            href={`/blogs/${encodeURIComponent(nextArticle.slug)}`}
            className="group flex items-center gap-0.5 min-w-0 text-xs text-muted-foreground transition-colors hover:text-primary-strong"
            title={`下一篇：${nextArticle.title}`}
          >
            <span className="max-w-[96px] sm:max-w-[140px] truncate group-hover:text-primary-strong">
              {nextArticle.title}
            </span>
            <ChevronRightIcon className="h-3.5 w-3.5 flex-shrink-0" />
          </Link>
        )}

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="flex flex-shrink-0 items-center gap-0.5 text-xs text-muted-foreground transition-colors hover:text-primary-strong"
        >
          全部 {articles.length} 篇
          <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {/* 展开的完整目录 */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 px-4 pb-3 pt-2.5 border-t border-border/30">
              {articles.map((article, index) => {
                const isCurrent = article.slug === currentSlug;
                const order = article.seriesOrder || index + 1;
                if (isCurrent) {
                  return (
                    <div
                      key={article.slug}
                      aria-current="step"
                      className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-primary/10"
                    >
                      <span className="flex-shrink-0 w-5 h-5 rounded bg-primary/20 text-primary-strong-strong text-[10px] font-bold flex items-center justify-center tabular-nums">
                        {order}
                      </span>
                      <span className="flex-1 min-w-0 text-xs font-medium text-primary-strong truncate">
                        {article.title}
                      </span>
                      <span className="flex-shrink-0 text-[10px] text-primary-strong">当前阅读</span>
                    </div>
                  );
                }
                return (
                  <Link
                    key={article.slug}
                    href={`/blogs/${encodeURIComponent(article.slug)}`}
                    className="group flex items-center gap-2 px-2.5 py-2 rounded-lg transition-colors hover:bg-primary/5"
                  >
                    <span className="flex-shrink-0 w-5 h-5 rounded bg-muted/70 text-muted-foreground text-[10px] font-bold flex items-center justify-center tabular-nums group-hover:bg-primary/10 group-hover:text-primary-strong transition-colors">
                      {order}
                    </span>
                    <span className="flex-1 min-w-0 text-xs text-muted-foreground truncate group-hover:text-primary-strong transition-colors">
                      {article.title}
                    </span>
                    <ChevronRightIcon className="h-3 w-3 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity text-primary" />
                  </Link>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/**
 * 不显示时效性说明的系列。
 * 扒谱等内容属于分享型资料，不会因时间推移而过时，无需提示。
 */
const AGE_NOTICE_EXCLUDED_SERIES = ['扒谱'];

/**
 * 不显示时效性说明的标签。
 * 洛天依相关文章多为分享型内容，同样无需时效提示。
 */
const AGE_NOTICE_EXCLUDED_TAGS = ['洛天依'];

/**
 * 博客详情客户端组件
 * 
 * 功能特点：
 * - 使用 framer-motion 提供动画效果
 * - 使用 ReactMarkdown 渲染 Markdown 格式的文章内容
 * - 支持语法高亮显示代码块
 * - 支持数学公式渲染
 * - 支持图片优化显示
 * - 支持目录导航
 * - 支持评论系统
 * - 支持主题切换
 * - 支持复制代码功能
 * - 支持响应式布局
 * - 支持文章分享（复制链接、社交平台跳转）
 * - 增强视觉设计和用户体验
 * 
 * @param blog - 博客文章数据
 * @returns JSX 元素
 */
export default function ClientBlogDetail({
  blog,
  seriesArticles,
  relatedArticles = [],
  renderedContent,
  tocItems,
}: ClientBlogDetailProps) {
  const { theme, resolvedTheme } = useTheme();
  const { containerStyle } = useBackgroundStyle('blog-detail');
  // 封面图同样走构建期变体清单，避免手机下载 4200px 原图
  const coverEntry = getResponsiveImageEntry(blog.coverImage);
  const coverSrcSet = buildResponsiveSrcSet(coverEntry);
  /*
    封面变体缺失时回退原图。
    与其他 Hook 同层调用，且位于所有条件渲染之前，保证调用顺序稳定。
  */
  const {
    srcSet: coverFinalSrcSet,
    sizes: coverFinalSizes,
    imgKey: coverImgKey,
    imgRef: coverImgRef,
    onError: handleCoverError,
  } = useResponsiveImageFallback(coverSrcSet, '(max-width: 768px) 100vw, 896px');
  const [mounted, setMounted] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<PreviewImage | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [readProgress, setReadProgress] = useState(0);
  /*
    可恢复的上次阅读进度（null 表示没有值得提示的记录）。
    用于在元信息栏渲染一个 inline 的「续读 N%」入口（移动端不加载看板娘，靠它兜底）。
  */
  const [resumePercent, setResumePercent] = useState<number | null>(null);
  // 浏览量：元信息栏共享同一份状态（页面只发起一次请求）
  const { views } = useArticleViews(blog.slug);
  const articleImagesRef = useRef<PreviewImage[]>([]);
  const imageSrcSetRef = useRef<Set<string>>(new Set());
  const iframeRefs = useRef<Array<HTMLIFrameElement | null>>([]);
  const articleSlugRef = useRef(blog.slug);

  /*
    路由切换到另一篇文章时，必须在渲染子内容之前清空图片收集列表。

    不能放在 useEffect 里：父组件的 effect 晚于子组件渲染执行，
    会把 BlogArticleImage 刚刚注册好的图片全部抹掉；旧实现依赖每张图
    onLoad 改 state 触发重渲染来补救，而现在有构建期尺寸的图片不会再
    因 onLoad 重渲染，灯箱列表就会一直是空的。
  */
  if (articleSlugRef.current !== blog.slug) {
    articleSlugRef.current = blog.slug;
    imageSrcSetRef.current.clear();
    articleImagesRef.current = [];
  }

  // 确保组件已挂载，避免 SSR 期间 theme 为 null
  useEffect(() => {
    setMounted(true);
  }, []);

  /*
    KaTeX 样式按需加载：
    正文由 ServerBlogMarkdown 在构建期渲染，含公式时会生成 .katex 元素。
    没有公式的文章（目前绝大多数）无需下载约 25KB 的公式样式表；
    切换文章时重新检查一次，保证站内跳转到含公式文章也能正确加载。
  */
  useEffect(() => {
    if (document.querySelector('.katex')) {
      void import('katex/dist/katex.min.css');
    }
  }, [blog.slug]);

  // 阅读进度条：监听滚动实时计算文章阅读百分比
  // 说明：使用 requestAnimationFrame 节流 + 仅在数值变化时才 setState，
  // 避免滚动时高频更新导致的「Maximum update depth exceeded」问题。
  useEffect(() => {
    let frameId: number | null = null;
    let lastProgress = -1;
    // 「继续阅读」落盘节流：进度每变化 2 个百分点才写一次 localStorage
    let lastSaved = -100;

    const updateProgress = () => {
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const progress = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
      const nextProgress = Math.min(100, Math.max(0, Math.round(progress)));

      if (nextProgress !== lastProgress) {
        lastProgress = nextProgress;
        setReadProgress(nextProgress);
      }

      if (Math.abs(nextProgress - lastSaved) >= 2) {
        lastSaved = nextProgress;
        saveReadingProgress(blog.slug, nextProgress);
      }
    };

    const handleScroll = () => {
      if (frameId !== null) return;
      frameId = window.requestAnimationFrame(() => {
        frameId = null;
        updateProgress();
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });
    updateProgress();

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
    };
  }, [blog.slug]);

  // 在挂载前使用默认主题
  const currentTheme = (mounted ? resolvedTheme : 'light') || 'light';
  
  // 计算文章时效性
  const calculateArticleAge = () => {
    const now = new Date();
    const articleDateStr = blog.updatedAt || blog.date;
    const articleDate = new Date(articleDateStr);
    
    // 计算年份差值
    const nowYear = now.getFullYear();
    const articleYear = articleDate.getFullYear();
    const nowMonth = now.getMonth();
    const articleMonth = articleDate.getMonth();
    const nowDay = now.getDate();
    const articleDay = articleDate.getDate();
    
    // 计算完整年份差值
    let diffYears = nowYear - articleYear;
    
    // 如果当前月份小于文章月份，或者月份相同但当前日期小于文章日期，减去1年
    if (nowMonth < articleMonth || (nowMonth === articleMonth && nowDay < articleDay)) {
      diffYears--;
    }
    
    // 确定日期类型文本
    const dateTypeText = blog.updatedAt ? '更新' : '发布';
    
    if (diffYears >= 3) {
      return {
        message: `本文于 ${articleYear} 年${dateTypeText}，距今已超过 ${diffYears} 年，文中内容可能已过时`,
        type: 'warning' as const
      };
    } else if (diffYears >= 1) {
      return {
        message: `本文于 ${articleYear} 年${dateTypeText}，距今已超过 ${diffYears} 年，部分内容可能已更新`,
        type: 'info' as const
      };
    }
    return null;
  };
  
  const articleAgeInfo = calculateArticleAge();

  // 命中的系列或标签不显示时效性说明（如扒谱、洛天依相关分享）
  const excludedFromAgeNotice =
    AGE_NOTICE_EXCLUDED_SERIES.includes(blog.series ?? '') ||
    blog.tags.some((tag) => AGE_NOTICE_EXCLUDED_TAGS.includes(tag));

  // 图片点击处理 - 使用 useCallback 稳定引用，避免不必要的重新渲染
  const handleImageClick = useCallback((image: PreviewImage) => {
    setLightboxImage(image);
    setIsPreviewOpen(true);
  }, []);

  // Provider value 固定引用，避免阅读进度每次变化都让正文消费者重渲染
  const articleContextValue = useMemo(
    () => ({
      imageSrcSetRef,
      articleImagesRef,
      iframeRefs,
      onImageClick: handleImageClick,
    }),
    [handleImageClick],
  );

  // 复制密码功能
  useEffect(() => {
    // 设置CSS变量以支持深色模式
    const setPasswordStyles = () => {
      const root = document.documentElement;
      if (currentTheme === 'dark') {
        root.style.setProperty('--password-bg', 'rgba(55, 65, 81, 0.3)'); // gray-700 30% 透明
        root.style.setProperty('--password-text', '#f3f4f6'); // gray-100
        root.style.setProperty('--password-border', 'rgba(75, 85, 99, 0.5)'); // gray-600 50% 透明
        root.style.setProperty('--password-hover-bg', 'rgba(75, 85, 99, 0.5)'); // gray-600 50% 透明
      } else {
        root.style.setProperty('--password-bg', 'rgba(240, 240, 240, 0.3)'); // 30% 透明
        root.style.setProperty('--password-text', 'inherit');
        root.style.setProperty('--password-border', 'rgba(221, 221, 221, 0.5)'); // 50% 透明
        root.style.setProperty('--password-hover-bg', 'rgba(229, 229, 229, 0.5)'); // 50% 透明
      }
    };

    setPasswordStyles();

    const handlePasswordClick = (e: Event) => {
      const target = e.target as HTMLElement;
      const passwordSpan = target.closest('[data-password]');

      if (passwordSpan) {
        e.preventDefault();
        const password = passwordSpan.getAttribute('data-password');
        if (password) {
          // 复制与降级逻辑统一走 utils/clipboard，此处只负责视觉反馈
          copyToClipboard(password).then((success) => {
            if (!success) {
              alert('复制失败，请手动复制：' + password);
              return;
            }

            const originalText = passwordSpan.textContent;
            const originalBackgroundColor = (passwordSpan as HTMLElement).style.backgroundColor;
            const originalColor = (passwordSpan as HTMLElement).style.color;

            (passwordSpan as HTMLElement).textContent = '已复制!';
            (passwordSpan as HTMLElement).style.backgroundColor = '#4CAF50';
            (passwordSpan as HTMLElement).style.color = 'white';

            setTimeout(() => {
              (passwordSpan as HTMLElement).textContent = originalText || '';
              (passwordSpan as HTMLElement).style.backgroundColor = originalBackgroundColor;
              (passwordSpan as HTMLElement).style.color = originalColor;
            }, 1500);
          });
        }
      }
    };

    // 为密码元素添加悬停效果
    const handlePasswordHover = (e: Event) => {
      const target = e.target as HTMLElement;
      if (!target || !target.closest) return;
      
      const passwordSpan = target.closest('[data-password]');
      
      if (passwordSpan && !passwordSpan.textContent?.includes('已复制!')) {
        if (e.type === 'mouseenter') {
          (passwordSpan as HTMLElement).style.backgroundColor = currentTheme === 'dark' ? 'rgba(75, 85, 99, 0.5)' : 'rgba(229, 229, 229, 0.5)';
        } else if (e.type === 'mouseleave') {
          (passwordSpan as HTMLElement).style.backgroundColor = '';
        }
      }
    };

    // 添加事件监听器
    document.addEventListener('click', handlePasswordClick);
    document.addEventListener('mouseenter', handlePasswordHover, true);
    document.addEventListener('mouseleave', handlePasswordHover, true);
    
    // 监听主题变化
    const observer = new MutationObserver(() => {
      setPasswordStyles();
    });
    
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class']
    });
    
    // 清理函数
    return () => {
      document.removeEventListener('click', handlePasswordClick);
      document.removeEventListener('mouseenter', handlePasswordHover, true);
      document.removeEventListener('mouseleave', handlePasswordHover, true);
      observer.disconnect();
    };
  }, [currentTheme]);

  // 检测隐藏文章并触发彩蛋消息
  useEffect(() => {
    // frontmatter 标记了 hidden 的文章（不出现在列表/搜索/归档里，只能直接链接打开）
    if (!blog.hidden) return;
    /*
      文章专属彩蛋与隐藏彩蛋同为最高优先级、同在 2 秒后触发：
      两条同时到会互相打断，只有后一条可见。命中专属彩蛋时让给它，避免白弹。
    */
    if (EasterEggMessages.ARTICLE[blog.slug]) return;

    const timer = setTimeout(() => {
      Live2DMessageHelper.showHiddenTagEasterEgg();
    }, 2000);

    return () => clearTimeout(timer);
  }, [blog.hidden, blog.slug]);

  // 特定文章专属彩蛋消息（按 slug 匹配，无配置时静默跳过）
  useEffect(() => {
    const timer = setTimeout(() => {
      Live2DMessageHelper.showArticleEasterEgg(blog.slug);
    }, 2000);

    return () => clearTimeout(timer);
  }, [blog.slug]);

  /**
   * 跳回上次阅读位置
   * 按百分比换算滚动目标，尊重系统「减少动态效果」设置；
   * 跳转后清空 resumePercent，让元信息栏的「续读」入口随之收起。
   */
  const jumpToReadingProgress = useCallback((percent: number) => {
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const top = Math.round((docHeight * percent) / 100);
    // Electron 桌面端跳过系统「减少动态效果」门控，保留平滑滚动
    const reduceMotion = !isElectron() && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const startY = window.scrollY;

    window.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });

    /*
      平滑滚动兜底：在部分环境里（无 GPU / 页面存在持续动画层 / 平滑滚动被合成器丢弃），
      scrollTo({behavior:'smooth'}) 会调用成功但完全不启动，表现为「点了没反应」。
      200ms 后若仍停在原地，直接改用立即跳转，保证动作一定生效。

      判定使用「位移小于 2px」而不是「位置不等于目标」：
      读者在这 200ms 内自己滚动时不应被强行拉走。
    */
    window.setTimeout(() => {
      if (Math.abs(window.scrollY - startY) < 2) {
        window.scrollTo({ top, behavior: 'auto' });
      }
    }, 200);

    setResumePercent(null);
  }, []);

  /*
    读取上次阅读进度，提供元信息栏的「续读 N%」入口。
  */
  useEffect(() => {
    if (!mounted) return;

    // 必须连 null 一起写回：从有进度的文章切到没有进度的文章时，
    // 直接 return 会让上一篇的「续读 N%」残留在新文章上。
    setResumePercent(getReadingProgress(blog.slug));
  }, [mounted, blog.slug]);

  // 清理 iframe 资源 - 防止页面切换时的脚本错误
  useEffect(() => {
    return () => {
      // 清理所有 iframe 引用
      iframeRefs.current.forEach(iframe => {
        if (iframe && iframe.src) {
          try {
            // 清空 iframe 的 src，停止加载外部脚本
            iframe.src = 'about:blank';
            // 尝试清理 iframe 内容
            iframe.contentWindow?.location?.replace('about:blank');
          } catch (e) {
            // 忽略跨域错误
            console.debug('清理 iframe 时出错:', e);
          }
        }
      });
      iframeRefs.current = [];
      
      // 清理 B 站相关的全局脚本
      if (typeof window !== 'undefined') {
        // 移除可能存在的 B 站脚本创建的 DOM 元素
        const bilibiliScripts = document.querySelectorAll('script[src*="bilibili"]');
        bilibiliScripts.forEach(script => {
          try {
            script.remove();
          } catch (e) {
            console.debug('清理脚本时出错:', e);
          }
        });
      }
    };
  }, []);

  // 文章浏览统计 - 在组件挂载时上报
  useEffect(() => {
    // 延迟上报，确保 SDK 已加载
    const timer = setTimeout(() => {
      trackArticleView(blog.title, blog.slug, blog.category);
    }, 1000);
    
    return () => clearTimeout(timer);
  }, [blog.title, blog.slug, blog.category]);



  return (
    <div className={containerStyle.className} style={containerStyle.style}>
      {/* 阅读进度条 */}
      {mounted && (
        <div className="fixed top-0 left-0 right-0 z-50 h-1 bg-muted/30">
          <motion.div
            className="h-full bg-gradient-to-r from-primary via-primary/80 to-primary"
            style={{ width: `${readProgress}%` }}
            transition={{ duration: 0.1 }}
          />
        </div>
      )}

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div>
          {/* 文章头部信息 */}
          <header className="mb-10">
            {/* 封面图片 */}
            {blog.coverImage ? (
              <div className="mb-6 rounded-2xl overflow-hidden shadow-2xl">
                <img
                  // 变体失败后重建元素并丢弃 srcset，改用 src 原图
                  key={coverImgKey}
                  ref={coverImgRef}
                  src={blog.coverImage}
                  srcSet={coverFinalSrcSet}
                  sizes={coverFinalSizes}
                  onError={handleCoverError}
                  width={coverEntry?.width ?? 800}
                  height={coverEntry?.height ?? 384}
                  alt={blog.title}
                  decoding="async"
                  fetchPriority="high"
                  className="w-full h-64 md:h-96 object-cover transform hover:scale-105 transition-transform duration-500"
                />
              </div>
            ) : (
              /* 无封面文章：随机图 API 的大图变体（1600 宽 WebP，不拉原图）；
                 加载失败时整块隐藏，避免留下空白封面区 */
              <div className="mb-6 rounded-2xl overflow-hidden shadow-2xl">
                <img
                  src={getRandomCoverUrl(blog.slug, 'large')}
                  alt={blog.title}
                  decoding="async"
                  fetchPriority="high"
                  onError={(e) => { const el = e.currentTarget.parentElement; if (el) el.style.display = 'none'; }}
                  className="w-full h-64 md:h-96 object-cover transform hover:scale-105 transition-transform duration-500"
                />
              </div>
            )}
            
            {/* 文章标题 */}
            <motion.h1 
              className="font-heading text-3xl md:text-5xl font-bold text-foreground mb-6 leading-tight"
              initial={{ opacity: 0, y: MOTION_DISTANCE }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: MOTION_DURATION_SLOW, delay: 0.15 }}
            >
              <span className="bg-gradient-to-r from-primary via-primary/80 to-primary/60 bg-clip-text text-transparent dark:from-primary dark:via-primary/90 dark:to-primary/70">
                {blog.title}
              </span>
            </motion.h1>

            {/* 文章摘要 - 移动到标题下方 */}
            {blog.excerpt && (
              <motion.div 
                className="mb-8 relative"
                initial={{ opacity: 0, y: MOTION_DISTANCE }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: MOTION_DURATION, delay: 0.25 }}
              >
                <div className="bg-gradient-to-br from-muted/60 to-muted/30 backdrop-blur-sm rounded-2xl border border-border/50 p-6 relative overflow-hidden">
                  <div className="absolute top-0 left-0 w-1 h-full bg-gradient-to-b from-primary via-primary/60 to-primary/30 rounded-r" />
                  <p className="text-muted-foreground italic text-lg leading-relaxed pl-3">{blog.excerpt}</p>
                </div>
              </motion.div>
            )}

            {/* 文章元信息 */}
            <motion.div
              className="flex items-center gap-3 text-sm text-muted-foreground bg-card/60 backdrop-blur-sm rounded-xl px-4 py-2.5 border border-border/40 shadow-sm mb-6 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.3 }}
            >
              <div className="flex items-center gap-1.5">
                <CalendarIcon className="h-4 w-4 text-primary/70" />
                <span>发布于 {blog.date}</span>
              </div>
              {blog.updatedAt && (
                <>
                  <span className="text-border">·</span>
                  <div className="flex items-center gap-1.5">
                    <CalendarIcon className="h-4 w-4 text-primary/70" />
                    <span>更新于 {blog.updatedAt}</span>
                  </div>
                </>
              )}
              <span className="text-border">·</span>
              <div className="flex items-center gap-1.5">
                <TagIcon className="h-4 w-4 text-primary/70" />
                <span>{blog.category}</span>
              </div>
              <span className="text-border">·</span>
              <div className="flex items-center gap-1.5">
                <BookOpenIcon className="h-4 w-4 text-primary/70" />
                <span>{blog.readTime} 分钟阅读</span>
              </div>
              {/* 浏览量：接口不可用时 ArticleViewCount 返回 null，分隔符随条件一起消失 */}
              {views !== null && (
                <>
                  <span className="text-border">·</span>
                  <ArticleViewCount views={views} />
                </>
              )}
              {blog.author && (
                <>
                  <span className="text-border">·</span>
                  <div className="flex items-center gap-1.5">
                    <UserIcon className="h-4 w-4 text-primary/70" />
                    <span>{blog.author}</span>
                  </div>
                </>
              )}
              {/*
                续读入口：与元信息同一行，不额外占版面。
                调到记录位置后 readProgress 会超过它，入口自动消失。
              */}
              {resumePercent !== null && readProgress < resumePercent && (
                <>
                  <span className="text-border">·</span>
                  <button
                    type="button"
                    onClick={() => jumpToReadingProgress(resumePercent)}
                    title={`回到上次阅读的位置（${resumePercent}%）`}
                    className="group flex items-center gap-1.5 font-medium text-primary-strong transition-opacity hover:opacity-75"
                  >
                    <BookmarkIcon className="h-4 w-4" />
                    <span className="tabular-nums">续读 {resumePercent}%</span>
                    <ChevronRightIcon className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                  </button>
                </>
              )}
            </motion.div>
            
            {/* 文章时效性说明 - 仅技术分类显示，豁免系列/标签除外 */}
            {articleAgeInfo && blog.category === '技术' && !excludedFromAgeNotice && (
              <motion.div 
                className={`mt-4 mb-8 p-4 rounded-2xl backdrop-blur-sm border ${
                  articleAgeInfo.type === 'warning' 
                    ? 'bg-amber-50/80 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800/50' 
                    : 'bg-card/60 border-border/40'
                }`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.4 }}
              >
                <span className={`font-medium ${articleAgeInfo.type === 'warning' ? 'text-amber-600 dark:text-amber-400' : 'text-primary-strong'}`}>
                  {articleAgeInfo.type === 'warning' ? '时效性提示' : '时效性说明'}
                </span>
                <span className="ml-2 text-muted-foreground">{articleAgeInfo.message}</span>
              </motion.div>
            )}

            {/* 系列进度条：阅读入口处的一行式系列导航，完整目录可展开 */}
            {blog.series && seriesArticles.length > 0 && (
              <SeriesBar series={blog.series} articles={seriesArticles} currentSlug={blog.slug} />
            )}

            {/* 目录导航 */}
            <div className="mb-8">
              <Suspense fallback={
                <div className="bg-card/60 backdrop-blur-sm rounded-2xl border border-border/40 p-5">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-1 h-4 bg-primary/40 rounded-full"></div>
                    <div className="h-3.5 bg-muted/60 rounded w-16"></div>
                  </div>
                  <div className="space-y-2.5 pl-3">
                    <div className="h-3 bg-muted/50 rounded w-1/2"></div>
                    <div className="h-3 bg-muted/40 rounded w-2/3"></div>
                    <div className="h-3 bg-muted/40 rounded w-1/3"></div>
                  </div>
                </div>
              }>
                <LazyTableOfContents items={tocItems} />
              </Suspense>
            </div>
          </header>

          {/* 文章内容 */}
          <article className="prose prose-lg dark:prose-invert max-w-none">
            <style jsx>{`
              /* 只对根级别的span（段落）添加缩进 */
              .prose > span {
                margin-left: 1.5rem;
              }

              /* 确保特殊元素不被缩进 */
              .prose > h1,
              .prose > h2,
              .prose > h3,
              .prose > h4,
              .prose > h5,
              .prose > h6,
              .prose > blockquote,
              .prose > ul,
              .prose > ol,
              .prose > table,
              .prose > pre {
                margin-left: 0;
              }

              /* 表格样式重置 - 确保单元格没有圆角 */
              .prose table {
                border-radius: 0;
                border-collapse: collapse;
              }

              .prose table th,
              .prose table td {
                border-radius: 0 !important;
                border: none;
                border-bottom: 1px solid rgba(0, 0, 0, 0.1);
              }

              .dark .prose table th,
              .dark .prose table td {
                border-bottom-color: rgba(255, 255, 255, 0.1);
              }

              /* 强制代码块内容区域透明，覆盖 react-syntax-highlighter 主题和 prose 默认背景 */
              /* 使用 :global() 突破 styled-jsx 作用域限制；只选 pre，避免行内 code 丢失胶囊底色 */
              .prose :global(pre),
              .prose :global(pre code) {
                background-color: transparent !important;
                background: transparent !important;
              }
            `}</style>
            {/* 正文主面板：用强档玻璃（/92 底），保证正文文字不被背景云层干扰——
                强透玻璃只留给列表卡片等短文案场景 */}
            <div className="glass-card-strong rounded-2xl p-6 md:p-10">
              <div className="prose prose-lg dark:prose-invert max-w-none">
                {/*
                  正文由服务端在构建期渲染（ServerBlogMarkdown），此处直接接收结果。
                  Provider 把灯箱与 iframe 资源共享给正文里的客户端交互件
                  （BlogArticleImage / BlogArticleIframe / ThemeAwareCodeBlock）。
                */}
                <BlogArticleProvider
                  value={articleContextValue}
                >
                  {renderedContent}
                </BlogArticleProvider>
              </div>
            </div>
          </article>

          {/* 文章结尾 */}
          <div className="mt-12">

            {/*
              文章收尾融合块
              「结束语 / 标签 / 分享 / 版权」四部分共用这一个渐变底块，
              彼此之间不加任何边框与分隔线，只用统一的 space-y-6 留白隔开。

              为什么这样改：
              1. 早先这四部分是四张各自带边框的卡片，层层堆叠后像一沓纸片；
                改成一张卡片装三块后，卡片内部又出现了「小标题 + 分隔线」的表格感，
                两块轻内容（标签、分享）与一块重内容（版权文字）被强行等分，依旧别扭。
              2. 现在彻底放弃「分区」这个概念：不再有小标题、不再有横线，
                靠内容自身的形态做区隔——胶囊就是标签、图标行就是分享、© 文字就是版权。
                读者的视觉断点从「四次」降到「一次」（只在这一整块的开头）。
              3. 标签胶囊原本被包在卡片里，现在直接铺在渐变底上；
                分享与版权两个子组件继续以 bare 裸模式接入，
                交出各自的卡片外壳与自带标题，避免块内再冒出第二条边框和重复标题。
            */}
            <div className="rounded-2xl p-6 sm:p-8 mb-8 bg-gradient-to-r from-primary/10 to-primary/5 space-y-6">
              {/* 结束语 */}
              <p className="text-lg text-muted-foreground italic leading-relaxed">{EndWord}</p>

              {/* 标签：胶囊形态本身即可自解释，无需再加「标签」二字的小标题 */}
              {blog.tags && blog.tags.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {blog.tags.map((tag, index) => (
                    <span
                      key={index}
                      /*
                        底色刻意不用 bg-primary/10：
                        本块渐变底的左半部分恰好也是 primary/10，两者完全同色，
                        胶囊会在左侧「隐形」，只剩文字悬在渐变上。
                        改用背景色打底 + 描边，让胶囊从渐变底上浮出来，
                        亮色模式呈白胶囊、暗色模式呈深胶囊，两种主题下都有清晰轮廓。
                      */
                      className="px-3.5 py-1.5 bg-background/70 border border-border/40 text-primary-strong rounded-full text-xs font-medium hover:bg-background hover:border-primary/40 transition-colors cursor-pointer"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              {/*
                分享：一排图标按钮，形态即语义

                coverImage 兜底说明：无 frontmatter 封面的文章，
                分享卡片改传随机图 Worker 地址（与文章页头图同一套真随机）。
                这里刻意用 c 参数而非 seed：
                - 分享卡片是当场生成、用户当场保存的，每次打开弹窗换一张图
                  才符合「随机封面」的直觉，也不会出现"老是同一张"的观感；
                - og:image 那种需要跨平台长期稳定的场景才用 seed（见 getRandomCoverShareUrl）。
                Worker 的 302 与最终图片均带 CORS 放行头，Canvas 跨域读取后
                仍可正常导出 PNG；响应为 no-store，每次打开都会重新随机抽图。
              */}
              <BlogSharePanel
                title={blog.title}
                slug={blog.slug}
                excerpt={blog.excerpt}
                coverImage={blog.coverImage || getRandomCoverUrl(blog.slug)}
                date={blog.date}
                category={blog.category}
                bare
              />

              {/* 版权：文字自然成段 */}
              <Suspense fallback={<div className="h-20 bg-muted/40 animate-pulse rounded-2xl"></div>}>
                <LazyCopyrightNotice
                  title={blog.title}
                  publishDate={blog.date}
                  slug={blog.slug}
                  reference={blog.reference}
                  bare
                />
              </Suspense>
            </div>

            {/*
              相关文章推荐
              位置说明：放在收尾融合块之后、评论区之前。
              读者读完正文与版权说明时正处于「是否继续读」的决策点，此处推荐最有效；
              若放到评论区之后，读者往往已开始浏览评论，注意力被分散。
              组件内部会自动处理「无推荐结果」的情况，此处无需再做条件判断。
            */}
            <RelatedPosts posts={relatedArticles} />
          </div>

          {/*
            评论区
            与相关文章推荐之间用 mt-8 间距分隔即可，不再额外画一条上边框：
            上方「相关文章」本身已是一张独立卡片，再加分隔线会出现「线—卡片—线」的拥挤感，
            与全站「用卡片承载区块」的表达方式也不一致。
            改为把评论区同样包成一张卡片，与上方卡片形成并列关系，视觉上更整齐。
            标题使用 h2，与文章正文的 h1 构成层级关系，屏幕阅读器可据此快速跳转到评论区。
          */}
          <section
            className="mt-8 bg-card/60 backdrop-blur-sm rounded-2xl border border-border/40 shadow-sm p-5"
            aria-label="评论区"
          >
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mb-5">
              <ChatBubbleLeftRightIcon className="w-5 h-5 text-primary" aria-hidden="true" />
              <h2 className="text-lg font-semibold text-foreground">评论</h2>
              {/*
                说明文字与实际规则保持一致。
                迁移到 Twikoo 后不再需要 GitHub 账号，昵称与邮箱为必填项；
                若将来在 Twikoo 管理面板开启「强制登录」，这里需同步修改。
              */}
              <span className="text-sm text-muted-foreground">
                （无需注册，填写昵称和邮箱即可评论）
              </span>
            </div>

            {/*
              加载占位
              用与留言板同构的骨架替代原来的单个灰块，
              让加载完成前后的高度更接近，减少页面在评论加载时的跳动。
            */}
            <Suspense
              fallback={
                <div className="space-y-4">
                  {/* 输入框占位 */}
                  <div className="h-24 rounded-xl bg-muted/60 animate-pulse" />
                  {/* 评论条目占位 */}
                  {[0, 1].map((index) => (
                    <div key={index} className="flex gap-3">
                      <div className="w-9 h-9 rounded-full bg-muted/60 animate-pulse flex-shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="w-24 h-4 rounded bg-muted/60 animate-pulse" />
                        <div className="w-full h-4 rounded bg-muted/40 animate-pulse" />
                      </div>
                    </div>
                  ))}
                </div>
              }
            >
              <LazyTwikooComments id={blog.slug} />
            </Suspense>
          </section>
        </div>
      </div>

      {/* 图片灯箱组件 - 使用画廊的 ImagePreview 组件，支持左右切换 */}
      <AnimatePresence>
        {isPreviewOpen && lightboxImage && (
          <ImagePreview
            images={articleImagesRef.current}
            initialImage={lightboxImage}
            onClose={() => {
              setIsPreviewOpen(false);
              setLightboxImage(null);
            }}
          />
        )}
      </AnimatePresence>

    </div>
  );
}

