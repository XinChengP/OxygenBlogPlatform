//你想配置的分类类别
export const categories = ["all", "技术", "随笔", "整活"];

/*
  无封面文章的随机封面（列表页、归档页、详情页共用）。
  随机图 API（blog-random-image Worker）会 302 到随机横屏壁纸的尺寸变体：
  所有封面位置统一用大图（1600 宽 WebP）——缩略图 640 宽在列表卡片上偏糊，
  大图的请求成本可以接受；只有大图缺失（如动图）时才回退原图。
  不带 seed 请求 = 每次真随机（每次文档加载换一批封面）；同一文档内切换路由时
  浏览器复用已加载的同 URL 图片，所以翻页不会闪变。
*/
export const RANDOM_COVER_BASE = "https://img.xinchengp.cn/random/heng";

/** 随机封面尺寸：统一用大图（详情页头图与卡片共用同一张图，只是显示大小不同） */
export type RandomCoverSize = "thumb" | "large";

/**
  带文章标识的随机封面地址。

  为什么要带 c=slug：同页多张无封面卡片若请求同一个 URL，浏览器会把并发的
  相同请求合并成一次网络事务，所有卡片共享同一个 302 结果——大家抽出同一张图。
  附上文章独有的 slug 后各卡片 URL 不同，各自独立请求、各自随机。
  Worker 忽略多余参数，不影响随机行为。
*/
export function getRandomCoverUrl(postKey: string, size: RandomCoverSize = "large"): string {
  return `${RANDOM_COVER_BASE}?c=${encodeURIComponent(postKey)}&size=${size}`;
}

/**
  分享图专用随机封面地址（文章页 og:image / twitter:image 等社交分享场景）。

  与上方页面封面的关键差异：这里必须带 seed 让 Worker 确定性出图，不能真随机。
  og:image 会被社交平台按 URL 长期缓存，若同一 URL 每次请求都重定向到不同图片，
  微信、Telegram 等平台在不同时间抓取会得到不同缩略图，各平台缓存互相打架，
  同一条链接的分享卡片看起来像换了张图。

  seed 取文章 slug：同一篇文章在任何时刻、任何平台抓取到的都是同一张图；
  图床增删图片时 Worker 的 rendezvous 哈希也能保持命中稳定（除非该图被删除）。
*/
export function getRandomCoverShareUrl(postKey: string, size: RandomCoverSize = "large"): string {
  return `${RANDOM_COVER_BASE}?seed=${encodeURIComponent(postKey)}&size=${size}`;
}
// CC协议类型(无需改动)
export type CCLicenseType =
  | "CC BY" //允许他人分享和改编作品，甚至商业使用
  | "CC BY-SA" //允许他人分享和改编作品，包括商业用途，必须以相同的许可证发布衍生作品（开源精神）
  | "CC BY-NC" //允许他人分享和改编作品，禁止商业用途
  | "CC BY-NC-SA" //允许他人分享和改编作品，禁止商业用途，必须以相同的许可证发布衍生作品
  | "CC BY-ND" //允许他人分享和复制作品，不能修改作品，可以商业使用
  | "CC BY-NC-ND"; //只能下载和分享作品，不能修改，不能用于商业用途
//转载声名接口配置(无需改动)
interface BlogCopyrightConfig {
  /** 是否显示转载声明 */
  showCopyright: boolean;
  /** 默认 CC 协议类型 */
  defaultLicense: CCLicenseType;
  /** 作者名称 */
  author: string;
  /** 网站名称 */
  siteName: string;
  /** 网站域名 */
  siteUrl: string;
}
//默认转载声名配置
export const copyrightConfig: BlogCopyrightConfig = {
  showCopyright: true, //是否显示版权声明
  defaultLicense: "CC BY-NC-SA", //默认版权声明协议
  author: "歆橙", //作者
  siteName: "个人博客", //你网站的名称
  siteUrl: "https://blog.xinchengp.cn", //这里填写你的域名(当前网站)
};

//每一篇博客结尾的话
export const EndWord = "感谢阅读！";

//获取cc协议信息的函数(无需改动)
export const getCCLicenseInfo = (type: CCLicenseType) => {
  const licenseMap = {
    "CC BY": {
      name: "CC BY 4.0",
      url: "https://creativecommons.org/licenses/by/4.0/",
      description: "署名",
    },
    "CC BY-SA": {
      name: "CC BY-SA 4.0",
      url: "https://creativecommons.org/licenses/by-sa/4.0/",
      description: "署名-相同方式共享",
    },
    "CC BY-NC": {
      name: "CC BY-NC 4.0",
      url: "https://creativecommons.org/licenses/by-nc/4.0/",
      description: "署名-非商业性使用",
    },
    "CC BY-NC-SA": {
      name: "CC BY-NC-SA 4.0",
      url: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
      description: "署名-非商业性使用-相同方式共享",
    },
    "CC BY-ND": {
      name: "CC BY-ND 4.0",
      url: "https://creativecommons.org/licenses/by-nd/4.0/",
      description: "署名-禁止演绎",
    },
    "CC BY-NC-ND": {
      name: "CC BY-NC-ND 4.0",
      url: "https://creativecommons.org/licenses/by-nc-nd/4.0/",
      description: "署名-非商业性使用-禁止演绎",
    },
  };

  return licenseMap[type] || licenseMap["CC BY-NC-SA"];
};
