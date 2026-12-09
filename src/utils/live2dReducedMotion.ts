'use client';

import { isElectron } from './isElectron';

/**
 * Live2D 的「减少动态效果」适配
 *
 * 【为什么有这个文件】
 * Windows 关闭「动画效果」后，Chrome / Edge 会上报
 * `prefers-reduced-motion: reduce`。此前 Live2DDynamicLoader 遇到这个信号
 * 直接不加载看板娘，结果整站都看不到天依——这属于误伤：用户只是不想看
 * 动画，不等于不想看看板娘。
 *
 * 现在的策略是「照常加载，只关掉附加动效」：
 *   - 气泡、按钮的 CSS 过渡与动画 → 见 src/app/live2d.css 的
 *     `html.live2d-reduced-motion` 规则；
 *   - 模型自发的空闲动作（呼吸、打瞌睡）→ 见本文件的 applyReducedMotionToLive2D；
 *   - 用户主动点击触发的动作（tap_body / flick_head）保留，看板娘仍有反馈。
 *
 * 【为什么 Electron 例外】
 * Electron 桌面端会继承 Windows 的同一系统设置，但那条继承是误判
 * （详见 isElectron 的注释），所以桌面端一律按「未开启」处理，保持既有表现。
 */

/** 空闲动作优先级：PRIORITY_IDLE = 1，PRIORITY_SLEEPY = 2 */
const IDLE_PRIORITIES = [1, 2];

let patched = false;

/**
 * 当前是否处于「减少动态效果」模式（Electron 恒为 false）
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  if (isElectron()) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * 拦截 live2d.js 的空闲动作（呼吸、打瞌睡）
 *
 * 【拦截点怎么选出来的】
 * live2d.js 把模型实例藏在闭包里，只把 MotionQueueManager 构造函数挂到 window 上。
 * 模型的 startMotion(group, index, priority) 最终都会走到
 * `mainMotionManager.startMotionPrio(motion, priority)`，而 startMotionPrio
 * 会先把优先级写进 `this.currentPriority`，再调用继承自基类的 `startMotion`。
 * 因此在基类的 startMotion 里读 currentPriority，就能区分
 * 「模型自己动」（1 / 2）和「用户点击触发」（3 / 4）。
 *
 * 【为什么安全】
 * 返回 -1 与库内 `if (null == t) return -1` 的既有「无动作」分支一致，
 * 调用方并不依赖返回值，渲染循环不受影响；表达式管理器直接调用
 * startMotion（currentPriority 为 null），也不会被这条规则拦下。
 *
 * 幂等：重复调用只装一次补丁。装补丁本身不改变行为，
 * 是否生效由每次调用时的 prefersReducedMotion() 决定，
 * 因此系统设置在运行中变化也能立即响应。
 */
export function applyReducedMotionToLive2D(): void {
  if (patched || typeof window === 'undefined') return;

  const manager = (window as any).MotionQueueManager;
  const original = manager?.prototype?.startMotion;
  if (typeof original !== 'function') return;

  manager.prototype.startMotion = function (this: any, ...args: unknown[]) {
    if (IDLE_PRIORITIES.includes(this?.currentPriority) && prefersReducedMotion()) {
      return -1;
    }
    return original.apply(this, args);
  };
  patched = true;
}
