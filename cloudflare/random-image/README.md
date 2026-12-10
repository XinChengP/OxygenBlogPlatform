# 随机图 API（blog-random-image）

Cloudflare Worker，为博客画廊提供**随机图独立链接**：按图库文件夹范围随机抽一张图，
302 重定向到图床地址。链接可直接打开、可分享、可当 `<img src>` 嵌入。

| 特性 | 说明 |
| --- | --- |
| 数据源 | 图床清单 `https://img.xinchengp.cn/manifest.json`（push 图片后由 CI 重建） |
| 缓存 | Cache API 兜底 60s（上游 Workers 自带 2 分钟边缘缓存），响应一律 `no-store` |
| 存储 | 无：无 D1 / KV / 密钥，纯只读 |
| 路由 | 与图床同域名 `img.xinchengp.cn/random/*`，随机图链接和图片地址同域 |

## 接口

### Scope（范围）

路径段即范围，对应图床文件夹；不带 scope 为全库随机。

| 链接 | 范围 |
| --- | --- |
| `https://img.xinchengp.cn/random` | 全库（`LTYpicture/**`，排除 `temporary/` 中转目录） |
| `https://img.xinchengp.cn/random/wallpapers` | 美图汇总（wallpapers&illustration 全部） |
| `https://img.xinchengp.cn/random/heng` | 横屏壁纸 |
| `https://img.xinchengp.cn/random/shu` | 竖屏壁纸 |
| `https://img.xinchengp.cn/random/avatar` | 头像 |
| `https://img.xinchengp.cn/random/emoticon` | 表情包汇总 |
| `https://img.xinchengp.cn/random/zi-series` | Zi系列表情包 |
| `https://img.xinchengp.cn/random/pilang` | 辟浪表情包 |
| `https://img.xinchengp.cn/random/liuguang` | 流光表情包 |

中文别名也可用（URL 编码后访问）：`横屏`、`竖屏`、`头像`、`表情包`、`辟浪`、`流光`、`Zi系列`、`美图`、`壁纸插画`、`全部`。

### 查询参数

| 参数 | 取值 | 说明 |
| --- | --- | --- |
| `size` | `original`（默认）/ `large` / `thumb` | 302 目标尺寸。`large` 为 1600 宽 WebP（动图没有 large，自动回退原图）；`thumb` 为 640 宽 WebP |
| `seed` | 任意字符串 | **确定性模式**：同一 seed 每次抽到同一张图（不同 `size` 指向该图的不同变体）；缺省为真随机。博客随机封面用 `seed=<文章slug>`，保证卡片缩略图与详情页大图一致 |
| `format` | `json` | 返回完整条目 JSON 而不是 302 |

### 示例

```bash
# 随机一张横屏壁纸原图（302）
curl -I https://img.xinchengp.cn/random/heng

# 随机一张竖屏壁纸的缩略图（轻量，适合做占位/卡片）
curl -I "https://img.xinchengp.cn/random/shu?size=thumb"

# 程序化调用：拿到完整条目
curl "https://img.xinchengp.cn/random?format=json"
```

JSON 响应结构：

```json
{
  "scope": "heng",
  "scopeLabel": "横屏壁纸",
  "path": "LTYpicture/wallpapers&illustration/heng/0001.jpg",
  "src": "https://img.xinchengp.cn/LTYpicture/wallpapers%26illustration/heng/0001.jpg",
  "large": "https://img.xinchengp.cn/large/LTYpicture/wallpapers%26illustration/heng/0001-xxxxxxxx.webp",
  "thumb": "https://img.xinchengp.cn/thumbs/LTYpicture/wallpapers%26illustration/heng/0001-xxxxxxxx.webp",
  "animatedThumb": null,
  "animated": false,
  "width": 1920,
  "height": 1080,
  "size": 456789
}
```

URL 均为逐段编码后的绝对地址（`&` → `%26`、中文目录 → `%XX`），直接访问不会触发图床边缘的额外重定向。

### 错误响应

| 状态码 | `error` | 场景 |
| --- | --- | --- |
| 404 | `unknown_scope` | scope 不存在（响应里列出全部可用 scope） |
| 404 | `empty_scope` | 范围内没有图（如新建的空文件夹） |
| 502 | `manifest_unavailable` | 图床清单拉取失败 |
| 400 | `bad_size` | `size` 参数非法 |
| 405 | `method_not_allowed` | 非 GET/HEAD 请求 |

所有响应带 `Access-Control-Allow-Origin: *`，外部站点可直接 fetch JSON。

## 接入方式

路由挂在**图床同域名** `img.xinchengp.cn` 下——该域名的 Custom Domain 挂在
`gallery-assets` Worker 上，`/thumbs/*`、`/large/*` 已经用同样的「同 hostname 更具体
Workers Route」模式分片给 `gallery-thumbs` / `gallery-large`，`/random/*` 只是第四个分片：

```toml
[[routes]]
pattern = "img.xinchengp.cn/random"
zone_name = "xinchengp.cn"

[[routes]]
pattern = "img.xinchengp.cn/random/*"
zone_name = "xinchengp.cn"
```

裸路径 `/random`（全库随机）用精确路由接住，`/random/{scope}` 用通配路由。
随机图链接因此与图片直链同域，外部站点嵌 `<img src="https://img.xinchengp.cn/random/heng">`
不需要任何额外配置。前提：`img.xinchengp.cn` 在 Cloudflare 上处于**已代理**（橙色云）状态
（图床已在用，天然满足）。

本 Worker 不被博客前端调用，`next.config.ts` 无需加 rewrite。

## 本地开发

```bash
cd cloudflare/random-image
npm install
npm run dev   # wrangler dev，端口 8788（避开 interactions 的 8787）
```

本地直连时 scope 路径带不带 `/api/random` 前缀都可以（Worker 内做了兼容）。

```bash
curl -I http://127.0.0.1:8788/random/heng
curl "http://127.0.0.1:8788/random/emoticon?format=json"
```

> **注意：本地 302 的 Location 会被"本地化"，属 wrangler dev 正常现象。**
> 配置了 `[[routes]]`（主机名 `img.xinchengp.cn`）后，wrangler dev 的本地代理
> （ProxyWorker 的 `rewriteUrlRelatedHeaders`）会把响应头里包含该主机名的 URL
> 改写成 `http://127.0.0.1:8788/...`，于是 302 的 `location` 看起来指向了本地。
> 这只发生在本地模拟层，**生产环境没有这一层，Location 保持 `https://img.xinchengp.cn/...` 原样**。
> 本地想验证跳转目标时可临时用无 routes 的配置启动
> （`npx wrangler dev --config <无路由的toml> --port 8792`），或直接用 `?format=json` 看绝对 URL。

## 部署

无数据库、无 secrets，首次部署只需登录 Cloudflare：

```bash
cd cloudflare/random-image
npm install
npx wrangler login   # 或配置 CLOUDFLARE_API_TOKEN 环境变量
npm run deploy
```

部署后验证：

```bash
curl -I https://img.xinchengp.cn/random/heng
# 期望：HTTP/2 302，location: https://img.xinchengp.cn/LTYpicture/wallpapers%26illustration/heng/...

curl -I https://img.xinchengp.cn/random
# 期望：302 到任意一张 LTYpicture 下的图（验证精确路由）
```

## 维护

- **新增图库文件夹**：在 `src/index.js` 的 `SCOPES` 表加一行（slug + 别名 + 路径前缀）即可，
  无需改路由；未注册的新文件夹不会出现在随机池里（全库 scope 除外）。
- **清单结构变化**：manifest 字段以图床仓库 `洛佬の美图/scripts/gallery-assets/build-manifest.mjs`
  的输出为准；本 Worker 只读 `path / size / width / height / thumb / large / animThumb / animated`。