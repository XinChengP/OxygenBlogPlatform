/**
 * 浏览器原生 View Transitions API 封装
 *
 * 用途：在不引入任何动画库、不改动 DOM 结构的前提下，
 * 为路由切换与列表重排提供交叉淡化过渡。
 *
 * 设计约束：
 *  1. 渐进增强——不支持 startViewTransition 的浏览器直接执行回调，
 *     行为与改造前完全一致，不做任何降级动画；
 *  2. 尊重 prefers-reduced-motion（与全站 CSS 降级口径一致）；
 *  3. 不包裹容器，因此不会创建新的包含块，
 *     不会影响 position: sticky / fixed 的定位参考（这是 template.tsx 方案的通病）。
 */

/**
 * 带 View Transition 能力的 Document 形状
 *
 * TypeScript 的 lib.dom 在不同版本中对 startViewTransition 的支持并不一致，
 * 这里自行声明最小可用形状，避免因 TS 版本差异导致编译失败。
 */
export type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void | Promise<void>) => {
    finished: Promise<void>;
    ready: Promise<void>;
    updateCallbackDone: Promise<void>;
  };
};

/** 当前浏览器是否支持 View Transitions API */
export function isViewTransitionSupported(): boolean {
  if (typeof document === 'undefined') return false;
  return typeof (document as ViewTransitionDocument).startViewTransition === 'function';
}

/** 当前是否开启了"减少动态效果"偏好 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** 当前环境是否允许播放转场动画（能力 + 用户偏好双重判断） */
export function canUseViewTransition(): boolean {
  return isViewTransitionSupported() && !prefersReducedMotion();
}

/**
 * 用一次 View Transition 包裹 DOM 更新
 *
 * 同步更新（如 setState 触发的列表重排）直接传入回调即可：
 * 浏览器会先截取旧画面，回调执行后截取新画面，然后在两者之间交叉淡化。
 * 不支持或有减少动效偏好时同步执行，调用方无需自己做能力判断。
 */
export function withViewTransition(update: () => void): void {
  if (!canUseViewTransition()) {
    update();
    return;
  }

  const doc = document as ViewTransitionDocument;
  doc.startViewTransition!(async () => {
    update();
    /*
      等待 React 把这次更新提交到 DOM。

      事件处理器里的 setState 是批处理的，回调返回时 DOM 往往仍是旧内容；
      若此时立刻让浏览器截取新快照，新旧两张图会完全一样，
      动画等于什么都没发生。等两帧可以稳定覆盖 React 的提交时机。
    */
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
  });
}
