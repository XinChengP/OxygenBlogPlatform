'use client';

/**
 * 批量文章评论数 Hook（博客列表页）
 *
 * 与 usePostStats 同构：一次请求拿全列表的评论数，供卡片角标复用；
 * 接口不可用时返回空对象，UI 自动隐藏对应角标。
 */

import { useEffect, useState } from 'react';

import { fetchCommentCounts } from '@/utils/commentCounts';

export type CommentCountsMap = Record<string, number>;

export function useCommentCounts(slugs: string[]): CommentCountsMap {
  const [counts, setCounts] = useState<CommentCountsMap>({});

  // slugs 数组每次渲染都是新引用，用拼接串做依赖避免重复请求
  const countsKey = slugs.join(',');

  useEffect(() => {
    if (!countsKey) return;
    let cancelled = false;
    fetchCommentCounts(countsKey.split(',')).then(data => {
      if (data && !cancelled) setCounts(data);
    });
    return () => {
      cancelled = true;
    };
  }, [countsKey]);

  return counts;
}
