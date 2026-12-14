/**
 * 文章评论数批量查询（Twikoo GET_COMMENTS_COUNT）
 *
 * 【为什么直接调 HTTP 而不是加载 twikoo.min.js】
 * 博客列表页只需要评论数字，不需要渲染评论区。Twikoo 前端 SDK 约 470KB，
 * 为了几个数字加载整个 SDK 不划算；后端原生支持 GET_COMMENTS_COUNT 事件，
 * 一次 POST 即可批量取回全部文章的评论数（见 cloudflare/twikoo 的
 * getCommentsCount 实现），代价只有一个几百字节的 JSON 请求。
 *
 * 【为什么挂在列表页也不影响首屏】
 * 与浏览量（usePostStats）一致：请求在挂载后才发出，失败静默降级，
 * 拿不到数据时角标直接不渲染，不影响任何核心内容。
 */

import { TWIKOO_ENV_ID, isTwikooConfigured } from '@/setting/CommentSetting';
import { blogInteractionPath } from '@/setting/InteractionSetting';

/** 请求超时：统计类接口应快速失败，不能拖慢页面 */
const REQUEST_TIMEOUT_MS = 5000;

/**
 * 单次查询的路径上限。
 *
 * 后端对 urls 数量没有硬限制，但一次塞几百条会让 D1 串行查上百次；
 * 当前博客共 20 余篇，50 的余量足够，超出部分静默截断（角标缺失不影响使用）。
 */
const MAX_URLS = 50;

/**
 * 批量获取文章评论数
 *
 * @param slugs - 文章 slug 列表
 * @returns slug → 评论数映射；Twikoo 未配置、请求失败或数据异常时返回 null
 */
export async function fetchCommentCounts(
  slugs: string[]
): Promise<Record<string, number> | null> {
  // SSR 期间没有 window，统一由客户端 effect 调用
  if (typeof window === 'undefined') return null;
  // 评论区未配置时后端地址为空，直接放弃，不发无意义的请求
  if (!isTwikooConfigured) return null;
  if (slugs.length === 0) return {};

  const picked = slugs.slice(0, MAX_URLS);
  // 评论归属按「路径」匹配（与评论区同口径：/blogs/<slug>/ 带尾斜杠），
  // 这里建立 路径 → slug 的反查表，响应回来后再映射回 slug 供组件使用
  const urlToSlug = new Map(picked.map(slug => [blogInteractionPath(slug), slug]));

  try {
    const response = await fetch(TWIKOO_ENV_ID, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Twikoo 后端协议：POST JSON，event 指定接口，urls 传评论路径数组。
      // includeReply 必须显式传 false：后端会把它直接 bind 进 D1 查询，
      // 缺省为 undefined 时 D1 会抛 D1_TYPE_ERROR（实测踩过），
      // Twikoo 官方 SDK 默认也会带这个字段。
      body: JSON.stringify({
        event: 'GET_COMMENTS_COUNT',
        urls: Array.from(urlToSlug.keys()),
        includeReply: false,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      data?: Array<{ url?: string; count?: number | null }>;
    };
    // 后端出错时返回的是 { code, message } 结构，没有 data 数组，按失败处理
    if (!Array.isArray(payload.data)) return null;

    const counts: Record<string, number> = {};
    for (const item of payload.data) {
      if (!item?.url) continue;
      const slug = urlToSlug.get(item.url);
      // count 为 null 表示该路径从未有人评论，归一化为 0
      if (slug) counts[slug] = item.count ?? 0;
    }
    return counts;
  } catch {
    // 网络失败 / 超时 / 跨域被拦：静默降级，角标不显示
    return null;
  }
}
