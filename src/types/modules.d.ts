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