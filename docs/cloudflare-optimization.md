# Cloudflare 网络优化配置指南

本文件对应「部分设备加载博客很慢」问题的 Cloudflare 侧配置。代码侧的优化已在仓库内完成
（见 git diff），本文档涵盖需要在 Cloudflare 控制台与 GitHub Secrets 中完成的部分。

## 0. 现状实测

- HTML：**不缓存**（Cache Rule `html-no-cache` 设为 Bypass cache），每次请求都回源 GitHub Pages（japaneast，约 600ms）；浏览器侧由响应头规则压到 5 分钟。
- 静态资源与媒体分层缓存：`/_next/static/*` 1 年 immutable；图片/媒体目录 31 天；`sw.js` 边缘 5 分钟；`/rss.xml`、`/sitemap.xml`、`/search-index.json` 边缘 1 小时。
- JS 返回 `gzip`，CSS 返回 `br`；图片未开边缘格式转换（`Accept: image/webp` 下 PNG 仍原样返回）。
- 域名同时存在 A / AAAA 记录（IT 之家测得 IPv6 指向 Cloudflare）。

## 1. Cache Rules（缓存分层，最重要）

**Caching → Cache Rules**，新增以下规则（**注意规则顺序，自上而下执行，后面的规则优先级更高**）：

### 规则 1：不可变静态资产（期限最长）

- **When**: `http.request.uri.path matches "^/_next/static/"`
- **Cache eligibility**: Eligible for cache
- **Edge TTL**: Ignore origin Cache-Control → 1 year
- **Browser TTL**: Override origin Cache-Control → 1 year

`_next/static` 下的 JS/CSS 文件名带内容哈希，内容变化文件名就换，可以安全地永久缓存。

### 规则 2：图片与大媒体目录

- **When**: `http.request.uri.path matches "^/(_responsive|Blogabout|Momentsabout|aboutme|LTY_Picture|music|friendlink|assets|roco-icons)/"`
- **Edge TTL**: 31 days（2678400 秒）
- **Browser TTL**: 31 days（2678400 秒）

### 规则 3：`sw.js` 例外（反而不能长缓存）

- **When**: `http.request.uri.path equals "/sw.js"`
- **Cache eligibility**: Eligible
- **Edge TTL**: 5 minutes；**Browser TTL**: 尊重源站（GitHub Pages 默认 600s）

Service Worker 文件如果被浏览器长缓存，SW 版本更新会延迟很久才被发现。

### 规则 4：HTML 页面（不缓存）

- **When**: `not http.request.uri.path contains "."`（无扩展名路径，兜底，放在最后）
- **Cache eligibility**: **Bypass cache**（`cache: false`）

> 2026-12-18 起 HTML 明确不缓存：每次请求直接回源 GitHub Pages，保证内容永远最新，
> 不依赖部署后的 purge，也避免访客看到旧页面。代价是 HTML 无法享受边缘命中（TTFB 约 600ms）。
> 浏览器侧缓存由第 2 节的 `html-browser-5m` 响应头转换规则压到 5 分钟
> （2026-12-10 实测：无论是 Cache Rules 的 Browser TTL 还是 Zone 级「Browser Cache TTL」，
> 都不会改写源站 GitHub Pages 下发的 `Cache-Control: max-age=600`，必须靠响应头转换覆盖）。

### 规则 5：订阅与搜索索引

- **When**: `http.request.uri.path eq "/rss.xml" or http.request.uri.path eq "/sitemap.xml" or http.request.uri.path eq "/search-index.json"`
- **Cache eligibility**: Eligible for cache
- **Edge TTL**: Ignore origin Cache-Control → 1 hour
- **Browser TTL**: Respect origin（GitHub Pages 下发 `max-age=600`）

`.xml` / `.json` 不在 Cloudflare 默认缓存扩展名列表里，不配规则会一直是 `DYNAMIC`、每次回源。
这几个文件更新频率低、体积较大，边缘缓存 1 小时收益明显。

## 2. Response Header Transform Rule（改写响应头）

**Rules → Transform Rules → Modify Response Header**，需要两条规则：

### 规则 A：带 hash 资产加 immutable

- **When**: `http.request.uri.path matches "^/_next/static/"`
- **Then**: Set static
  - Header name: `Cache-Control`
  - Value: `public, max-age=31536000, immutable`

`immutable` 可阻止浏览器在刷新页面对带 hash 资产做条件重验证（304 往返全免）。

### 规则 B：HTML 浏览器缓存压到 5 分钟

- **When**: `(not http.request.uri.path contains ".") and (not starts_with(http.request.uri.path, "/api/"))`
- **Then**:
  - Set static `Cache-Control` = `public, max-age=300`
  - Remove static `Expires`

这是「推送后访客仍看到旧页面」的真正解法：Cloudflare 的 purge 清的是边缘节点，
清不到访客浏览器里那份 HTML。源站 GitHub Pages 默认给 HTML 下发 600 秒缓存，
且实测 Cache Rules 的 Browser TTL 不会改写它，只能靠响应头转换强制覆盖。
排除 `/api/` 是为了不干扰互动接口自身的 `no-store` 策略。

### 规则 C：图片目录错误响应不缓存（Cache Response Rules）

Cloudflare 的 Cache Rules 只能按请求属性匹配，无法按响应状态码过滤，所以 404 要单独用
**Cache Response Rules**（`http_response_cache_settings` 阶段，Free 计划可用，最多 10 条）处理：

- **When**: `http.response.code ge 400` 且路径命中第 1 节规则 2 的 9 个图片/媒体目录
- **Action**: `set_cache_control` → `no-store`

这样图片不存在时返回 `Cache-Control: no-store`、`cf-cache-status: BYPASS`，
边缘和浏览器都不会把 404 缓存 31 天；正常 200 图片不受影响。

## 3. Speed 开关

**Speed → Optimization**：

| 开关 | 建议 | 说明 |
|------|------|------|
| Brotli | 开 | 若开启后 JS 仍是 gzip，检查是否有 Cache Rule 设了 Respect origin |
| HTTP/3 | 开 | 已观测到 `alt-svc: h3`，确认启用 |
| Early Hints | 开 | 103 提前下发 CSS/JS 提示，降低高 RTT 下的首批耗时 |
| 0-RTT Connection Resumption | 开 | TLS 会话复用 |
| Polish | Pro 计划可选 | 自动 WebP/AVIF 转换；本项目已用构建期 sharp 替代，非必需 |
| Rocket Loader | **不要开** | 会延迟真实脚本执行，与 Next 水合不兼容 |

## 4. 部署后自动 purge HTML（已移除）

2026-12-18 起 HTML 已改为 Bypass cache，每次请求直接回源，部署完成后线上立刻就是新页面，无需 purge。
2026-12-26 已移除 `.github/workflows/deploy.yml` 中的 `Purge Cloudflare HTML cache` 步骤与
`scripts/purge-cloudflare-html.mjs` 脚本。

> 仓库 Secrets 中的 `CLOUDFLARE_ZONE_ID` / `CLOUDFLARE_API_TOKEN` 仍被
> `.github/workflows/fix-managed-robots.yml` 使用，不要删除。
> 若将来把 HTML 改回边缘缓存，需要恢复 purge 步骤（按 sitemap 分批调用 `purge_cache` API，单次最多 30 条 URL）。

## 5. IPv6 诊断（暂不改动）

Cloudflare 同时下发 A/AAAA。国内部分运营商/省份的 IPv6 到 Cloudflare 路径比 IPv4 明显差。
诊断方式（**先验证再动手**）：

1. 让慢的访客访问 `https://blog.xinchengp.cn/cdn-cgi/trace`，记录 `ip`（是否 v6）与 `colo`（是否 HKG/NRT）；
2. 与快的访客同指标对比；
3. 若慢访客清一色 IPv6 或 colo 落在 LAX/SJC：在 DNS 面板临时**删除 AAAA 记录**做 A/B 验证（纯 IPv6 用户会退回 IPv4，Cloudflare 的 Pseudo IPv4 保证 v4 客户端不受影响）；
4. 验证有效后决定是否长期关闭 AAAA。

## 6. 可选进阶（根治大陆访问）

站点有津 ICP 备案，可以直接上国内 CDN：

- **方案 A（推荐的事半功倍）**：腾讯云 EdgeOne / 阿里云 CDN，直接把 `blog.xinchengp.cn` 接入，源站回退到 GitHub Pages 或对象存储；大陆省份的各省边缘节点直连，对「部分设备慢」是根治级方案。
- **方案 B（拆分资产域名）**：`cdn.xinchengp.cn` 只托管 `_next/static` 与图片目录，页面 HTML 留在 Cloudflare。CI 里把这两类文件同步到 COS/OSS，HTML 里把静态资源改指向资产域名（需改 `assetPrefix`，工作量稍大）。

## 7. 观测（接通真实用户数据）

- **51la 页面性能事件**：已在 `src/components/Analytics.tsx` 内置，SDK 加载后自动上报 `页面性能` 事件
  （TTFB / DCL / Load / LCP / effectiveType / saveData），每页一次。
  在 51la 后台「自定义事件」里可以按事件维度看慢访问分布。关闭开关：`NEXT_PUBLIC_DISABLE_PERF_TRACKING=true`。
- **Cloudflare Web Analytics**（可选）：面板 → Web Analytics → 添加站点并把 beacon 注入。
  CSP 白名单中 `static.cloudflareinsights.com`/`cloudflareinsights.com` 已放行。

## 8. 验证清单

配置完成后逐条验证：

- [ ] `curl -sSI https://blog.xinchengp.cn/_next/static/chunks/<某个JS>.js` → `Cache-Control: public, max-age=31536000, immutable`，`cf-cache-status: HIT`
- [ ] `curl -sSI https://blog.xinchengp.cn/sw.js` → 浏览器缓存 ≤ 10 分钟
- [ ] `curl -sSI https://blog.xinchengp.cn/` → `Cache-Control: public, max-age=300`，且不再返回 `Expires`；`cf-cache-status: DYNAMIC`（HTML 不缓存属预期）
- [ ] `curl -sSI https://blog.xinchengp.cn/rss.xml`（`/sitemap.xml`、`/search-index.json` 同理）→ 首次 `MISS`，再次请求 `HIT` 且 `Age` 增长
- [ ] `curl -sSI https://blog.xinchengp.cn/LTY_Picture/<不存在的图>.png` → `404` 且 `Cache-Control: no-store`、`cf-cache-status: BYPASS`
- [ ] 部署一次 → 无需 purge，直接访问线上即为新页面
- [ ] DevTools → Network → 弱网 3G 回访任意页面 → 大部分请求来自 disk cache / Service Worker
- [ ] 慢设备访问 `/cdn-cgi/trace` 对比 colo / ip 字段

**仍然看到旧页面时按顺序排查**：

1. 浏览器本地：`Ctrl+F5` 强刷，或用无痕窗口；DevTools → Network 勾选 Disable cache。
   HTML 已不缓存，边缘不会再返回旧 HTML；看到旧页面基本是浏览器或 Service Worker 的本地缓存。
2. Service Worker：DevTools → Application → Service Workers → Unregister 后刷新。
3. 静态资源：带 hash 的 `_next/static/*` 文件名随内容变化，不存在旧资源问题。

## 9. 已完成（无需再配置的代码侧优化备忘）

- 博客正文/About/瞬间/Moments 图片：构建期 sharp 生成 640/1280/1920 WebP 变体（GIF 出动图 WebP）
- 首页背景图按视口档位；非首页 `fetchPriority=low`
- `theme-init.js` 内联；51la 改 `lazyOnload`；搜索索引不再空闲预取
- 第三方 preconnect 按页面下发；视频 `preload="none"`
- Service Worker 运行时缓存（`public/sw.js`）：回访与弱网加速
