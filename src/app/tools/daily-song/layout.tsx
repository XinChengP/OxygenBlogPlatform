import type { Metadata } from 'next';
import { siteUrl } from '@/utils/blogScanner';

/**
 * 今日歌签页面 SEO 元数据（由独立 server layout 提供，与工具区其它子页一致）
 */
export const metadata: Metadata = {
  alternates: {
    canonical: siteUrl('/tools/daily-song/'),
  },
  title: {
    absolute: '今日歌签 | 心想事成的个人博客',
  },
  description:
    '每天启封一支洛天依专属歌签：抽一首今日宜听的天依歌曲，附专属签语、今日宜与今日忌，一键调用站内播放器听歌，抽中大吉还有看板娘烟花彩蛋。',
  keywords: [
    '洛天依',
    '今日歌签',
    '每日抽签',
    '天依歌曲',
    'VOCALOID',
    '每日运势',
    '心想事成',
  ],
  openGraph: {
    title: '今日歌签 | 心想事成的个人博客',
    description: '每天一支天依歌签，抽一首今日宜听的歌。',
    type: 'website',
  },
};

export default function DailySongLayout({ children }: { children: React.ReactNode }) {
  return children;
}
