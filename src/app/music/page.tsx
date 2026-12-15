import type { Metadata } from 'next';

import MusicPageLoader from '@/components/music/MusicPageLoader';
import { siteUrl } from '@/utils/blogScanner';

/**
 * 音乐馆页面 SEO 元数据
 *
 * 页面本身是纯客户端播放器（Howler 依赖浏览器），
 * 但标题、描述与预览信息仍由静态导出写入 HTML，方便搜索引擎与分享卡片识别。
 */
export const metadata: Metadata = {
  alternates: {
    canonical: siteUrl('/music/'),
  },
  title: '音乐馆',
  description:
    '洛天依主题音乐馆：本地精选曲目、网易云在线歌单、滚动歌词与播放历史，支持搜索、随机播放和全站悬浮播放器。',
  keywords: [
    '音乐馆',
    '洛天依',
    '音乐播放器',
    '歌单',
    '歌词',
    'VOCALOID',
    '心想事成',
  ],
  openGraph: {
    title: '音乐馆 | 心想事成的个人博客',
    description: '天依的歌声与歌单，陪你慢慢逛。支持精选曲目、在线歌单与滚动歌词。',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: '音乐馆 | 心想事成的个人博客',
    description: '天依的歌声与歌单，陪你慢慢逛。支持精选曲目、在线歌单与滚动歌词。',
  },
};

export default function MusicPage() {
  return <MusicPageLoader />;
}
