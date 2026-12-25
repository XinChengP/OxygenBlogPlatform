// 工具归属分组：按「谁做的 / 入口在哪」划分，而非主观的「特色 / 普通」
export type ToolGroup = 'site' | 'github' | 'friends';

export const TOOL_GROUPS: ReadonlyArray<{ id: ToolGroup; label: string }> = [
  { id: 'site', label: '本站工具' },
  { id: 'github', label: 'GitHub' },
  { id: 'friends', label: '盆友们的' },
];

// 工具项接口
export interface ToolItem {
  id: string;
  name: string;
  description: string;
  icon: string; // 图标键名，对应 tools 页的 TOOL_ICON_MAP（统一 Lucide 线性图标）
  isActive: boolean; // 是否已经开发完成
  path?: string; // 如果已开发完成，提供路径；外部工具存放完整网址
  external?: boolean; // 是否为外部链接，为 true 时新标签页打开
  externalKind?: 'repo' | 'site'; // 外部链接类型：repo=GitHub 仓库（默认），site=外部网站工具（按钮文案与图标更贴合「使用」语义）
  author?: string; // 工具作者署名（可选），配置后会在卡片简介下方展示
  repoUrl?: string; // 站内工具对应的源码仓库地址（外部工具直接用 path，无需配置）
  group: ToolGroup; // 归属分组：site=本站在线工具，github=本人开源仓库，friends=朋友们的作品
}

// 可用工具配置
export const availableTools: ToolItem[] = [
  {
    id: 'markdown-editor',
    name: 'Markdown 编辑器',
    description: '功能强大的在线 Markdown 编辑器，支持实时预览、语法高亮和博客格式适配',
    icon: 'markdown',
    isActive: true,
    path: '/tools/markdown-editor',
    repoUrl: 'https://github.com/XinChengP/Markdown-Editor',
    group: 'site'
  },
  {
    id: 'pinyin-converter',
    name: '拼音转换器',
    description: '智能汉字转拼音工具，支持多音字识别、多种声调格式和灵活的输出选项',
    icon: 'pinyin',
    isActive: true,
    path: '/tools/pinyin-converter',
    repoUrl: 'https://github.com/XinChengP/Pinyin-converter',
    group: 'site'
  },
  {
    id: 'roco-team',
    name: '阵容搭配模拟器',
    description: '洛克王国天梯赛宠物一览和阵容搭配模拟器，支持禁赛设置、外观切换、血脉选择',
    icon: 'gamepad',
    isActive: true,
    path: '/tools/roco-team',
    group: 'site'
  },
  {
    id: 'guess-song',
    name: '天依猜歌',
    description: '四种玩法：听副歌、听前奏、看歌词、综合挑战（随机混合音频与歌词题）',
    icon: 'music',
    isActive: true,
    path: '/tools/guess-song',
    group: 'site'
  },
  {
    id: 'daily-song',
    name: '今日歌签',
    description: '每天启封一支天依歌签，抽一首今日宜听的歌，一键播放，大吉还有烟花彩蛋',
    icon: 'music',
    isActive: true,
    path: '/tools/daily-song',
    group: 'site'
  },
  {
    // 二维码生成器组件（外部开源项目，托管于 GitHub）
    id: 'qrcode-generator',
    name: '二维码生成器（demo）',
    description: '文本 / URL 生成二维码',
    icon: 'qrcode',
    isActive: true,
    path: 'https://github.com/XinChengP/Qrcode-generator',
    external: true,
    group: 'github'
  },
  {
    // CNC G 代码生成工具（外部开源项目，托管于 GitHub）
    id: 'cnc-gcode-generator',
    name: 'CNC G 代码生成工具',
    description: '将图纸自动转化为G代码，支持批量转换与刀路预览界面',
    icon: 'cog',
    isActive: true,
    path: 'https://github.com/XinChengP/G-code-generation-tool',
    external: true,
    group: 'github'
  },
  {
    // 原神原琴 MIDI 转按键工具（外部开源项目，托管于 GitHub）
    id: 'midigenshin',
    name: '自动弹原琴',
    description: '将 MIDI 乐曲自动转换为《原神》PC 端原琴可弹的按键时序',
    icon: 'piano',
    isActive: true,
    path: 'https://github.com/XinChengP/MidiGenshin',
    external: true,
    group: 'github'
  },
  {
    // B站弹幕爬取工具（外部开源项目，托管于 GitHub）
    id: 'bilibili-danmu',
    name: 'B站弹幕爬取工具',
    description: '输入视频链接自动解析 cid，图形界面操作，弹幕一键导出 CSV（仅供学习研究）',
    icon: 'message',
    isActive: true,
    path: 'https://github.com/XinChengP/bilibili-danmu',
    external: true,
    group: 'github'
  },
  {
    // 洛天依图床管理工具（本人小号 Eiheir 的开源项目，托管于 GitHub）
    id: 'luo-tianyi-image',
    name: '图床管理工具',
    description: '图床管理工具，内含洛佬精美图片，支持批量上传、自动分类、哈希去重与 Git 自动推送',
    icon: 'images',
    isActive: true,
    path: 'https://github.com/Eiheir/Luo_Tianyi_Image',
    external: true,
    group: 'github'
  },
  {
    // Free-Dmde 数据恢复工具集（外部开源项目，托管于 GitHub）
    id: 'free-dmde',
    name: 'U盘 / 镜像数据恢复',
    description: '损坏 U 盘或镜像恢复：exFAT 直接解析 + DMDE GUI 自动化，支持目录树还原与断点续传',
    icon: 'hard-drive',
    isActive: true,
    path: 'https://github.com/XinChengP/Free-Dmde',
    external: true,
    group: 'github'
  },
  {
    // 任务清单（外部开源项目，托管于 GitHub，Windows / Android 双端 Flutter 应用）
    id: 'todo-list',
    name: '任务清单',
    description: 'Windows / Android 双端任务清单应用，字段级 Last-Write-Wins 增量同步，后端基于 Cloudflare Workers',
    icon: 'list-checks',
    isActive: true,
    path: 'https://github.com/XinChengP/todo-list',
    external: true,
    group: 'github'
  },
  {
    // 洛克王国资源提取工具（外部开源项目，托管于 GitHub）
    id: 'roco-cover-tool',
    name: '洛克王国资源提取工具',
    description: 'SWF 逐帧预览与播放，导出高清透明 PNG，支持批量解包与 FLA 导出',
    icon: 'film',
    isActive: true,
    path: 'https://github.com/XinChengP/RocoCoverTool',
    external: true,
    group: 'github'
  },
  {
    // 洛克王国页游天梯宠物速度表（外部网站工具，作者 @武媚娘望城头，非本人项目）
    id: 'roco-speed-sheet',
    name: '洛克王国天梯速度表',
    description: '汇总天梯常用宠物 5 种速度口径，支持按魔力值筛选与宠物名搜索，附性格推荐',
    icon: 'gauge',
    isActive: true,
    path: 'https://37qiv0oyfmi7fijqksx.traesite.cn/',
    external: true,
    externalKind: 'site',
    author: '@武媚娘望城头',
    group: 'friends'
  },
  {
    // InkNote 手写笔记与 PDF 标注应用（朋友 Allenwdk 的开源项目，C# / WinUI 3，托管于 GitHub）
    // 定位为 Windows 离线学习工具：无需账号、无联网校验与遥测，归入「盆友们的」
    id: 'inknote',
    name: 'InkNote 手写笔记',
    description: 'Windows 平台离线手写笔记与 PDF 批注工具，支持压感书写、荧光标注、闪卡复习与 PDF 导出，免登录无遥测',
    icon: 'notebook-pen',
    isActive: true,
    path: 'https://github.com/Allenwdk/InkNote',
    external: true,
    author: '@Allenwdk',
    group: 'friends'
  },
];

// 获取全部已激活的工具
export const getActiveTools = (): ToolItem[] => {
  return availableTools.filter(tool => tool.isActive);
};

// 按归属分组获取已激活的工具
export const getToolsByGroup = (group: ToolGroup): ToolItem[] => {
  return availableTools.filter(tool => tool.isActive && tool.group === group);
};