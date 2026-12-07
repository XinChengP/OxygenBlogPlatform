'use client';

import React from 'react';
import { motion } from 'framer-motion';
import PageHeader from '@/components/ui/PageHeader';
import RelatedLinks from '@/components/RelatedLinks';
import { useBackgroundStyle } from '@/hooks/useBackgroundStyle';

export default function LinksPage() {
  const { containerStyle } = useBackgroundStyle('about');

  /*
    正文直接服务端渲染：相关链接是构建期常量，
    原先的 mounted 门控只会让静态 HTML 变成空骨架，对 SEO 没有收益。
  */
  return (
    <div className={containerStyle.className} style={containerStyle.style}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        <PageHeader
          title="相关链接"
          description="本站参考借鉴的资源ovo"
          size="lg"
          className="mb-12"
          gradientStyle="primary"
          showDivider
        />

        <motion.main
          initial={false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.15 }}
        >
          <RelatedLinks />
        </motion.main>
      </div>
    </div>
  );
}
