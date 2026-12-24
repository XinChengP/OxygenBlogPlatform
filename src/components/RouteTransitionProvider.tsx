'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { getBasePath } from '@/utils/assetUtils';
import { canUseViewTransition, type ViewTransitionDocument } from '@/utils/viewTransition';

/** 导航等待上限：超过后强制放行，避免异常情况下页面停在旧快照上 */
const NAVIGATION_TIMEOUT_MS = 700;

/**
 * 站内路由切换转场
 *
 * 实现方式与取舍：
 *  - App Router 的 router.push 是异步的，startViewTransition 的回调必须等
 *    新页面 DOM 提交后才 resolve，否则浏览器会把旧画面当作"新图"播放，
 *    表现为闪一下。这里用 pathname 变化作为"新页面已提交"的信号，
 *    并加超时兜底。
 *  - 只拦截站点内部的普通左键点击：修饰键（新标签页）、target 非 _self、
 *    下载链接、外链、后台页面一律放行，既尊重浏览器的默认行为，
 *    也与 ExternalLinkGuard 的拦截口径保持一致（它先注册并已 preventDefault
 *    的外链点击，这里直接跳过）。
 *  - 仅 query 变化（如同页筛选）不参与整页转场，避免把局部更新做成整页闪白。
 *  - 不支持的浏览器完全不接管点击，Next.js 原生导航逻辑不变。
 */
export default function RouteTransitionProvider() {
  const router = useRouter();
  const pathname = usePathname();
  // 正在等待新页面提交的转场回调；非空表示有转场正在进行
  const pendingResolveRef = useRef<(() => void) | null>(null);

  // pathname 变化 => 新页面已提交，放行快照交换与动画播放
  useEffect(() => {
    pendingResolveRef.current?.();
    pendingResolveRef.current = null;
  }, [pathname]);

  useEffect(() => {
    if (!canUseViewTransition()) return;

    const doc = document as ViewTransitionDocument;
    const startViewTransition = doc.startViewTransition;
    if (!startViewTransition) return;

    const handleClick = (event: MouseEvent) => {
      // 已被其他逻辑拦截（外链守卫、业务组件自定义处理）或非左键，直接放行
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      // 上一次转场尚未结束时不再叠加，交给浏览器默认导航
      if (pendingResolveRef.current) return;

      // 目标自身（或被点击的最内层元素）声明不参与转场时放行：
      // 例如归档卡片里的标签 <span> 虽然位于 <a> 内，但它自带 click 处理，
      // 捕获阶段若先接管会绕过它的 stopPropagation，导致点击标签直接跳转文章页
      if ((event.target as Element | null)?.closest?.('[data-skip-view-transition]')) return;

      const anchor = (event.target as Element | null)?.closest?.('a[href]');
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;
      // 业务上明确不需要转场的链接可加此标记（加在 <a> 或其内部元素上均可）
      if (anchor.dataset.skipViewTransition !== undefined) return;

      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      // 纯锚点或同页查询参数变化不参与整页转场
      if (url.pathname === window.location.pathname) return;
      // 后台管理是本地开发工具，不需要页面转场
      if (url.pathname.includes('/admin')) return;

      /*
        router.push 期望的是不含 basePath 的应用内路径，
        而 anchor.href 是浏览器绝对地址（GitHub Pages 默认域名模式下含 /仓库名）。
        这里按项目的 getBasePath() 口径剥离，避免出现 /repo/repo/... 的重复前缀。
      */
      const basePath = getBasePath();
      let routePath = url.pathname;
      if (basePath && basePath !== '/' && routePath.startsWith(basePath)) {
        routePath = routePath.slice(basePath.length) || '/';
      }

      event.preventDefault();

      startViewTransition.call(doc, () => new Promise<void>((resolve) => {
        pendingResolveRef.current = resolve;

        // 超时兜底：导航失败或页面未触发 pathname 变化时也要放行
        window.setTimeout(() => {
          if (pendingResolveRef.current === resolve) {
            pendingResolveRef.current = null;
            resolve();
          }
        }, NAVIGATION_TIMEOUT_MS);

        router.push(`${routePath}${url.search}${url.hash}`);
      }));
    };

    // 捕获阶段监听：在 React 的合成事件与 Next.js Link 的导航逻辑之前接管
    document.addEventListener('click', handleClick, true);
    return () => document.removeEventListener('click', handleClick, true);
  }, [router]);

  return null;
}
