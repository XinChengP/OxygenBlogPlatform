/**
 * OxygenBlog 随机图 API Worker
 *
 * 职责：从画廊图床清单里按范围随机抽一张图，对外提供独立链接。
 *
 * 设计约定（与 cloudflare/interactions 同一套习惯）：
 *   - 生产环境通过图床同域名路由 img.xinchengp.cn/random/* 接入
 *     （/thumbs/*、/large/* 已用同样的"同 hostname 更具体路由"模式分片），
 *     随机图链接与图片地址同域，前端/访客无需额外 CORS 配置。
 *   - 数据源是图床的 manifest.json（https://img.xinchengp.cn/manifest.json），
 *     由 gallery-assets Worker 在每次 push 图片后重建，上游自带 2 分钟边缘缓存；
 *     本 Worker 再用 Cache API 加一层 60s TTL 兜底，避免高频请求打穿到源。
 *   - 无存储、无绑定、无密钥：纯只读转发 + 随机选取。
 *
 * 接口形态：
 *   GET /random/{scope}          → 302 重定向到随机一张原图
 *   GET /random/{scope}?size=…   → 302 到指定尺寸变体（large / thumb）
 *   GET /random/{scope}?seed=…   → 确定性模式：同 seed 每次抽到同一张图
 *   GET /random/{scope}?format=json → 返回完整条目 JSON
 *
 * scope 即图库文件夹（见 SCOPES 表），不带 scope 为全库随机。
 */

/** 图床基地址与原图清单地址（与 src/utils/galleryShared.ts 的 R2_IMAGE_BASE 保持一致） */
const IMAGE_BASE = 'https://img.xinchengp.cn/';
const MANIFEST_URL = 'https://img.xinchengp.cn/manifest.json';

/** manifest 在 Cache API 里的兜底缓存时长（秒）；上游 Workers 本身还有 2 分钟边缘缓存 */
const MANIFEST_CACHE_TTL = 60;

/**
 * scope 注册表：slug（URL 里用）+ 别名（中英文都认）→ 图库路径前缀。
 *
 * prefixes 为 null 表示全库（LTYpicture/ 下所有图，排除 temporary/ 中转目录）。
 * 路径与图床仓库「洛佬の美图」的目录约定一致，新增文件夹时在这里加一行即可。
 */
const SCOPES = [
  // ========== 全库 ==========
  {
    slug: 'all',
    aliases: ['全部', '随机', 'all'],
    prefixes: null,
    label: '全库',
  },

  // ========== 美图（wallpapers&illustration）==========
  {
    slug: 'wallpapers',
    aliases: ['美图', '壁纸插画', 'wallpapers'],
    prefixes: ['LTYpicture/wallpapers&illustration/'],
    label: '美图汇总',
  },
  {
    slug: 'heng',
    aliases: ['横屏', '横'],
    prefixes: ['LTYpicture/wallpapers&illustration/heng/'],
    label: '横屏壁纸',
  },
  {
    slug: 'shu',
    aliases: ['竖屏', '竖'],
    prefixes: ['LTYpicture/wallpapers&illustration/shu/'],
    label: '竖屏壁纸',
  },
  {
    slug: 'avatar',
    aliases: ['头像', '方图'],
    prefixes: ['LTYpicture/wallpapers&illustration/avatar/'],
    label: '头像',
  },

  // ========== 表情包（emoticon）==========
  {
    slug: 'emoticon',
    aliases: ['表情包', '表情'],
    prefixes: ['LTYpicture/emoticon/'],
    label: '表情包汇总',
  },
  {
    slug: 'zi-series',
    aliases: ['zi_series', 'zi', 'Zi系列'],
    prefixes: ['LTYpicture/emoticon/Zi_Series/'],
    label: 'Zi系列',
  },
  {
    slug: 'pilang',
    aliases: ['辟浪'],
    prefixes: ['LTYpicture/emoticon/辟浪/'],
    label: '辟浪',
  },
  {
    slug: 'liuguang',
    aliases: ['流光'],
    prefixes: ['LTYpicture/emoticon/流光/'],
    label: '流光',
  },
];

/** slug/别名 → scope 配置（键统一小写，中文别名不受大小写影响） */
const SCOPE_INDEX = new Map();
for (const scope of SCOPES) {
  SCOPE_INDEX.set(scope.slug, scope);
  for (const alias of scope.aliases) {
    SCOPE_INDEX.set(alias.toLowerCase(), scope);
  }
}

/** 所有合法 scope 的展示名，404 时回给调用方 */
const SCOPE_HELP = SCOPES.map(s => `/${s.slug}`).join('、');

/** 损坏字符（U+FFFD）：清单若被写坏，含它的条目直接跳过，宁可少抽也不返回 404 链接 */
const BROKEN_CHAR = '\uFFFD';

/**
 * 拉取图库清单（带 Cache API 兜底缓存）
 *
 * @returns {Promise<Array>} manifest.images 数组
 */
async function fetchManifest() {
  const cache = caches.default;
  // 缓存键用一个不会与真实请求冲突的内部地址
  const cacheKey = new Request('https://cache.random-image.internal/manifest.json');

  const cached = await cache.match(cacheKey);
  if (cached) {
    // 缓存里存的是完整清单对象，与未命中路径一样取出 images 数组再返回
    const data = await cached.json();
    const images = Array.isArray(data) ? data : data.images;
    if (Array.isArray(images) && images.length > 0) return images;
    // 缓存内容异常时不直接报错，作废缓存后重新拉源
    await cache.delete(cacheKey);
  }

  const response = await fetch(MANIFEST_URL, {
    cf: { cacheTtl: MANIFEST_CACHE_TTL },
  });
  if (!response.ok) {
    throw new Error(`manifest 请求失败：HTTP ${response.status}`);
  }

  const data = await response.json();
  const images = Array.isArray(data) ? data : data.images;
  if (!Array.isArray(images) || images.length === 0) {
    throw new Error('manifest 为空或结构异常');
  }

  // 写回缓存：重新包一个带 max-age 的响应（Cache API 不保存 cf.cacheTtl）
  const toCache = new Response(JSON.stringify(data), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': `max-age=${MANIFEST_CACHE_TTL}`,
    },
  });
  // put 必须消费响应体，这里不 await 也可以，但 await 保证写缓存失败不影响本次请求
  await cache.put(cacheKey, toCache);

  return images;
}

/**
 * 按 scope 过滤出候选图片
 *
 * @param {Array} images manifest.images
 * @param {object|null} scope SCOPES 里的一项；null 表示全库
 */
function filterByScope(images, scope) {
  const result = [];
  for (const image of images) {
    const path = image.path;
    if (typeof path !== 'string' || path.includes(BROKEN_CHAR)) continue;
    if (!path.startsWith('LTYpicture/')) continue;

    if (scope && scope.prefixes) {
      // 文件夹 scope：前缀匹配（如 LTYpicture/wallpapers&illustration/heng/）
      if (!scope.prefixes.some(prefix => path.startsWith(prefix))) continue;
    } else {
      // 全库：排除 temporary/ 中转目录（未分类原图，可能是重复/待整理素材）
      if (path.includes('/temporary/')) continue;
    }

    result.push(image);
  }
  return result;
}

/**
 * 随机抽一张：crypto.getRandomValues 取无偏索引
 *
 * @param {Array} images 候选列表（非空）
 */
function pickRandom(images) {
  if (images.length === 1) return images[0];
  const index = crypto.getRandomValues(new Uint32Array(1))[0] % images.length;
  return images[index];
}

/** FNV-1a 32 位哈希：实现简单、分布均匀、跨请求稳定 */
function fnv1a(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * 按 seed 确定性选图（最高随机权重 / rendezvous hashing）。
 *
 * 对每个候选图片算 hash(seed + path)，取分数最大的那张。
 * 相比「hash(seed) % 列表长度」的取模法，HRW 不依赖清单的数组顺序与长度：
 * 图库增删图片（清单重建、顺序变化）时，同一 seed 仍稳定命中同一张图
 * （除非被命中的那张图本身被删除），多尺寸请求也因此始终指向同一张图。
 */
function pickBySeed(images, seed) {
  let best = images[0];
  let bestScore = -1;
  for (const image of images) {
    const score = fnv1a(seed + ':' + image.path);
    if (score > bestScore) {
      bestScore = score;
      best = image;
    }
  }
  return best;
}

/**
 * 拼绝对 URL：清单里的 path/thumb/large 都是相对路径。
 *
 * 逐段 encodeURIComponent：目录名含 `&`（wallpapers&illustration）时，
 * 图床边缘会 307 重定向到 %26 编码版；这里直接编好，省掉一次跳转。
 * 中文目录（辟浪/流光）同理编成 %XX 形式。
 */
function absoluteUrl(relativePath) {
  if (!relativePath) return null;
  const encoded = relativePath.split('/').map(seg => encodeURIComponent(seg)).join('/');
  return IMAGE_BASE + encoded;
}

/**
 * 把清单条目转成对外 JSON 结构
 *
 * @param {object} image manifest 条目
 * @param {object} scope 命中的 scope 配置
 */
function toPublicEntry(image, scope) {
  return {
    scope: scope.slug,
    scopeLabel: scope.label,
    path: image.path,
    src: absoluteUrl(image.path),
    large: absoluteUrl(image.large),
    thumb: absoluteUrl(image.thumb),
    animatedThumb: absoluteUrl(image.animThumb),
    animated: Boolean(image.animated),
    width: image.width ?? null,
    height: image.height ?? null,
    size: image.size ?? null,
  };
}

/**
 * 统一响应构造：所有响应都带 no-store（每次访问都要重新随机）与开放 CORS
 * （方便外部站点 fetch JSON；嵌 <img> 本身不需要 CORS，但保持简单一致）
 */
function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
    },
  });
}

/** 302 重定向到图片地址：链接直接打开就是图，也能当 <img src> 用 */
function redirectResponse(url) {
  return new Response(null, {
    status: 302,
    headers: {
      location: url,
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
    },
  });
}

/**
 * 解析请求路径里的 scope 段
 *
 * 生产环境经路由接入时 pathname 形如 /random/heng（或裸 /random）；
 * 本地 wrangler dev 直连时可能带也可能不带 /random 前缀，两种都兼容。
 *
 * @returns {{ scope: object|null, error: string|null }}
 *   scope 为 null 且 error 为 null → 全库（未指定 scope）
 *   error 非空 → 无法识别
 */
function parseScope(pathname) {
  let rest = pathname;
  // 剥掉可能的 /random 前缀（兼容线上路由与本地直连两种形态）
  if (rest === '/random' || rest === '/random/') {
    rest = '/';
  } else if (rest.startsWith('/random/')) {
    rest = rest.slice('/random'.length);
  }

  // 去掉首尾斜杠后按 / 分段；只支持单段 scope
  const segments = rest.split('/').filter(Boolean);
  if (segments.length === 0) {
    return { scope: null, error: null };
  }
  if (segments.length > 1) {
    return { scope: null, error: `不支持多级路径：${rest}（scope 只有一级，如 /heng、/emoticon）` };
  }

  let key;
  try {
    key = decodeURIComponent(segments[0]).toLowerCase();
  } catch {
    return { scope: null, error: `无法解析的 scope：${segments[0]}` };
  }

  const scope = SCOPE_INDEX.get(key);
  if (!scope) {
    return { scope: null, error: `未知的 scope：${segments[0]}。可用：${SCOPE_HELP}` };
  }
  return { scope, error: null };
}

export default {
  async fetch(request) {
    const url = new URL(request.url);

    // CORS 预检：允许任意来源 fetch JSON（302 嵌图不需要预检，这里只是 courtesy）
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET, OPTIONS',
          'access-control-allow-headers': '*',
          'access-control-max-age': '86400',
        },
      });
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return jsonResponse({ error: 'method_not_allowed', message: '只支持 GET' }, 405);
    }

    // 1. 解析 scope
    const { scope, error } = parseScope(url.pathname);
    if (error) {
      return jsonResponse({ error: 'unknown_scope', message: error }, 404);
    }

    // 2. 拉清单并按范围过滤
    let images;
    try {
      images = await fetchManifest();
    } catch (err) {
      return jsonResponse(
        { error: 'manifest_unavailable', message: `图库清单暂时不可用：${err.message}` },
        502,
      );
    }

    const candidates = filterByScope(images, scope);
    if (candidates.length === 0) {
      const label = scope ? `「${scope.label}」范围内` : '图库';
      return jsonResponse(
        { error: 'empty_scope', message: `${label}没有可用图片` },
        404,
      );
    }

    // 3. 抽一张：带 seed 时确定性选取（同 seed 同图，保证缩略图与大图一致），否则真随机
    const seed = url.searchParams.get('seed');
    const picked = seed ? pickBySeed(candidates, seed) : pickRandom(candidates);
    const format = url.searchParams.get('format');
    const size = (url.searchParams.get('size') || 'original').toLowerCase();

    if (format === 'json') {
      return jsonResponse(toPublicEntry(picked, scope || SCOPE_INDEX.get('all')));
    }

    let target;
    if (size === 'thumb') {
      // 缩略图变体：缺失时回退原图
      target = absoluteUrl(picked.thumb) || absoluteUrl(picked.path);
    } else if (size === 'large') {
      // 高清变体：动图通常没有 large，缺失时回退原图保动画
      target = absoluteUrl(picked.large) || absoluteUrl(picked.path);
    } else if (size === 'original' || size === '原图') {
      target = absoluteUrl(picked.path);
    } else {
      return jsonResponse(
        { error: 'bad_size', message: `未知的 size：${size}。可用：original / large / thumb` },
        400,
      );
    }

    return redirectResponse(target);
  },
};