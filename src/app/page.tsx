import type { Metadata } from 'next';
import HomeHero from '@/components/home/HomeHero';
import { siteUrl } from '@/utils/blogScanner';

/**
 * 首页元数据
 *
 * 根布局刻意不设置全局 canonical（否则会被所有子页面继承成「全站指向首页」），
 * 首页自身此前因此没有任何 canonical。这里补上自指规范地址，
 * 同时保留根布局的标题模板与描述。
 */
export const metadata: Metadata = {
  alternates: {
    canonical: siteUrl('/'),
  },
};

export default function Home() {
  return <HomeHero />;
}
