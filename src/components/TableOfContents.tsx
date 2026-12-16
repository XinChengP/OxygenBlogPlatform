'use client';

import { useState, useEffect, useRef } from 'react';
import { useBackgroundStyle } from '../hooks/useBackgroundStyle';
import { useBodyScrollLock } from '@/hooks/useBodyScrollLock';
import type { TocItem } from '@/utils/tocUtils';
import { isElectron } from '@/utils/isElectron';

interface TableOfContentsProps {
  items: TocItem[];
}

/**
 * 滚动到指定元素
 */
const scrollToElement = (id: string) => {
  const element = document.getElementById(id);
  
  if (element) {
    const offset = 120;
    const elementPosition = element.getBoundingClientRect().top + window.pageYOffset;
    // Electron 桌面端始终用平滑滚动，不受系统减少动态效果影响
    const reduceMotion = !isElectron() && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({
      top: elementPosition - offset,
      behavior: reduceMotion ? 'auto' : 'smooth'
    });
    // 同步地址栏 hash，便于复制定位链接（replaceState 不会触发额外滚动）
    history.replaceState(null, '', `#${encodeURIComponent(id)}`);
  }
};

/**
 * 获取当前激活的标题
 * 传入挂载时缓存好的元素与 offsetTop，避免每个滚动事件都查询 DOM/读取布局
 */
const getActiveHeading = (
  headings: TocItem[],
  elements: Array<{ id: string; top: number }>,
): string => {
  const scrollY = window.scrollY + 120;
  
  for (let i = elements.length - 1; i >= 0; i--) {
    if (scrollY >= elements[i].top) {
      return elements[i].id;
    }
  }
  
  return headings[0]?.id || '';
};

export default function TableOfContents({ items }: TableOfContentsProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeId, setActiveId] = useState('');
  /*
    活跃条位置。

    原实现给每个条目各插一条竖线，切换时旧线瞬间消失、新线瞬间出现；
    改为整条列表只有一个指示条，靠 transform 在条目间平滑滑动，
    阅读进度因此有连续的"跟随感"。
  */
  const [indicator, setIndicator] = useState({ top: 0, height: 0, visible: false });
  const navRef = useRef<HTMLElement>(null);
  const [isMobile, setIsMobile] = useState(true); // 默认为移动端，避免闪烁
  const [isCollapsed, setIsCollapsed] = useState(true); // 默认收起
  const headings = items;
  const headingTopsRef = useRef<Array<{ id: string; top: number }>>([]);
  const didInitCollapseRef = useRef(false);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const { isBackgroundEnabled } = useBackgroundStyle('blog-detail');

  useBodyScrollLock(isMobile && isOpen);

  // 毛玻璃样式函数
  const getGlassStyle = (baseClasses: string) => {
    if (isBackgroundEnabled) {
      return `${baseClasses} glass-card`;
    }
    return `bg-card ${baseClasses} border-border`;
  };

  // 缓存标题元素的文档偏移；窗口变化与内容稳定后重新测量
  useEffect(() => {
    const measure = () => {
      headingTopsRef.current = headings
        .map((heading) => {
          const element = document.getElementById(heading.id);
          return element
            ? { id: heading.id, top: element.getBoundingClientRect().top + window.scrollY }
            : null;
        })
        .filter((item): item is { id: string; top: number } => item !== null);
    };

    measure();
    const timer = setTimeout(measure, 500);
    window.addEventListener('resize', measure);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', measure);
    };
  }, [headings]);

  // 仅首次按窗口宽度设置收起状态，之后保留用户的手动选择
  useEffect(() => {
    const checkMobile = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);

      if (!didInitCollapseRef.current) {
        didInitCollapseRef.current = true;
        setIsCollapsed(!mobile && window.innerWidth < 1200);
      }
    };

    checkMobile();
    const mq = window.matchMedia('(max-width: 767px)');
    mq.addEventListener('change', checkMobile);

    return () => mq.removeEventListener('change', checkMobile);
  }, []);

  // 滚动高亮：rAF 合并 + 使用缓存偏移，避免每个 scroll 事件读取 layout
  useEffect(() => {
    let ticking = false;

    const handleScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const active = getActiveHeading(headings, headingTopsRef.current);
        setActiveId(prev => (prev === active ? prev : active));
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();

    return () => window.removeEventListener('scroll', handleScroll);
  }, [headings]);

  /**
   * 计算活跃条的位置与高度
   *
   * 延后一帧测量：移动端抽屉刚打开、列表刚从 translate 状态进入视口时，
   * 条目尺寸可能还未稳定，立即测量会得到错误偏移。
   */
  useEffect(() => {
    if (!activeId) {
      // 没有激活项时只隐藏，保留上次位置，避免下次出现时从顶部飞过来
      setIndicator(prev => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const raf = requestAnimationFrame(() => {
      const nav = navRef.current;
      if (!nav) return;

      // 用 dataset 比对而不是拼选择器：标题 id 可能含中文与特殊字符，手写转义容易出错
      const target = Array.from(nav.querySelectorAll<HTMLElement>('[data-toc-id]'))
        .find(el => el.dataset.tocId === activeId);
      if (!target) return;

      // 指示条只占条目高度的一半并垂直居中，视觉上像一枚短竖线而非整块高亮
      const height = Math.max(14, Math.round(target.offsetHeight * 0.5));
      const top = target.offsetTop + (target.offsetHeight - height) / 2;
      setIndicator({ top, height, visible: true });
    });

    return () => cancelAnimationFrame(raf);
  }, [activeId, isOpen, isCollapsed, headings]);

  // 移动端抽屉：Esc 关闭并归还焦点
  useEffect(() => {
    if (!isMobile || !isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        mobileTriggerRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobile, isOpen]);

  if (headings.length === 0) {
    return null;
  }

  return (
    <>
      {/* 移动端触发按钮 */}
      {isMobile && (
        <button
          ref={mobileTriggerRef}
          onClick={() => setIsOpen(!isOpen)}
          aria-label={isOpen ? '关闭文章目录' : '打开文章目录'}
          aria-expanded={isOpen}
          aria-controls="article-toc"
          /*
            位置说明：不能沿用 bottom-6，否则会与右下角全局的 ScrollToTop 按钮组重叠。
            全局按钮组横向占用 right-6（24px）至 68px，纵向自底部 24px 起向上堆叠，
            默认三个按钮（设置 / 回到顶部 / 转到页底）共占 24px ~ 172px 的高度区间。
            因此这里把按钮抬到 180px（172px 上限再加 8px 间隙），使其恰好位于按钮组正上方，
            两者不再互相遮挡；横向仍保持 right-4，视觉上与本页其他浮动元素对齐。

            抽屉打开时隐藏：抽屉宽占屏幕一半并从右侧滑入，会覆盖这个按钮所在的区域，
            而按钮层级（z-50）高于抽屉（z-30），原先会浮在抽屉内容之上形成遮挡；
            抽屉头部已有独立的关闭按钮，此时它也是冗余入口。
            保留 DOM 不卸载，是因为关闭抽屉后要把焦点归还给它（mobileTriggerRef）；
            用 inert 同时移出键盘焦点顺序，避免透明按钮仍能被 Tab 选中。
          */
          inert={isOpen}
          className={`${getGlassStyle("fixed bottom-[180px] right-4 z-50 w-12 h-12 rounded-full shadow-lg border flex items-center justify-center transition-all duration-200 hover:shadow-xl")} ${
            isOpen ? 'opacity-0 pointer-events-none scale-90' : 'opacity-100 scale-100'
          }`}
        >
          <svg
            className="w-5 h-5 text-foreground/70"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 6h16M4 12h8m-8 6h16"
            />
          </svg>
        </button>
      )}

      {/* 背景遮罩 - 仅移动端。
          改为常驻 DOM + opacity 过渡：原先是 `isOpen` 条件渲染，
          挂载时直接就是 opacity-100，transition-opacity 根本没有起点，
          实际是瞬间出现一块黑幕 */}
      {isMobile && (
        <div
          className={`fixed inset-0 bg-black/50 z-20 transition-opacity duration-300 ${
            isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
          onClick={() => {
            setIsOpen(false);
            mobileTriggerRef.current?.focus();
          }}
          aria-hidden="true"
        />
      )}

      {/* 桌面端展开按钮 - 收起时显示
          坐标与面板头部里的收起按钮完全对齐，切换时按钮"留在原地"不跳动：
          - 面板 right-20（80px）、头部 p-3（12px）→ 按钮右边缘距屏幕右 92px；
          - 面板 top 80px、头部 p-3（12px）→ 按钮上边缘距屏幕顶 92px；
          - 两者都用 p-1 + 16px 图标，尺寸同为 24×24。
          条件渲染：面板一开始滑入就立即卸载，两者不会交叉淡化 */}
      {!isMobile && isCollapsed && (
        <div className="fixed right-[92px] z-40" style={{ top: '92px' }}>
          <button
            onClick={() => setIsCollapsed(false)}
            className={getGlassStyle("p-1 rounded-md hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors shadow-sm border")}
            title="展开目录"
            aria-label="展开目录"
            aria-expanded={false}
            aria-controls="article-toc"
          >
            <svg 
              className="w-4 h-4" 
              fill="currentColor" 
              viewBox="0 0 20 20"
            >
              <path
                fillRule="evenodd"
                d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z"
                clipRule="evenodd"
              />
            </svg>
          </button>
        </div>
      )}

      {/* 目录侧边栏 */}
      <div
        id="article-toc"
        role={isMobile ? 'dialog' : undefined}
        aria-modal={isMobile && isOpen ? true : undefined}
        aria-label="文章大纲"
        aria-hidden={isMobile ? !isOpen : isCollapsed}
        inert={isMobile ? !isOpen : isCollapsed}
        className={`
          fixed z-30 flex flex-col
          transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]
          ${isMobile ? (
            /* 移动端抽屉：只做位移，滑出屏幕即代表收起 */
            `w-1/2 h-full right-0 ${
              isOpen ? 'translate-x-0' : 'translate-x-full'
            } ${getGlassStyle("border-l shadow-sm")}`
          ) : (
            /* 桌面端侧栏：同样只做位移。
               面板右侧本来留了 80px 间距，平移满宽后完全出屏，
               因此不需要再叠透明度或缩放（叠两个消失效果会显得飘） */
            `w-64 right-20 ${
              isCollapsed ? 'translate-x-full' : 'translate-x-0'
            } ${getGlassStyle("border shadow-sm rounded-lg")}`
          )}
        `}
        style={{ 
          top: isMobile ? '0' : '80px', 
          height: isMobile ? '100vh' : 'calc(100vh - 160px)'
        }}
      >
        {/* 侧边栏头部 */}
        {isMobile ? (
          <div className="flex items-center justify-between p-4 border-b border-border/30">
            <div className="flex items-center gap-2">
              <div className="w-1 h-4 bg-primary rounded-full"></div>
              <h3 className="text-sm font-medium text-foreground">文章大纲</h3>
            </div>
            <button
              onClick={() => {
                setIsOpen(false);
                mobileTriggerRef.current?.focus();
              }}
              aria-label="关闭文章目录"
              className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            >
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                <path
                  fillRule="evenodd"
                  d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between p-3 border-b border-border/30">
            <div className="flex items-center gap-2">
              <div className="w-1 h-3.5 bg-primary rounded-full"></div>
              <h3 className="text-sm font-medium text-foreground">文章大纲</h3>
            </div>
            <button
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
              title={isCollapsed ? '展开目录' : '收起目录'}
              aria-label={isCollapsed ? '展开目录' : '收起目录'}
              aria-expanded={!isCollapsed}
              aria-controls="article-toc"
            >
              <svg 
                className={`w-4 h-4 transition-transform duration-200 ${
                  isCollapsed ? 'rotate-180' : ''
                }`} 
                fill="currentColor" 
                viewBox="0 0 20 20"
              >
                <path
                  fillRule="evenodd"
                  d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
          </div>
        )}

        {/* 目录内容 */}
        <div className="flex-1 overflow-y-auto py-2 scrollbar-hide">
          <nav ref={navRef} className="relative px-2">
            {/* 活跃条：整条列表只用一个元素，activeId 变化时靠 transform 平滑滑动；
                height 与 opacity 一并过渡，首次出现时是"长出来"而不是闪现 */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 w-0.5 rounded-full bg-primary transition-[transform,height,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                height: `${indicator.height}px`,
                transform: `translateY(${indicator.top}px)`,
                opacity: indicator.visible ? 1 : 0,
              }}
            />

            {headings.map((heading) => {
              const isActive = activeId === heading.id;
              const levelIndent = (heading.level - 1) * 12;

              return (
                <button
                  key={heading.id}
                  data-toc-id={heading.id}
                  onClick={() => {
                    scrollToElement(heading.id);
                    if (isMobile) setIsOpen(false);
                  }}
                  className={`
                    w-full text-left px-3 py-2 rounded-xl text-sm transition-all duration-200 relative group cursor-pointer
                    ${isActive
                      ? 'bg-primary/10 text-primary-strong font-medium'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                    }
                    ${heading.level === 1 ? 'font-medium' : ''}
                    ${heading.level === 2 ? 'font-normal' : ''}
                    ${heading.level >= 3 ? 'text-xs' : ''}
                  `}
                  style={{ paddingLeft: `${12 + levelIndent}px` }}
                >
                  {/* 层级点：hover 时放大并染成主色，给指针一个落点反馈 */}
                  {heading.level > 1 && (
                    <span
                      className="absolute w-1 h-1 -translate-y-1/2 bg-border rounded-full group-hover:bg-primary group-hover:scale-150 transition-all duration-200"
                      style={{ left: `${levelIndent}px`, top: '50%' }}
                    />
                  )}

                  <span className="block truncate">
                    {heading.text}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* 底部统计 */}
        <div className="px-4 py-3 border-t border-border/30">
          <div className="text-xs text-muted-foreground flex items-center justify-between">
            <span>共 {headings.length} 个章节</span>
            <div className="flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />
              <span>已同步</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}