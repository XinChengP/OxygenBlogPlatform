'use client';

import React, { Suspense, lazy, useEffect, useRef } from 'react';
import { useBlogArticleAssets } from '@/components/blogs/BlogArticleContext';

type MarkdownIframeProps = React.ComponentPropsWithoutRef<'iframe'> & {
  node?: unknown;
  allowfullscreen?: boolean | string;
};

// 懒加载 BilibiliIframe 组件
const BilibiliIframe = lazy(() => import('@/components/BilibiliIframe'));

/** B 站视频元信息（标题 / UP 主 / 时长秒），按 bvid 登记，用于封面展示。 */
const BILIBILI_META: Record<string, { title: string; up: string; duration: number }> = {
  BV1uzBqYxEWv: { title: '【洛天依/星尘】沸雪煮相思 [戏腔][原创曲]', up: 'Newbiao好梦一场', duration: 199 },
  BV1q1q6BeExk: { title: '【洛天依v3 cover】笨鸥', up: '第233号滑稽', duration: 282 },
  BV1stjJz9Ehw: { title: '【洛天依原创】笨鸥【应答组】', up: '純白', duration: 282 },
  BV1D142147io: { title: '《未命名.docx》【洛天依原创】', up: '星葵', duration: 214 },
  BV1uYmfYGE4o: { title: '【洛天依原创】星球卑', up: '丨闹闹丶丨', duration: 198 },
  BV1Z64y1F7o5: { title: '【洛天依原创】你总要有些', up: '初繁言', duration: 279 },
};

function getBilibiliMeta(src: string) {
  const match = src.match(/[?&]bvid=([^&]+)/);
  return match ? BILIBILI_META[decodeURIComponent(match[1])] : undefined;
}

/**
 * 博客正文内嵌 iframe（客户端交互件）
 *
 * 正文由服务端构建期渲染，普通 iframe 的 HTML 会直接进入静态产物；
 * ref 注册与 B 站播放器的懒加载属于客户端行为，集中在本组件内。
 */
export default function BlogArticleIframe({
  src,
  allowfullscreen,
  node,
  ...props
}: MarkdownIframeProps) {
  // node 为 react-markdown 注入的 hast 节点引用，解构弃置避免泄漏进 DOM 属性
  const { iframeRefs } = useBlogArticleAssets();
  const localIframeRef = useRef<HTMLIFrameElement | null>(null);

  // 挂载时登记 iframe，卸载时从共享数组移除，避免重复渲染导致数组膨胀
  useEffect(() => {
    const element = localIframeRef.current;
    if (!element) return;
    const refs = iframeRefs.current;
    if (!refs.includes(element)) refs.push(element);
    return () => {
      const index = refs.indexOf(element);
      if (index >= 0) refs.splice(index, 1);
    };
  }, [iframeRefs]);

  // rehype 对无值属性（如 Markdown 中的 `allowfullscreen`）解析为空字符串，
  // 只要属性存在即视为允许全屏，避免移动端全屏能力被误关。
  const shouldAllowFullScreen =
    allowfullscreen === true ||
    allowfullscreen === '' ||
    allowfullscreen === 'true' ||
    allowfullscreen === 'allowfullscreen';

  // B站视频特殊处理 - 使用专用组件处理
  const isBilibiliVideo = src?.includes('player.bilibili.com');

  if (isBilibiliVideo && src) {
    return (
      <Suspense fallback={
        <div className="my-8 rounded-xl overflow-hidden shadow-lg bg-muted flex items-center justify-center h-64 md:h-96">
          <div className="text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-2"></div>
            <p className="text-muted-foreground">B站视频加载中...</p>
          </div>
        </div>
      }>
        <BilibiliIframe
          src={src}
          allowFullScreen={shouldAllowFullScreen}
          meta={getBilibiliMeta(src)}
        />
      </Suspense>
    );
  }

  // 普通iframe处理
  return (
    <div className="my-8 rounded-xl overflow-hidden shadow-lg">
      <iframe
        src={src}
        {...(shouldAllowFullScreen ? { allowFullScreen: true } : {})}
        {...props}
        className="w-full h-64 md:h-96 border-0"
        // 添加ref来跟踪iframe元素
        ref={localIframeRef}
      />
    </div>
  );
}
