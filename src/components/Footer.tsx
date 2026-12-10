'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { name, aWord, year, siteLaunchDate } from '@/setting/FooterSetting';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { getAssetPath } from '@/utils/assetUtils';
import { isElectron } from '@/utils/isElectron';

/**
 * 动态加载外部脚本工具函数
 * @param src 脚本地址
 * @returns Promise，加载成功 resolve，失败 reject
 */
function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    // 检查脚本是否已经存在，避免重复加载
    const existingScript = document.querySelector(`script[src="${src}"]`);
    if (existingScript) {
      resolve();
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`加载脚本失败: ${src}`));
    document.body.appendChild(script);
  });
}

/**
 * 底部小鱼特效组件
 * 效果来源：是羊驼吖 博客园
 * 参考：https://www.cnblogs.com/elkyo/
 *
 * 实现说明：
 * 1. 将 fish.js 和 jQuery 下载到本地 public/js 目录
 * 2. 通过 getAssetPath 处理 GitHub Pages 的 basePath
 * 3. 先加载 jQuery，再加载 fish.js，确保依赖关系正确
 * 4. 使用 ref 标记加载状态，避免 React Strict Mode 双重挂载导致重复初始化
 * 5. 移动端默认隐藏，避免影响触控操作
 */
function FlyingFish() {
  const pathname = usePathname();
  // 标记是否已经加载过脚本，防止 Strict Mode 下重复加载
  const isLoadedRef = useRef(false);

  // 页面加载完成后加载小鱼特效脚本（已去除 jQuery 依赖，单脚本即可运行）
  // 依赖 pathname：路由切换（例如从 404 返回）后重新检查并恢复小鱼特效
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // 移动端 / 减少动态效果 / 省流模式直接不加载小鱼脚本：
    // 之前只是 CSS display:none，fish.js 仍会创建 canvas 并常驻 rAF。
    const navigatorWithHints = navigator as Navigator & {
      connection?: { saveData?: boolean };
    };

    // Electron 桌面端跳过所有这些移动端/浏览器端门控，让小鱼特效正常显示
    const skipAllGate =
      !isElectron() && (
        window.matchMedia('(pointer: coarse)').matches ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        navigatorWithHints.connection?.saveData ||
        window.innerWidth < 768
      );
    if (skipAllGate) return;

    // 捕获阶段拦截小鱼容器内部的点击冒泡，避免误触发页面上层的点击行为。
    // 注意：本 effect 依赖 pathname，每次路由切换都会重新执行，
    // 因此必须使用具名函数并在清理函数中解绑，防止监听器无限堆积
    const container = document.getElementById('jsi-flying-fish-container');
    const stopPropagationInCapture = (e: Event) => e.stopPropagation();
    if (container) {
      container.addEventListener('click', stopPropagationInCapture, true);
    }

    // 恢复小鱼特效：
    // 若容器已可见，但画布缺失（未初始化）或尺寸为 0（在隐藏状态下被 resize 重算成 0），
    // 则主动补齐，避免从 404 等隐藏页脚返回后小鱼不显示
    const restoreFish = () => {
      const el = document.getElementById('jsi-flying-fish-container');
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const canvas = el.querySelector('canvas');
      if (!canvas) {
        const renderer = (window as unknown as { RENDERER?: { init?: () => void } }).RENDERER;
        if (renderer && typeof renderer.init === 'function') {
          renderer.init();
        }
      } else if (canvas.width === 0 || canvas.height === 0) {
        // 触发一次 resize，让 fish.js 内部重新按容器尺寸计算画布大小
        window.dispatchEvent(new Event('resize'));
      }
    };

    // 统一清理函数：effect 因路由切换重新执行或组件卸载时解绑监听器，
    // 避免匿名监听器无法移除导致的持续堆积
    const cleanup = () => {
      container?.removeEventListener('click', stopPropagationInCapture, true);
    };

    if (isLoadedRef.current) {
      restoreFish();
      return cleanup;
    }

    const fishPath = getAssetPath('/js/fish.js');
    // /js 静态脚本在部署环境可能被长缓存；加版本号让本次性能改动立即生效
    const fishVersion = '20261020b';
    loadScript(`${fishPath}?v=${fishVersion}`)
      .then(() => {
        isLoadedRef.current = true;
        restoreFish();
        console.log('小鱼特效加载成功');
      })
      .catch((error) => {
        console.error('小鱼特效加载失败:', error);
      });

    // 脚本异步加载期间若组件卸载或路由切换，同样需要执行清理；
    // restoreFish 内部有容器存在性判断，卸载后不会误操作已销毁的 DOM
    return cleanup;
  }, [pathname]);

  return (
    <>
      {/* 小鱼特效容器 - 作为页脚内容的一部分，随页面滚动显示 */}
      <div id="jsi-flying-fish-container" className="jsi-flying-fish-container" />
      {/* 小鱼特效样式 - 响应式适配移动端 */}
      <style jsx>{`
        .jsi-flying-fish-container {
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          z-index: 0;
          overflow: hidden;
          /* 使用主题色的低透明度版本作为绘制颜色，更淡雅 */
          color: color-mix(in srgb, var(--primary) 50%, transparent);
        }
        .jsi-flying-fish-container :global(canvas) {
          width: 100% !important;
          height: 100% !important;
        }
        @media only screen and (max-width: 767px) {
          .jsi-flying-fish-container {
            display: none;
          }
        }
      `}</style>
    </>
  );
}

/**
 * 格式化时间差为天时分秒
 * @param milliseconds 毫秒数
 * @returns 格式化后的时间字符串
 */
function formatTime(milliseconds: number): string {
  const totalSeconds = Math.floor(milliseconds / 1000);
  const days = Math.floor(totalSeconds / (60 * 60 * 24));
  const hours = Math.floor((totalSeconds % (60 * 60 * 24)) / (60 * 60));
  const minutes = Math.floor((totalSeconds % (60 * 60)) / 60);
  const seconds = totalSeconds % 60;

  return `${days}天${hours}时${minutes}分${seconds}秒`;
}

/**
 * 页脚组件 - 性能优化版
 *
 * 优化点：
 * 1. 使用 useMemo 缓存计算结果
 * 2. 优化定时器性能
 * 3. 使用 React.memo 减少不必要的渲染
 *
 * 注意：所有 hooks 必须在条件返回之前调用，遵循 React Hooks 规则
 */
function Footer() {
  const pathname = usePathname();

  // 计算版权年份，格式为 "2025 - 【当前年份】"
  const copyrightYear = useMemo(() => {
    const currentYear = new Date().getFullYear();
    return currentYear === 2025 ? "2025" : `2025 - ${currentYear}`;
  }, []);

  // 网站上线时间 - 使用 useMemo 缓存（时刻定义统一在 FooterSetting）
  const launchDate = useMemo(() => new Date(siteLaunchDate), []);
  const runTimeRef = useRef<HTMLSpanElement>(null);

  // 实时更新运行时间 - 使用 ref 直接操作 DOM，避免 React re-render。
  // 每秒用 setInterval 更新即可，不再用 rAF 每帧检查时间（常驻 60fps 唤醒无意义）。
  useEffect(() => {
    if (pathname.startsWith('/admin')) return;

    const updateRunTime = () => {
      if (document.hidden) return;
      const now = new Date();
      const diff = now.getTime() - launchDate.getTime();
      if (runTimeRef.current) {
        runTimeRef.current.textContent = diff < 0
          ? `距离上线还有 ${formatTime(-diff)}`
          : `已陪你走下去：${formatTime(diff)}`;
      }
    };

    updateRunTime();
    const timer = setInterval(updateRunTime, 1000);

    return () => clearInterval(timer);
  }, [launchDate, pathname]);

  // 后台页面不显示页脚 - 在所有 hooks 调用之后再条件返回
  if (pathname.startsWith('/admin')) {
    return null;
  }

  return (
    <footer className="relative min-h-[300px] flex flex-col justify-end !border-none overflow-hidden">
      {/* 底部小鱼特效 - 作为页脚背景 */}
      <FlyingFish />
      {/* 可读性遮罩：页脚文字全部是白色，但亮色模式的背景图没有暗色覆盖，
          浅色天空上白字对比度不足。这里垫一层深蓝渐变（与天依蓝同色相，
          比纯黑更贴合天空插画的色调），只覆盖页脚下方 50% 高度——
          版权与备案信息集中在底部，上方留给小鱼特效保持通透。
          颜色令牌与渐变定义在 globals.css 的 --footer-scrim / .footer-scrim，
          暗色模式自动换成更深的蓝黑。
          层级位于小鱼（z-0）之上、内容（z-10）之下，且不拦截鼠标事件 */}
      <div
        aria-hidden="true"
        className="absolute inset-0 z-[1] pointer-events-none footer-scrim"
      />
      {/* 内容容器：footer 用 justify-end 让内容贴底，因此内容距底边的距离
          完全由底部 padding 决定。原来 py-8（上下各 32px）内容偏上，
          容易探出页脚底部蓝色水面区域；改为 pt-8 pb-4 后整体下移 16px，
          同时底部仍留 16px 呼吸空间，保证内容完整落在蓝色水面内、不贴边 */}
      <div className="relative z-10 mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-8">
        {/* 两栏布局：两列各占一半（1fr 平分），左右间距实际由列间距决定；
            md:justify-between 在 1fr 平分下不产生额外作用，保留仅为对齐两端语义。
            移动端纵向堆叠沿用 gap-8，桌面端横向间距加大到 gap-x-16（64px），
            避免中等宽度屏幕下左右两栏文字贴得太近 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-x-30 md:justify-between">
          {/* 第一栏：站点信息 */}
          <div className="text-center md:text-left">
            {/* 版权行不是文档章节，用 p 而不是 h3：
                页脚没有 h2，h3 会被读屏/审计工具判为「h1 之后跳级」 */}
            <p className="text-lg text-white drop-shadow-sm mb-2">
              &copy; {copyrightYear} {name}
            </p>
            {aWord && (
              <p className="text-sm text-white/70 italic mb-3">{aWord}</p>
            )}
            <p className="text-xs text-white/60">
              <span ref={runTimeRef} />
            </p>
          </div>

          {/* 第二栏：备案信息 + 链接 */}
          <div className="text-center md:text-right">
            {/* 订阅图标行：底部加 pb-2 + 细分割线，把「订阅入口」与「备案信息」
                在视觉上分成两个区块；pb/mb 由 3 收紧到 2（各 8px），
                让分割线上下的留白对称且总间隔从 24px 缩到 16px，避免两块离得太散 */}
            <div className="flex items-center justify-center md:justify-end gap-3 pb-1 mb-1 border-b border-white/10">
              {/* 订阅更新：RSS / 邮件 / Telegram 的聚合入口页 */}
              <Link
                href="/subscribe/"
                className="text-white/60 hover:text-white transition-colors duration-200"
                title="订阅更新"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="20" height="16" x="2" y="4" rx="2" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                </svg>
              </Link>
              <a
                href="/rss.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="text-white/60 hover:text-white transition-colors duration-200"
                title="RSS 订阅"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 11a9 9 0 0 1 9 9" />
                  <path d="M4 4a16 16 0 0 1 16 16" />
                  <circle cx="5" cy="19" r="1" />
                </svg>
              </a>
              <a
                href="/sitemap.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="text-white/60 hover:text-white transition-colors duration-200"
                title="站点地图"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="7" />
                  <rect x="14" y="3" width="7" height="7" />
                  <rect x="14" y="14" width="7" height="7" />
                  <rect x="3" y="14" width="7" height="7" />
                </svg>
              </a>
            </div>
            {/* 备案信息：不再使用胶囊，回归纯文字，用「亮度 + 字重」分层——
                主备案（工信部）用 white/70 比趣味备案稍亮、并靠 font-medium
                体现字重差异（之前用 white/85 过亮，压回到与趣味备案 /50 相协调的档位）；
                四条趣味备案保持 white/50 的低调亮度（不再继续压淡，
                12px 小字在深蓝遮罩上继续降透明度会低于 WCAG 对比度要求）；
                分隔符由「·」换成更淡的斜线，分组更明确又不抢眼；
                hover 统一过渡到天依蓝，与全站交互色一致 */}
            <div className="flex flex-col gap-1.5">
              {/* 主备案：纯文本不再需要 self-*，拉伸满宽后文字位置
                  由父级的 text-center / md:text-right 控制 */}
              <a
                href="https://beian.miit.gov.cn/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-medium text-white/70 transition-colors duration-200 hover:text-primary"
              >
                津ICP备2025041817号
              </a>
              {/* 趣味备案第一行：萌 / 魔
                  text-xs 必须保留在 <p> 上，让行盒高度与主备案一致，
                  否则会继承 body 字号产生 24px 行盒导致行距不均 */}
              <p className="flex flex-wrap items-center justify-center md:justify-end gap-x-2 gap-y-1.5 text-xs">
                <a
                  href="https://icp.gov.moe/?keyword=20261099"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-white/50 transition-colors duration-200 hover:text-primary"
                >
                  萌ICP备20261099号
                </a>
                <span className="text-white/20" aria-hidden="true">/</span>
                <a
                  href="https://www.moicp.cn/keyword.php?type=魔ICP备2026849076号-1"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-white/50 transition-colors duration-200 hover:text-primary"
                >
                  魔ICP备2026849076号
                </a>
              </p>
              {/* 趣味备案第二行：悦 / 幸 */}
              <p className="flex flex-wrap items-center justify-center md:justify-end gap-x-2 gap-y-1.5 text-xs">
                <a
                  href="https://icp.250gov.cn/2026/1099"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-white/50 transition-colors duration-200 hover:text-primary"
                >
                  悦ICP备20261099号
                </a>
                <span className="text-white/20" aria-hidden="true">/</span>
                <a
                  href="https://icp.felicity.land/id.php?keyword=20261099"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-white/50 transition-colors duration-200 hover:text-primary"
                >
                  幸ICP备20261099号
                </a>
              </p>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

// 使用 React.memo 减少不必要的渲染
export default React.memo(Footer);