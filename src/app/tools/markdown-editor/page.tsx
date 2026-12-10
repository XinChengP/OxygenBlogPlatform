'use client';

import dynamic from 'next/dynamic';
import { useBackgroundStyle } from '@/hooks/useBackgroundStyle';
import { motion } from 'framer-motion';
import { useTheme } from 'next-themes';
import { useState, useEffect } from 'react';
import BackgroundLayer from '@/components/BackgroundLayer';
import PageHeader from '@/components/ui/PageHeader';
import { trackToolView } from '@/components/Analytics';
import { Sparkles } from 'lucide-react';



const MarkdownEditor = dynamic(() => import('@/components/tools/MarkdownEditor'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center min-h-screen">
      <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div>
    </div>
  )
});

const testContent = ``;

export default function MarkdownEditorPage() {
  const { resolvedTheme } = useTheme();
  const { containerStyle } = useBackgroundStyle('tools');
  const [mounted, setMounted] = useState(false);

  // 确保组件已挂载
  useEffect(() => {
    setMounted(true);
  }, []);

  // Markdown 编辑器页面浏览统计 - 在组件挂载时上报
  useEffect(() => {
    if (mounted) {
      // 延迟上报，确保 SDK 已加载
      const timer = setTimeout(() => {
        trackToolView('Markdown 编辑器', '文本工具');
      }, 1000);
      
      return () => clearTimeout(timer);
    }
  }, [mounted]);

  /*
    这里刻意不再用 `if (!mounted) return null` 阻断整页渲染。
    原来的写法会让服务端输出的 HTML 完全为空，
    搜索引擎只能看到一个加载转圈，判定为"关键内容藏在客户端渲染之后"
    （Bing 站长准则第 8 条），工具页因此长期无法被收录。
    现在页面标题、描述与下方的功能说明都会进入静态 HTML，
    只有真正依赖浏览器 API 的编辑器主体仍保持动态加载。
  */

  const isDark = resolvedTheme === 'dark';

  return (
    <main 
      className={`min-h-screen transition-colors duration-300 ${isDark ? 'dark' : ''} ${containerStyle.className}`}
      style={containerStyle.style}
    >
      {/* 背景层 */}
      <BackgroundLayer />
      
      {/* 主要内容 */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        {/* 页面标题 */}
        <PageHeader
          title="Markdown 编辑器"
          description="功能强大的 Markdown 编辑器，支持实时预览和代码高亮"
          size="lg"
          className="mb-12"
        />
        
        {/* 编辑器主体 - 毛玻璃效果 */}
        <motion.div 
          className="backdrop-blur-md bg-card/90 border-border shadow-lg supports-[backdrop-filter]:bg-card/75 rounded-lg border mb-8"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.2 }}
        >
          <MarkdownEditor 
            initialContent={testContent}
            height="600px"
            blogMode={true}
          />
        </motion.div>
        
        {/* 功能说明 - 毛玻璃卡片 */}
        <motion.div 
          className="backdrop-blur-md bg-card/90 border-border shadow-lg supports-[backdrop-filter]:bg-card/75 rounded-lg border p-6"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.3 }}
        >
          <h2 className={`flex items-center gap-2 text-2xl font-semibold mb-4 ${isDark ? 'text-white' : 'text-gray-900'}`}>
            <Sparkles className="h-6 w-6 text-primary" strokeWidth={1.8} aria-hidden="true" />
            功能特性
          </h2>
          <div className="grid md:grid-cols-2 gap-6">
            <div>
              <h3 className={`text-lg font-medium mb-2 ${isDark ? 'text-gray-200' : 'text-gray-800'}`}>
                支持的编程语言
              </h3>
              <ul className={`space-y-1 ${isDark ? 'text-gray-300' : 'text-gray-600'}`}>
                <li>• JavaScript / TypeScript</li>
                <li>• Python</li>
                <li>• CSS / HTML</li>
                <li>• Java / C++</li>
              </ul>
            </div>
            <div>
              <h3 className={`text-lg font-medium mb-2 ${isDark ? 'text-gray-200' : 'text-gray-800'}`}>
                核心功能
              </h3>
              <ul className={`space-y-1 ${isDark ? 'text-gray-300' : 'text-gray-600'}`}>
                <li>• 语法高亮显示</li>
                <li>• 语言标签显示</li>
                <li>• 一键复制代码</li>
                <li>• 深色/浅色主题适配</li>
              </ul>
            </div>
          </div>
        </motion.div>
      </div>
      
      
    </main>
  );
}