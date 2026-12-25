'use client';

import { useEffect } from 'react';
import { motion } from 'framer-motion';
import PageHeader from '@/components/ui/PageHeader';
import { useBackgroundStyle } from '@/hooks/useBackgroundStyle';
import { trackToolView } from '@/components/Analytics';
import { MOTION_DISTANCE, MOTION_DURATION, MOTION_EASE } from '@/utils/motion';
import DailySongCard from '@/components/tools/daily-song/DailySongCard';

/**
 * 今日歌签工具页
 *
 * 页面标题与功能简介直接输出到静态 HTML，抽签状态与音频播放由客户端组件运行。
 */
export default function DailySongPage() {
  const { containerStyle } = useBackgroundStyle('tools');

  useEffect(() => {
    const timer = setTimeout(() => {
      trackToolView('今日歌签', '趣味互动');
    }, 1000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <main
      className={`min-h-screen transition-colors duration-300 ${containerStyle.className}`}
      style={containerStyle.style}
    >
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <PageHeader
          title="今日歌签"
          description="每天启封一支天依歌签，抽一首今日宜听的歌"
          size="lg"
          className="mb-8"
        />

        <motion.div
          initial={{ opacity: 0, y: MOTION_DISTANCE }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: MOTION_DURATION, ease: MOTION_EASE, delay: 0.15 }}
        >
          <DailySongCard />
        </motion.div>
      </div>
    </main>
  );
}
