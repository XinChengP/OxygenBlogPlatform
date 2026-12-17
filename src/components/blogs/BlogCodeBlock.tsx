'use client';

import { useEffect, useState, type ComponentType } from 'react';

/**
 * 博客正文代码块包装组件
 *
 * 代码高亮器（react-syntax-highlighter + Prism 语言包）约 127KB，
 * 而全站 23 篇文章里只有 2 篇含带语言标记的围栏代码块。
 * 这里在客户端按需加载高亮器：只有真正渲染到代码块的文章才会加载它，
 * 其余文章页不再为此付出带宽。
 *
 * 服务端/加载完成前直接输出纯文本 <pre>，保证：
 * - 静态 HTML 里保留完整代码正文（SEO 与无 JS 环境可读）
 * - 首屏布局与最终高亮版本高度接近，减少水合后的跳动
 *
 * 注：不要在服务端组件里直接 dynamic 这个组件——
 * 那样拆出的 chunk 会被打进路由的预载清单，所有文章页仍会一起下载。
 */
interface BlogCodeBlockProps {
  code: string;
  language: string;
  displayName: string;
  highlightLines?: number[];
}

type CodeBlockComponent = ComponentType<BlogCodeBlockProps>;

export default function BlogCodeBlock({
  code,
  language,
  displayName,
  highlightLines,
}: BlogCodeBlockProps) {
  const [Highlighter, setHighlighter] = useState<CodeBlockComponent | null>(null);

  useEffect(() => {
    let cancelled = false;
    import('./ThemeAwareCodeBlock')
      .then((mod) => {
        if (!cancelled) setHighlighter(() => mod.default);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (Highlighter) {
    return (
      <Highlighter
        code={code}
        language={language}
        displayName={displayName}
        highlightLines={highlightLines}
      />
    );
  }

  // 服务端渲染与加载中的纯文本版本
  return (
    <div className="relative my-6 rounded-2xl overflow-hidden shadow-lg border border-border/30">
      <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-card/90 to-card/70 backdrop-blur-md px-4 py-3 text-sm border-b border-border/30">
        <span className="font-medium text-foreground/80">{displayName}</span>
      </div>
      <pre className="overflow-x-auto p-4 text-sm font-mono leading-relaxed text-foreground/90">
        <code>{code}</code>
      </pre>
    </div>
  );
}
