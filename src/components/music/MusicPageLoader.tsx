'use client';

/**
 * /music 路由的客户端加载器
 *
 * Howler 只能在浏览器运行，音乐馆整页通过 dynamic(ssr:false) 挂载：
 * 静态导出时服务端只输出骨架屏，水合后再读取歌单与播放器状态。
 */

import dynamic from 'next/dynamic';

import { useBackgroundStyle } from '@/hooks/useBackgroundStyle';

function MusicPageSkeleton() {
  const { containerStyle } = useBackgroundStyle('music');

  return (
    <main
      className={`min-h-screen transition-colors duration-300 ${containerStyle.className}`}
      style={containerStyle.style}
      aria-busy="true"
      aria-label="音乐馆加载中"
    >
      <div className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <div className="flex flex-col items-center pt-6">
          <div className="h-10 w-40 animate-pulse rounded-xl bg-muted" />
          <div className="mt-3 h-4 w-64 animate-pulse rounded-full bg-muted/70" />
        </div>

        <div className="mt-8 flex flex-wrap justify-center gap-2">
          {Array.from({ length: 4 }, (_, index) => (
            <div
              key={index}
              className="h-7 w-28 animate-pulse rounded-full bg-muted/70"
            />
          ))}
        </div>

        <div className="mt-8 h-[320px] animate-pulse rounded-2xl border border-border/60 bg-card/50" />

        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, index) => (
            <div
              key={index}
              className="rounded-xl border border-border/60 bg-card/50 p-2"
            >
              <div className="aspect-square animate-pulse rounded-lg bg-muted" />
              <div className="mt-2 h-3.5 w-3/4 animate-pulse rounded-full bg-muted" />
              <div className="mt-2 h-3 w-1/2 animate-pulse rounded-full bg-muted/70" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

const MusicPageClient = dynamic(
  () => import('@/components/music/MusicPageClient'),
  {
    ssr: false,
    loading: () => <MusicPageSkeleton />,
  }
);

export default function MusicPageLoader() {
  return <MusicPageClient />;
}
