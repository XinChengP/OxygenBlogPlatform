'use client';

import React from 'react';
import {
  backgroundImage,
  enableBackground,
  backgroundMode,
} from '@/setting/WebSetting';
import { getAssetPath } from '@/utils/assetUtils';
import { usePathname } from 'next/navigation';

/**
 * 网站背景组件
 *
 * 直接在服务端输出背景层（不再等 hydration），避免首屏背景“弹出”；
 * 暗色遮罩交给 CSS 的 .dark 选择器，无需读取 resolvedTheme。
 *
 * 背景图直接使用原图（<img src>），不再走 srcset 响应式变体：
 * 变体的 80 压缩质量 + 色度抽样会让插画线条发软，原图最清晰。
 */
const BackgroundLayer = () => {
  const pathname = usePathname();

  const fullImagePath = getAssetPath(backgroundImage);

  if (!enableBackground || !backgroundImage || pathname?.startsWith('/admin')) {
    return null;
  }

  // backgroundMode 在 WebSetting 中是字面量联合，直接比较会被 TS 判定为无重叠；
  // 用 String 保留未来改成 contain 时的运行期配置能力。
  const objectFit: React.CSSProperties['objectFit'] =
    String(backgroundMode) === 'contain' ? 'contain' : 'cover';

  /*
    首页把背景图标记为高优先级，React 会据此自动下发 preload，
    它是首页首屏的主体视觉、也是 LCP 候选；其余页面降为 low。
  */
  const isHome = pathname === '/';

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: -50,
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
    >
      <img
        src={fullImagePath}
        alt=""
        fetchPriority={isHome ? 'high' : 'low'}
        decoding="async"
        className="absolute inset-0 w-full h-full"
        style={{ objectFit, objectPosition: 'center center' }}
      />
      {/* 暗色遮罩：由 .dark 类切换，无需 JS 参与 */}
      <div className="absolute inset-0 hidden bg-black/40 dark:block" />
    </div>
  );
};

// 使用 React.memo 减少不必要的渲染
export default React.memo(BackgroundLayer);
