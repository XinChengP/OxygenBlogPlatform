// TypeScript 模块声明文件，解决路径别名问题
declare module '@/setting/blogSetting' {
  export const categories: string[];
  export type CCLicenseType = 
    | "CC BY"
    | "CC BY-SA"
    | "CC BY-NC"
    | "CC BY-NC-SA"
    | "CC BY-ND"
    | "CC BY-NC-ND";
  export const copyrightConfig: {
    showCopyright: boolean;
    defaultLicense: CCLicenseType;
    author: string;
    siteName: string;
    siteUrl: string;
  };
  export const EndWord: string;
  export const getCCLicenseInfo: (type: CCLicenseType) => {
    name: string;
    url: string;
    description: string;
  };

  // 无封面文章的随机封面（列表/归档/详情共用）
  // 注意：本声明会遮蔽真实模块，blogSetting.ts 新增导出时必须同步补到这里
  export const RANDOM_COVER_BASE: string;
  export type RandomCoverSize = "thumb" | "large";
  export function getRandomCoverUrl(postKey: string, size?: RandomCoverSize): string;
  /** 分享图专用随机封面地址（og:image 等社交分享场景，seed 确定性出图） */
  export function getRandomCoverShareUrl(postKey: string, size?: RandomCoverSize): string;
}

/**
 * gifenc：轻量 GIF 编码器（分享卡片动图导出用）
 * 包内未自带类型声明，这里按官方 API 形状补齐
 */
declare module 'gifenc' {
  /** RGBA 像素数据（Uint8ClampedArray / Uint8Array / 普通数组均可） */
  type PixelData = Uint8Array | Uint8ClampedArray | number[];
  /** 调色板：每个颜色为 [r, g, b] 三元组，最多 256 个 */
  type Palette = number[][];

  /** 量化：从 RGBA 像素中提取最多 maxColors 种颜色作为调色板 */
  export function quantize(rgba: PixelData, maxColors?: number, options?: Record<string, unknown>): Palette;
  /** 把每个像素映射到调色板索引，得到 GIF 帧的索引数据 */
  export function applyPalette(rgba: PixelData, palette: Palette, format?: string): Uint8Array;

  export interface GIFEncoderInstance {
    /** 写入一帧；同一 encoder 内共用传入的调色板 */
    writeFrame(
      index: Uint8Array,
      width: number,
      height: number,
      options?: {
        palette?: Palette;
        /** 帧延时（毫秒） */
        delay?: number;
        transparent?: boolean;
        transparentIndex?: number;
        /** 循环次数，0 表示无限循环 */
        repeat?: number;
        first?: boolean;
        dispose?: number;
      }
    ): void;
    /** 结束写入，必须在 bytes() 前调用 */
    finish(): void;
    /** 输出完整 GIF 字节流 */
    bytes(): Uint8Array;
  }

  export function GIFEncoder(options?: { auto?: boolean; initialCapacity?: number }): GIFEncoderInstance;
}

declare module '@/hooks/useBackgroundStyle' {
  type PageType = 'home' | 'blogs' | 'about' | 'blog-detail' | 'archive' | 'guestbook' | 'tools' | 'gallery' | 'friends' | 'links' | 'music';
  
  interface StyleConfig {
    className: string;
    style?: React.CSSProperties;
  }
  
  export function useBackgroundStyle(pageType: PageType): {
    containerStyle: StyleConfig;
    sectionStyle: StyleConfig;
    navigationStyle: StyleConfig;
    isBackgroundEnabled: boolean;
  };
}

declare module '@/components/TableOfContents' {
  interface TableOfContentsProps {
    content: string;
  }
  
  const TableOfContents: React.FC<TableOfContentsProps>;
  export default TableOfContents;
}

declare module '@/components/ScrollToTop' {
  const ScrollToTop: React.FC;
  export default ScrollToTop;
}

declare module '@/components/TwikooComments' {
  interface TwikooCommentsProps {
    /** 文章 slug；留言板不使用 */
    id?: string;
    /** 评论区用途，决定评论路径的取值规则 */
    type?: 'blog' | 'guestbook';
  }
  
  const TwikooComments: React.FC<TwikooCommentsProps>;
  export default TwikooComments;
}

declare module '@/components/CopyrightNotice' {
  interface CopyrightNoticeProps {
    title: string;
    publishDate: string;
    slug: string;
    reference?: Array<{
      description: string;
      link: string;
    }>;
    licenseType?: "CC BY" | "CC BY-SA" | "CC BY-NC" | "CC BY-NC-SA" | "CC BY-ND" | "CC BY-NC-ND";
    /** 裸模式：不渲染自带卡片外壳与顶部分隔线，交由父容器统一承担 */
    bare?: boolean;
  }
  
  const CopyrightNotice: React.FC<CopyrightNoticeProps>;
  export default CopyrightNotice;
}