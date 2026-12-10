'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Palette, TriangleAlert } from 'lucide-react';
import { useTheme } from 'next-themes';
import { copyToClipboard as copyTextToClipboard } from '@/utils/clipboard';
import {
  getPetIconUrl,
  getPetSkinIconUrl,
  getPetIconUrlWithSkin,
  getTalentIconUrl,
} from './petAssets';
import {
  pets,
  talentData,
  exclusiveGroups,
  hiddenPets,
  skinPets,
  talentPets,
  getPetById,
  getPetTalents,
  getPetSkins,
  isPetHidden,
  arePetsExclusive,
  getPetsByMagic,
  type Pet,
  type Talent,
} from '@/data/rocoPets';
import {
  accountManager,
  initializePresetAccounts,
  type AccountPets,
} from '@/data/rocoPets';
import { Live2DMessageHelper } from '@/utils/live2dMessageManager';

// 魔力值颜色配置 - 使用自定义配色方案，支持亮色/暗色模式
// 亮色模式颜色：5魔力-紫色, 4魔力-粉色, 3魔力-天依蓝, 2魔力-黄色, 1魔力-绿色
// 暗色模式颜色：降低饱和度，提高亮度，使颜色在深色背景上更舒适
// 饱和度调整：在原始配色基础上，将每个色值与其感知亮度灰按 8:2 混合（降饱和约 20%），
// 色相与明度保持不变，仅让整体观感更柔和；3魔力沿用主题基色 #66ccff 不作调整，以与全站主题保持一致
// 文字色：亮色模式 3 魔力底色为天依蓝 #66ccff，文字用白色；暗色模式底色是浅蓝 #a3e0ff，
//         白色文字几乎不可读，故仍保留深色文字
const magicColors = {
  light: {
    5: { bg: 'bg-[#b06ee9]', text: 'text-[#b06ee9]', border: 'border-[#b06ee9]', color: '#b06ee9', badge: 'text-white' },
    4: { bg: 'bg-[#ea7091]', text: 'text-[#ea7091]', border: 'border-[#ea7091]', color: '#ea7091', badge: 'text-white' },
    3: { bg: 'bg-[#66ccff]', text: 'text-[#66ccff]', border: 'border-[#66ccff]', color: '#66ccff', badge: 'text-white' },
    2: { bg: 'bg-[#faf280]', text: 'text-[#cec324]', border: 'border-[#faf280]', color: '#faf280', badge: 'text-gray-900' },
    1: { bg: 'bg-[#78f388]', text: 'text-[#47bb56]', border: 'border-[#78f388]', color: '#78f388', badge: 'text-gray-900' },
  },
  dark: {
    5: { bg: 'bg-[#cfa8f2]', text: 'text-[#cfa8f2]', border: 'border-[#cfa8f2]', color: '#cfa8f2', badge: 'text-gray-900' },
    4: { bg: 'bg-[#f1a1b5]', text: 'text-[#f1a1b5]', border: 'border-[#f1a1b5]', color: '#f1a1b5', badge: 'text-gray-900' },
    3: { bg: 'bg-[#a3e0ff]', text: 'text-[#a3e0ff]', border: 'border-[#a3e0ff]', color: '#a3e0ff', badge: 'text-gray-900' },
    2: { bg: 'bg-[#fcf7b3]', text: 'text-[#fcf7b3]', border: 'border-[#fcf7b3]', color: '#fcf7b3', badge: 'text-gray-900' },
    1: { bg: 'bg-[#aef8bb]', text: 'text-[#aef8bb]', border: 'border-[#aef8bb]', color: '#aef8bb', badge: 'text-gray-900' },
  },
} as const;

// 本地存储键名
const STORAGE_KEYS = {
  bannedPets: 'roco-banned-pets',
  lineup: 'roco-lineup',
  selectedSkins: 'roco-selected-skins',
  selectedTalents: 'roco-selected-talents',
  showSkinButton: 'roco-show-skin-button',
  imageCache: 'roco-image-cache', // 图片缓存状态记录
  officialBans: 'roco-official-bans', // 官方每周禁赛缓存（接口不可用时降级使用）
  excludedOfficialBans: 'roco-official-bans-excluded', // 用户主动剔除的官方每周禁赛（记住移除结果）
};

// ==================== 官方每周禁赛数据 ====================
// 说明：天梯赛每周禁赛名单由外部接口下发，字段 ladder_bans 为宠物名称数组，
//       需要与本地宠物库（按名称精确匹配）换算成宠物 ID 后才能参与组件内的禁赛逻辑。
// 策略：进入页面时请求接口；请求失败或数据非法时静默降级，沿用上一次成功结果的本地缓存。
const OFFICIAL_BAN_API = 'https://rocotnt.xinchengp.cn/api/ban/current';

// 接口返回结构中仅声明本组件实际用到的字段
interface OfficialBanResponse {
  ladder_bans?: unknown;
}

// ==================== 宠物图标缓存系统 ====================
// 缓存策略：使用内存缓存 + localStorage 持久化记录
// 避免每次刷新页面都重新从网络加载图片

// 内存缓存：存储已经加载成功的图片 URL
const imageCache = new Map<string, string>();

// 从 localStorage 读取缓存记录（记录哪些 URL 曾经加载成功过）
function getCachedImageUrls(): Set<string> {
  try {
    const stored = localStorage.getItem(STORAGE_KEYS.imageCache);
    if (stored) {
      const urls = JSON.parse(stored) as string[];
      return new Set(urls);
    }
  } catch {
    // 解析失败时返回空集合
  }
  return new Set();
}

// 保存缓存记录到 localStorage
function saveCachedImageUrls(urls: Set<string>) {
  try {
    localStorage.setItem(STORAGE_KEYS.imageCache, JSON.stringify(Array.from(urls)));
  } catch {
    // 存储失败时静默处理
  }
}

// 全局缓存记录集合
const cachedImageUrls = getCachedImageUrls();

// 标记某个图片 URL 已缓存成功
function markImageAsCached(url: string) {
  if (!cachedImageUrls.has(url)) {
    cachedImageUrls.add(url);
    saveCachedImageUrls(cachedImageUrls);
  }
  imageCache.set(url, url);
}

// 检查某个图片 URL 是否已经缓存过
function isImageCached(url: string): boolean {
  return imageCache.has(url) || cachedImageUrls.has(url);
}

// 预加载单张图片并缓存
function preloadImage(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    // 如果已经在内存缓存中，直接返回成功
    if (imageCache.has(url)) {
      resolve(true);
      return;
    }

    const img = new Image();
    img.onload = () => {
      markImageAsCached(url);
      resolve(true);
    };
    img.onerror = () => {
      resolve(false);
    };
    img.src = url;
  });
}

// 批量预加载图片
async function preloadImages(urls: string[], batchSize = 10): Promise<void> {
  // 过滤掉已经缓存的图片
  const uncachedUrls = urls.filter(url => !isImageCached(url));
  if (uncachedUrls.length === 0) return;

  // 分批加载，避免同时发起过多请求
  for (let i = 0; i < uncachedUrls.length; i += batchSize) {
    const batch = uncachedUrls.slice(i, i + batchSize);
    await Promise.all(batch.map(url => preloadImage(url)));
  }
}
// ==================== 缓存系统结束 ====================

// 右键菜单类型
interface ContextMenuState {
  visible: boolean;
  x: number;
  y: number;
  petId: number | null;
  context: 'list' | 'banned' | 'lineup' | 'hidden';
}

// 模态框类型
interface ModalState {
  skin: boolean;
  talent: boolean;
  rules: boolean;
  batchBan: boolean;
  batchLineup: boolean;
}

// 魔力值筛选选项 - 与魔力值颜色配置保持一致（同步使用降饱和后的色值）
const MAGIC_FILTERS = [
  { value: 'all', label: '全部', color: { light: 'bg-[#94a3b8]', dark: 'bg-[#94a3b8]' }, badge: { light: 'text-white', dark: 'text-white' } },
  { value: '5', label: '5魔力', color: { light: 'bg-[#b06ee9]', dark: 'bg-[#cfa8f2]' }, badge: { light: 'text-white', dark: 'text-gray-900' } },
  { value: '4', label: '4魔力', color: { light: 'bg-[#ea7091]', dark: 'bg-[#f1a1b5]' }, badge: { light: 'text-white', dark: 'text-gray-900' } },
  { value: '3', label: '3魔力', color: { light: 'bg-[#66ccff]', dark: 'bg-[#a3e0ff]' }, badge: { light: 'text-white', dark: 'text-gray-900' } },
  { value: '2', label: '2魔力', color: { light: 'bg-[#faf280]', dark: 'bg-[#fcf7b3]' }, badge: { light: 'text-gray-900', dark: 'text-gray-900' } },
  { value: '1', label: '1魔力', color: { light: 'bg-[#78f388]', dark: 'bg-[#aef8bb]' }, badge: { light: 'text-gray-900', dark: 'text-gray-900' } },
] as const;

// 局部降饱和样式 —— 覆盖 Tailwind 4 的调色板 CSS 变量，仅作用于本组件子树，不影响全站其他页面
// 原理：Tailwind 4 的工具类（如 bg-green-500、text-red-500）实际引用 var(--color-*) 变量，
//       因此在子树根节点重新定义这些变量，即可让组件内所有语义色统一降饱和
// 取值：保持原色的亮度（oklch 第一位）与色相（第三位）不变，仅将彩度（第二位）乘以 0.8，即降饱和约 20%
// 说明：仅覆盖本组件实际用到的色阶，避免多余改动
const DESATURATED_PALETTE = {
  '--color-green-50': 'oklch(98.2% 0.0144 155.826)',   // 原彩度 0.018
  '--color-green-400': 'oklch(79.2% 0.167 151.711)',   // 原彩度 0.209
  '--color-green-500': 'oklch(72.3% 0.175 149.579)',   // 原彩度 0.219
  '--color-green-600': 'oklch(62.7% 0.155 149.214)',   // 原彩度 0.194
  '--color-green-900': 'oklch(39.3% 0.076 152.535)',   // 原彩度 0.095
  '--color-red-50': 'oklch(97.1% 0.0104 17.38)',       // 原彩度 0.013
  '--color-red-400': 'oklch(70.4% 0.153 22.216)',      // 原彩度 0.191
  '--color-red-500': 'oklch(63.7% 0.19 25.331)',       // 原彩度 0.237
  '--color-red-600': 'oklch(57.7% 0.196 27.325)',      // 原彩度 0.245
  '--color-red-900': 'oklch(39.6% 0.113 25.723)',      // 原彩度 0.141
  '--color-amber-500': 'oklch(76.9% 0.15 70.08)',      // 原彩度 0.188
  '--color-amber-600': 'oklch(66.6% 0.143 58.318)',    // 原彩度 0.179
  '--color-orange-400': 'oklch(75% 0.146 55.934)',     // 原彩度 0.183
  '--color-orange-500': 'oklch(70.5% 0.17 47.604)',    // 原彩度 0.213
  '--color-purple-500': 'oklch(62.7% 0.212 303.9)',    // 原彩度 0.265
} as React.CSSProperties;

export default function RocoPetSimulator() {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  // 获取当前主题对应的魔力值颜色
  const getMagicColor = useCallback((magic: number) => {
    return isDark ? magicColors.dark[magic as keyof typeof magicColors.dark] : magicColors.light[magic as keyof typeof magicColors.light];
  }, [isDark]);

  // 状态管理
  const [bannedPets, setBannedPets] = useState<number[]>([]);
  // 官方每周禁赛宠物 ID（接口原始结果，独立存放；展示时与用户手动禁赛合并）
  const [officialBannedPets, setOfficialBannedPets] = useState<number[]>([]);
  // 用户主动剔除的官方每周禁赛 ID：官方项允许被移除，剔除结果持久化，刷新后依然保持不显示；
  // 官方换周后若该宠物已不在名单中，剔除记录会自动失效（详见拉取逻辑中的净化步骤）
  const [excludedOfficialBans, setExcludedOfficialBans] = useState<number[]>([]);
  const [lineup, setLineup] = useState<number[]>([]);
  const [selectedSkins, setSelectedSkins] = useState<Record<number, number>>({});
  const [selectedTalents, setSelectedTalents] = useState<Record<number, number>>({});
  const [showSkinButton, setShowSkinButton] = useState(false);
  const [showHiddenPets, setShowHiddenPets] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>({
    visible: false,
    x: 0,
    y: 0,
    petId: null,
    context: 'list',
  });
  const [modals, setModals] = useState<ModalState>({
    skin: false,
    talent: false,
    rules: false,
    batchBan: false,
    batchLineup: false,
  });
  const [currentPetId, setCurrentPetId] = useState<number | null>(null);
  const [batchInput, setBatchInput] = useState('');
  const [magicFilter, setMagicFilter] = useState<string>('all');
  const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');

  // 账号管理状态
  const [accounts, setAccounts] = useState<AccountPets[]>([]);
  const [currentAccount, setCurrentAccount] = useState<string>('');
  // 宠物拥有状态筛选：'all' = 全部, 'owned' = 已拥有, 'unowned' = 未拥有
  const [ownershipFilter, setOwnershipFilter] = useState<'all' | 'owned' | 'unowned'>('all');
  const [isBatchMode, setIsBatchMode] = useState(false);
  const [selectedBatchPets, setSelectedBatchPets] = useState<number[]>([]);
  const [showAccountDropdown, setShowAccountDropdown] = useState(false);
  const [newAccountName, setNewAccountName] = useState('');
  const [showNewAccountInput, setShowNewAccountInput] = useState(false);
  const [importExportModal, setImportExportModal] = useState<{ open: boolean; mode: 'import' | 'export' }>({ open: false, mode: 'import' });
  const [importText, setImportText] = useState('');
  const [exportFormat, setExportFormat] = useState<'id' | 'name'>('id');

  // 阵容放大模态框状态
  const [isLineupExpanded, setIsLineupExpanded] = useState(false);
  // 放大模态框专用的右键菜单状态
  const [expandedContextMenu, setExpandedContextMenu] = useState<{
    visible: boolean;
    x: number;
    y: number;
    petId: number | null;
  }>({
    visible: false,
    x: 0,
    y: 0,
    petId: null,
  });
  // 拖拽排序状态
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [hasDragged, setHasDragged] = useState(false); // 标记是否真的发生了拖拽

  // 自定义宠物状态
  const [showCustomPetModal, setShowCustomPetModal] = useState(false);
  const [customPetId, setCustomPetId] = useState('');
  const [customPetName, setCustomPetName] = useState('');
  const [customPetMagic, setCustomPetMagic] = useState(1);
  // 存储已添加的自定义宠物信息（宠物ID -> {名称, 费用}）
  const [customPets, setCustomPets] = useState<Record<number, { name: string; magic: number }>>({});

  // 批量操作栏拖拽状态
  const [batchPanelPos, setBatchPanelPos] = useState({ x: 16, y: 96 }); // 默认位置：左上角
  const [isDraggingBatchPanel, setIsDraggingBatchPanel] = useState(false);
  const batchPanelDragRef = useRef<{ startX: number; startY: number; initialX: number; initialY: number } | null>(null);

  // 从本地存储加载数据
  useEffect(() => {
    const loadData = () => {
      try {
        const savedBanned = localStorage.getItem(STORAGE_KEYS.bannedPets);
        const savedLineup = localStorage.getItem(STORAGE_KEYS.lineup);
        const savedSkins = localStorage.getItem(STORAGE_KEYS.selectedSkins);
        const savedTalents = localStorage.getItem(STORAGE_KEYS.selectedTalents);
        const savedShowSkin = localStorage.getItem(STORAGE_KEYS.showSkinButton);
        const savedExcluded = localStorage.getItem(STORAGE_KEYS.excludedOfficialBans);

        if (savedBanned) setBannedPets(JSON.parse(savedBanned));
        if (savedLineup) setLineup(JSON.parse(savedLineup));
        if (savedSkins) setSelectedSkins(JSON.parse(savedSkins));
        if (savedTalents) setSelectedTalents(JSON.parse(savedTalents));
        if (savedShowSkin) setShowSkinButton(JSON.parse(savedShowSkin));
        if (savedExcluded) setExcludedOfficialBans(JSON.parse(savedExcluded));
      } catch (error) {
        console.error('加载本地数据失败:', error);
      }
    };

    loadData();
    // 页面加载时触发Live2D消息
    Live2DMessageHelper.showRocoSimulatorMessage('PAGE_VISIT');
  }, []);

  // 拉取官方每周禁赛数据
  // 优先级：接口实时数据 > 本地缓存；两者都不可用时保持空名单，不影响其它功能
  useEffect(() => {
    // 读取上一次成功缓存的官方禁赛 ID（接口失败时降级使用）
    let cachedBans: number[] = [];
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.officialBans);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          cachedBans = parsed.filter((id): id is number => typeof id === 'number');
        }
      }
    } catch {
      // 缓存损坏时忽略，视作没有缓存
    }

    // 将接口下发的宠物名称换算为本地宠物 ID，匹配不到的仅输出控制台警告（静默降级）
    const mapNamesToIds = (names: unknown[]): number[] => {
      const ids: number[] = [];
      names.forEach(name => {
        if (typeof name !== 'string' || !name.trim()) return;
        const pet = pets.find(p => p.name === name.trim());
        if (pet) {
          if (!ids.includes(pet.id)) ids.push(pet.id);
        } else {
          console.warn(`[roco-team] 官方禁赛名单中的宠物未在本地宠物库匹配到：${name}`);
        }
      });
      return ids;
    };

    // 组件卸载后不再更新状态，避免无效 setState
    let cancelled = false;

    const loadOfficialBans = async () => {
      try {
        const res = await fetch(OFFICIAL_BAN_API, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as OfficialBanResponse;
        if (!Array.isArray(data.ladder_bans)) throw new Error('ladder_bans 字段格式异常');

        const ids = mapNamesToIds(data.ladder_bans);
        if (cancelled) return;
        setOfficialBannedPets(ids);
        // 缓存本次结果，供下次接口不可用时降级
        localStorage.setItem(STORAGE_KEYS.officialBans, JSON.stringify(ids));
        // 净化剔除记录：只保留仍在本周官方名单内的项。
        // 官方换周后名单会变化，旧宠物若已不在名单中，其剔除记录失去意义，
        // 在此移除可避免它下周重新上榜时被错误地一并隐藏。
        setExcludedOfficialBans(prev => {
          const next = prev.filter(id => ids.includes(id));
          // 长度相同即无变化，返回原引用避免触发多余渲染与写盘
          return next.length === prev.length ? prev : next;
        });
      } catch (error) {
        console.warn('[roco-team] 官方禁赛数据获取失败，已降级使用本地缓存：', error);
        if (!cancelled) setOfficialBannedPets(cachedBans);
      }
    };

    loadOfficialBans();

    return () => {
      cancelled = true;
    };
  }, []);

  // 剔除结果持久化：用户移除官方项后写入本地，刷新页面依然保持已移除状态
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.excludedOfficialBans, JSON.stringify(excludedOfficialBans));
  }, [excludedOfficialBans]);

  // 当前实际生效的官方每周禁赛 = 接口结果 - 用户已剔除项
  // 说明：剔除记录独立于接口数据，接口每次拉取都会覆盖 officialBannedPets，
  //       若直接在原数组上删除，刷新后会被接口重新写回，因此用「剔除名单」的方式记录移除结果。
  const activeOfficialBannedPets = useMemo(
    () => officialBannedPets.filter(id => !excludedOfficialBans.includes(id)),
    [officialBannedPets, excludedOfficialBans]
  );

  // 合并后的禁赛名单：官方每周禁赛在前，用户手动禁赛补充在后（自动去重）
  // 展示、判定与阵容校验统一使用该合并名单
  const allBannedPets = useMemo(() => {
    const merged = [...activeOfficialBannedPets];
    bannedPets.forEach(id => {
      if (!merged.includes(id)) merged.push(id);
    });
    return merged;
  }, [activeOfficialBannedPets, bannedPets]);

  // 初始化账号数据（加载预设账号）
  useEffect(() => {
    const initAccounts = () => {
      // 先初始化预设账号
      initializePresetAccounts();
      // 然后加载账号数据到状态
      setAccounts(accountManager.getAccounts());
      setCurrentAccount(accountManager.getCurrentAccount());
    };
    initAccounts();
  }, []);

  // 预加载宠物图片到缓存
  useEffect(() => {
    // 组件挂载后，延迟预加载当前可见的宠物图片
    // 使用 requestIdleCallback 或 setTimeout 避免阻塞页面渲染
    const preloadPetImages = () => {
      // 收集所有需要预加载的图片 URL
      const urlsToPreload: string[] = [];

      // 预加载所有宠物的主图片（分批进行，避免一次性请求过多）
      pets.forEach((pet, index) => {
        const imageId = pet.imageId || pet.id;
        const networkUrl = getPetIconUrl(imageId);

        // 只预加载前 30 个可见宠物和已拥有的宠物，避免一次性加载过多
        if (index < 30 || accountManager.hasPet(pet.id)) {
          urlsToPreload.push(networkUrl);
        }
      });

      // 批量预加载图片
      if (urlsToPreload.length > 0) {
        preloadImages(urlsToPreload, 5); // 每批 5 个，避免阻塞
      }
    };

    // 使用 requestIdleCallback 如果可用，否则用 setTimeout
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      window.requestIdleCallback(() => preloadPetImages(), { timeout: 2000 });
    } else {
      setTimeout(preloadPetImages, 1000);
    }
  }, []);

  // 保存到本地存储
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.bannedPets, JSON.stringify(bannedPets));
  }, [bannedPets]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.lineup, JSON.stringify(lineup));
  }, [lineup]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.selectedSkins, JSON.stringify(selectedSkins));
  }, [selectedSkins]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.selectedTalents, JSON.stringify(selectedTalents));
  }, [selectedTalents]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.showSkinButton, JSON.stringify(showSkinButton));
  }, [showSkinButton]);

  // 搜索防抖 - 300ms延迟
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // 显示通知
  const showNotification = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 3000);
  }, []);

  // 刷新账号数据
  const refreshAccounts = useCallback(() => {
    setAccounts(accountManager.getAccounts());
    setCurrentAccount(accountManager.getCurrentAccount());
  }, []);

  // 切换账号
  const handleSwitchAccount = useCallback((name: string) => {
    accountManager.switchAccount(name);
    refreshAccounts();
    showNotification(`已切换到账号：${name}`);
    setShowAccountDropdown(false);
  }, [refreshAccounts, showNotification]);

  // 创建新账号
  const handleCreateAccount = useCallback(() => {
    if (!newAccountName.trim()) {
      showNotification('请输入账号名称', 'error');
      return;
    }
    const success = accountManager.createAccount(newAccountName.trim());
    if (success) {
      refreshAccounts();
      setNewAccountName('');
      setShowNewAccountInput(false);
      showNotification(`账号 "${newAccountName.trim()}" 创建成功`);
    } else {
      showNotification('账号名称已存在', 'error');
    }
  }, [newAccountName, refreshAccounts, showNotification]);

  // 删除账号
  const handleDeleteAccount = useCallback((name: string) => {
    if (confirm(`确定要删除账号 "${name}" 吗？此操作不可恢复。`)) {
      const success = accountManager.deleteAccount(name);
      if (success) {
        refreshAccounts();
        showNotification(`账号 "${name}" 已删除`);
      } else {
        showNotification('至少保留一个账号', 'error');
      }
    }
  }, [refreshAccounts, showNotification]);

  // 标记宠物拥有状态
  const togglePetOwnership = useCallback((petId: number) => {
    const hasPet = accountManager.hasPet(petId);
    if (hasPet) {
      accountManager.removePetFromCurrentAccount(petId);
      showNotification('已标记为未拥有');
    } else {
      accountManager.addPetToCurrentAccount(petId);
      showNotification('已标记为已拥有');
    }
    refreshAccounts();
  }, [refreshAccounts, showNotification]);

  // 批量标记宠物
  const batchToggleOwnership = useCallback((own: boolean) => {
    if (selectedBatchPets.length === 0) {
      showNotification('请先选择宠物', 'error');
      return;
    }
    if (own) {
      const result = accountManager.batchAddPetsToCurrentAccount(selectedBatchPets);
      showNotification(`成功标记 ${result.added} 只宠物为已拥有`);
    } else {
      const result = accountManager.batchRemovePetsFromCurrentAccount(selectedBatchPets);
      showNotification(`成功标记 ${result.removed} 只宠物为未拥有`);
    }
    setSelectedBatchPets([]);
    refreshAccounts();
  }, [selectedBatchPets, refreshAccounts, showNotification]);

  // 批量操作栏拖拽逻辑
  const handleBatchPanelMouseDown = useCallback((e: React.MouseEvent) => {
    // 只有点击标题栏才能拖拽
    if ((e.target as HTMLElement).closest('.batch-panel-header')) {
      setIsDraggingBatchPanel(true);
      batchPanelDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        initialX: batchPanelPos.x,
        initialY: batchPanelPos.y,
      };
      e.preventDefault();
    }
  }, [batchPanelPos]);

  const handleBatchPanelMouseMove = useCallback((e: MouseEvent) => {
    if (!isDraggingBatchPanel || !batchPanelDragRef.current) return;
    const dx = e.clientX - batchPanelDragRef.current.startX;
    const dy = e.clientY - batchPanelDragRef.current.startY;
    setBatchPanelPos({
      x: Math.max(0, Math.min(window.innerWidth - 200, batchPanelDragRef.current.initialX + dx)),
      y: Math.max(0, Math.min(window.innerHeight - 150, batchPanelDragRef.current.initialY + dy)),
    });
  }, [isDraggingBatchPanel]);

  const handleBatchPanelMouseUp = useCallback(() => {
    setIsDraggingBatchPanel(false);
    batchPanelDragRef.current = null;
  }, []);

  // 监听拖拽事件
  useEffect(() => {
    if (isDraggingBatchPanel) {
      window.addEventListener('mousemove', handleBatchPanelMouseMove);
      window.addEventListener('mouseup', handleBatchPanelMouseUp);
      return () => {
        window.removeEventListener('mousemove', handleBatchPanelMouseMove);
        window.removeEventListener('mouseup', handleBatchPanelMouseUp);
      };
    }
  }, [isDraggingBatchPanel, handleBatchPanelMouseMove, handleBatchPanelMouseUp]);

  // 导入宠物
  const handleImportPets = useCallback(() => {
    if (!importText.trim()) {
      showNotification('请输入宠物列表', 'error');
      return;
    }
    const { found, notFound } = accountManager.parsePetInput(importText);
    if (found.length > 0) {
      const result = accountManager.batchAddPetsToCurrentAccount(found);
      showNotification(`成功导入 ${result.added} 只宠物，${notFound.length} 只未找到`);
    } else {
      showNotification('未找到匹配的宠物', 'error');
    }
    setImportText('');
    setImportExportModal({ open: false, mode: 'import' });
    refreshAccounts();
  }, [importText, refreshAccounts, showNotification]);

  // 获取导出文本
  const getExportText = useCallback(() => {
    const petIds = accountManager.getCurrentAccountPetIds();
    if (exportFormat === 'id') {
      return petIds.join(', ');
    } else {
      return petIds.map(id => getPetById(id)?.name || id).join(', ');
    }
  }, [exportFormat]);

  // 复制到剪贴板（复制与降级逻辑统一走 utils/clipboard）
  const copyToClipboard = useCallback(async (text: string) => {
    const success = await copyTextToClipboard(text);
    if (success) {
      showNotification('已复制到剪贴板');
    } else {
      showNotification('复制失败', 'error');
    }
  }, [showNotification]);

  // 获取宠物图片URL（网络优先，失败用本地，支持缓存）
  const getPetImageUrl = useCallback((pet: Pet): string => {
    const skinIndex = selectedSkins[pet.id];
    const imageId = pet.imageId || pet.id;

    // 构建网络URL（皮肤/原皮选择规则统一在 petAssets 中维护）
    const networkUrl = getPetIconUrlWithSkin(imageId, pet.id, skinIndex, !!skinPets[pet.id]);

    // 本地备用路径
    const localUrl = `/roco-icons/pets/${imageId}.png`;

    // 如果网络图片已经缓存成功过，直接返回网络URL（浏览器会从缓存读取）
    // 如果网络图片未缓存过，仍然返回网络URL，让img标签尝试加载
    return networkUrl;
  }, [selectedSkins]);

  // 获取宠物图片URL（带缓存优化版本）
  // 如果网络图片之前加载成功过，直接返回网络URL；否则先尝试本地图片
  const getPetImageUrlWithCache = useCallback((pet: Pet): string => {
    const skinIndex = selectedSkins[pet.id];
    const imageId = pet.imageId || pet.id;

    // 构建网络URL（皮肤/原皮选择规则统一在 petAssets 中维护）
    const networkUrl = getPetIconUrlWithSkin(imageId, pet.id, skinIndex, !!skinPets[pet.id]);

    // 本地备用路径
    const localUrl = `/roco-icons/pets/${imageId}.png`;

    // 如果网络图片已经缓存成功过，直接返回网络URL（浏览器会从磁盘缓存读取）
    if (isImageCached(networkUrl)) {
      return networkUrl;
    }

    // 未缓存过，返回网络URL让浏览器尝试加载
    return networkUrl;
  }, [selectedSkins]);

  // 获取本地宠物图片URL（用于网络加载失败时）
  const getLocalPetImageUrl = useCallback((pet: Pet): string => {
    const imageId = pet.imageId || pet.id;
    return `/roco-icons/pets/${imageId}.png`;
  }, []);

  // 获取血脉图片URL（网络优先，失败用本地）
  const getTalentImageUrl = useCallback((talentId: number): string => {
    if (!talentId || talentId === 0) {
      return 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAiIGhlaWdodD0iMjAiIHZpZXdCb3g9IjAgMCAyMCAyMCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjIwIiBoZWlnaHQ9IjIwIiBmaWxsPSIjRkZGIiBzdHJva2U9IiM5OTkiIHN0cm9rZS13aWR0aD0iMSIgcng9IjIiLz4KPHBhdGggZD0iTTYgNkwxNCAxNE0xNCA2TDYgMTQiIHN0cm9rZT0iIzk5OSIgc3Ryb2tlLXdpZHRoPSIyIi8+Cjwvc3ZnPg==';
    }
    return getTalentIconUrl(talentId);
  }, []);

  // 获取本地血脉图片URL（用于网络加载失败时）
  const getLocalTalentImageUrl = useCallback((talentId: number): string => {
    if (!talentId || talentId === 0) {
      return 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAiIGhlaWdodD0iMjAiIHZpZXdCb3g9IjAgMCAyMCAyMCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjIwIiBoZWlnaHQ9IjIwIiBmaWxsPSIjRkZGIiBzdHJva2U9IiM5OTkiIHN0cm9rZS13aWR0aD0iMSIgcng9IjIiLz4KPHBhdGggZD0iTTYgNkwxNCAxNE0xNCA2TDYgMTQiIHN0cm9rZT0iIzk5OSIgc3Ryb2tlLXdpZHRoPSIyIi8+Cjwvc3ZnPg==';
    }
    return `/roco-icons/talents/${talentId}.png`;
  }, []);

  // 禁赛操作：统一处理右键菜单与面板按钮的「加入/移出禁赛」请求
  const toggleBanPet = useCallback((petId: number) => {
    // 情况一：当前生效的官方每周禁赛 → 允许移除，移除方式是记入剔除名单（接口数据本身不改动）
    if (activeOfficialBannedPets.includes(petId)) {
      setExcludedOfficialBans(prev => (prev.includes(petId) ? prev : [...prev, petId]));
      // 同步清理手动名单中的同名项：换周场景下该宠物可能曾被手动添加过，避免移除后仍有残留
      setBannedPets(prev => prev.filter(id => id !== petId));
      Live2DMessageHelper.showRocoSimulatorMessage('UNBAN_PET');
      showNotification('已移出官方每周禁赛');
      return;
    }

    // 情况二：曾被剔除的官方项再次被加入 → 撤销剔除记录，让它重新归属官方名单
    if (officialBannedPets.includes(petId)) {
      setExcludedOfficialBans(prev => prev.filter(id => id !== petId));
      Live2DMessageHelper.showRocoSimulatorMessage('BAN_PET');
      showNotification('已恢复到官方每周禁赛');
      return;
    }

    // 情况三：用户自定义禁赛 → 常规增删
    if (bannedPets.includes(petId)) {
      setBannedPets(prev => prev.filter(id => id !== petId));
      Live2DMessageHelper.showRocoSimulatorMessage('UNBAN_PET');
      showNotification('已移出禁赛列表');
    } else {
      setBannedPets(prev => [...prev, petId]);
      Live2DMessageHelper.showRocoSimulatorMessage('BAN_PET');
      showNotification('已添加到禁赛列表');
    }
  }, [showNotification, activeOfficialBannedPets, officialBannedPets, bannedPets]);

  // 添加到阵容
  const addToLineup = useCallback((petId: number, silent = false) => {
    // 禁赛宠物（含官方每周禁赛）不能进入阵容，此处统一拦截，覆盖点击、右键与批量添加等入口
    if (allBannedPets.includes(petId)) {
      const bannedPet = getPetById(petId);
      if (!silent) showNotification(`${bannedPet?.name || '该宠物'} 处于禁赛状态，无法加入阵容`, 'error');
      return false;
    }

    if (lineup.length >= 6) {
      if (!silent) {
        Live2DMessageHelper.showRocoSimulatorMessage('LINEUP_FULL');
        showNotification('阵容已满，最多6只宠物', 'error');
      }
      return false;
    }

    if (lineup.includes(petId)) {
      if (!silent) showNotification('该宠物已在阵容中', 'error');
      return false;
    }

    // 总魔力值上限 16：与页面说明保持一致，避免生成非法阵容
    const pet = getPetById(petId);
    const totalMagic = lineup.reduce((sum, id) => sum + (getPetById(id)?.magic || 0), 0);
    if (pet && totalMagic + pet.magic > 16) {
      if (!silent) showNotification('阵容总魔力值不能超过 16', 'error');
      return false;
    }

    // 检查互斥
    for (const existingId of lineup) {
      if (arePetsExclusive(petId, existingId)) {
        const pet1 = getPetById(petId);
        const pet2 = getPetById(existingId);
        if (!silent) {
          Live2DMessageHelper.showRocoSimulatorMessage('EXCLUSIVE_CONFLICT');
          showNotification(`${pet1?.name} 与 ${pet2?.name} 互斥，无法同时参赛`, 'error');
        }
        return false;
      }
    }

    // 如果宠物有血脉且未选择过，默认选择第一个血脉（部分宠物例外）
    const petTalents = getPetTalents(petId);
    if (petTalents.length > 0 && !selectedTalents[petId]) {
      // 定义需要默认选择第二个血脉的宠物ID列表
      const secondTalentDefaultPets = [3152, 3362];
      // 定义不需要默认选择血脉的宠物ID列表（戟叶蓼、雷嘉、洛一纪）
      const noTalentDefaultPets = [3298, 2817, 3034];
      
      // 判断当前宠物的血脉选择策略
      if (secondTalentDefaultPets.includes(petId)) {
        // 翡翠皇后和塞勒姆：默认选择第二个血脉
        setSelectedTalents(prev => ({
          ...prev,
          [petId]: petTalents[1],
        }));
      } else if (!noTalentDefaultPets.includes(petId)) {
        // 其他有血脉的宠物（除戟叶蓼、雷嘉、洛一纪外）：默认选择第一个血脉
        setSelectedTalents(prev => ({
          ...prev,
          [petId]: petTalents[0],
        }));
      }
      // 戟叶蓼、雷嘉、洛一纪：不自动选择血脉，保持为0（无血脉状态）
    }

    setLineup(prev => [...prev, petId]);
    if (!silent) {
      Live2DMessageHelper.showRocoSimulatorMessage('ADD_TO_LINEUP');
      showNotification('已添加到阵容');
    }
    return true;
  }, [lineup, selectedTalents, showNotification, allBannedPets]);

  // 从阵容移除
  const removeFromLineup = useCallback((petId: number) => {
    setLineup(prev => prev.filter(id => id !== petId));
    // 如果是自定义宠物，删除其信息
    setCustomPets(prev => {
      const newCustomPets = { ...prev };
      delete newCustomPets[petId];
      return newCustomPets;
    });
    Live2DMessageHelper.showRocoSimulatorMessage('REMOVE_FROM_LINEUP');
    showNotification('已从阵容移除');
  }, [showNotification]);

  // 拖拽排序 - 交换两个位置
  const handleDragStart = useCallback((index: number) => {
    setDraggedIndex(index);
    setHasDragged(false); // 重置拖拽标志
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent, index: number) => {
    e.preventDefault();
    setDragOverIndex(index);
    setHasDragged(true); // 标记发生了拖拽
  }, []);

  const handleDrop = useCallback((e: React.DragEvent, dropIndex: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === dropIndex) {
      setDraggedIndex(null);
      setDragOverIndex(null);
      setHasDragged(false);
      return;
    }

    // 交换位置
    setLineup(prev => {
      const newLineup = [...prev];
      const temp = newLineup[draggedIndex];
      newLineup[draggedIndex] = newLineup[dropIndex];
      newLineup[dropIndex] = temp;
      return newLineup;
    });

    setDraggedIndex(null);
    setDragOverIndex(null);
    setHasDragged(false);
    showNotification('位置已调整');
  }, [draggedIndex, showNotification]);

  const handleDragEnd = useCallback(() => {
    setDraggedIndex(null);
    setDragOverIndex(null);
    // 注意：不在此处重置 hasDragged，让 click 事件处理器读取它
  }, []);

  // 清空阵容
  const clearLineup = useCallback(() => {
    setLineup([]);
    setCustomPets({}); // 清空自定义宠物信息
    Live2DMessageHelper.showRocoSimulatorMessage('CLEAR_LINEUP');
    showNotification('阵容已清空');
  }, [showNotification]);

  // 添加自定义宠物到阵容
  const addCustomPetToLineup = useCallback(() => {
    const petId = parseInt(customPetId);
    if (isNaN(petId) || petId <= 0) {
      showNotification('请输入有效的宠物编号', 'error');
      return;
    }

    if (lineup.length >= 6) {
      showNotification('阵容已满，最多6只宠物', 'error');
      return;
    }

    if (lineup.includes(petId)) {
      showNotification('该宠物已在阵容中', 'error');
      return;
    }

    // 检查互斥
    for (const existingId of lineup) {
      if (arePetsExclusive(petId, existingId)) {
        const pet1Name = customPetName || `宠物#${petId}`;
        const pet2 = getPetById(existingId);
        showNotification(`${pet1Name} 与 ${pet2?.name || '未知宠物'} 互斥，无法同时参赛`, 'error');
        return;
      }
    }

    // 添加到阵容
    setLineup(prev => [...prev, petId]);
    
    // 保存自定义宠物信息
    setCustomPets(prev => ({
      ...prev,
      [petId]: {
        name: customPetName || `宠物#${petId}`,
        magic: customPetMagic,
      },
    }));
    
    showNotification(`已添加${customPetName || `宠物#${petId}`}到阵容`);
    
    // 重置输入并关闭模态框
    setCustomPetId('');
    setCustomPetName('');
    setCustomPetMagic(1);
    setShowCustomPetModal(false);
  }, [customPetId, customPetName, customPetMagic, lineup, showNotification]);

  // 清空禁赛（一键清空全部，含官方每周禁赛）
  const clearBanned = useCallback(() => {
    setBannedPets([]);
    // 官方项一并清掉：把当前生效的官方项全部记入剔除名单，使其不再显示
    setExcludedOfficialBans(prev => {
      const next = [...prev];
      activeOfficialBannedPets.forEach(id => {
        if (!next.includes(id)) next.push(id);
      });
      return next;
    });
    showNotification('已清空全部禁赛');
  }, [activeOfficialBannedPets, showNotification]);

  // 一键恢复官方每周禁赛：清空剔除名单，让接口下发的官方名单重新全部生效
  const restoreOfficialBans = useCallback(() => {
    if (excludedOfficialBans.length === 0) {
      showNotification('官方每周禁赛已是完整状态');
      return;
    }
    setExcludedOfficialBans([]);
    showNotification('已恢复官方每周禁赛');
  }, [excludedOfficialBans.length, showNotification]);

  // 切换外观
  const selectSkin = useCallback((petId: number, skinIndex: number) => {
    setSelectedSkins(prev => ({
      ...prev,
      [petId]: skinIndex,
    }));
    Live2DMessageHelper.showRocoSimulatorMessage('SWITCH_SKIN');
    showNotification('外观已切换');
    setModals(prev => ({ ...prev, skin: false }));
  }, [showNotification]);

  // 选择血脉
  const selectTalent = useCallback((petId: number, talentId: number) => {
    setSelectedTalents(prev => ({
      ...prev,
      [petId]: talentId,
    }));
    Live2DMessageHelper.showRocoSimulatorMessage('SELECT_TALENT');
    const pet = getPetById(petId);
    const talent = talentData.find(t => t.id === talentId);
    if (talentId === 0) {
      showNotification(`已为 ${pet?.name} 选择不携带血脉`);
    } else {
      showNotification(`已为 ${pet?.name} 选择血脉：${talent?.name}`);
    }
    setModals(prev => ({ ...prev, talent: false }));
  }, [showNotification]);

  // 批量添加禁赛
  const batchAddBanned = useCallback(() => {
    const inputs = batchInput.split(/[,，]/).map(item => item.trim().replace(/[.。]+$/, '')).filter(Boolean);
    let addedCount = 0;
    const notFound: string[] = [];
    // 已在禁赛名单中的宠物（含官方每周禁赛），单独统计以便给出准确提示
    const alreadyBanned: string[] = [];

    inputs.forEach(input => {
      const petId = parseInt(input);
      if (!isNaN(petId)) {
        const pet = getPetById(petId);
        if (!pet) {
          notFound.push(input);
        } else if (allBannedPets.includes(petId)) {
          alreadyBanned.push(pet.name);
        } else {
          setBannedPets(prev => [...prev, petId]);
          addedCount++;
        }
      } else {
        // 按名称匹配
        const pet = pets.find(p => p.name.includes(input));
        if (!pet) {
          notFound.push(input);
        } else if (allBannedPets.includes(pet.id)) {
          alreadyBanned.push(pet.name);
        } else {
          setBannedPets(prev => [...prev, pet.id]);
          addedCount++;
        }
      }
    });

    if (addedCount > 0) {
      showNotification(`成功添加 ${addedCount} 个宠物到禁赛列表`);
    }
    if (alreadyBanned.length > 0) {
      showNotification(`已在禁赛名单中: ${alreadyBanned.join(', ')}`, 'error');
    }
    if (notFound.length > 0) {
      showNotification(`未找到: ${notFound.join(', ')}`, 'error');
    }

    setBatchInput('');
    setModals(prev => ({ ...prev, batchBan: false }));
  }, [batchInput, allBannedPets, showNotification]);

  // 批量添加阵容 - 带输入验证和去重
  const batchAddLineup = useCallback(() => {
    // 解析输入并去重
    const inputs = batchInput.split(/[,，\n]/).map(item => item.trim()).filter(Boolean);
    const uniqueInputs = [...new Set(inputs)]; // 去重

    // 验证输入长度
    if (uniqueInputs.length === 0) {
      showNotification('请输入有效的宠物名称或编号', 'error');
      return;
    }

    // 检查阵容是否已满
    if (lineup.length >= 6) {
      showNotification('阵容已满，无法添加更多宠物', 'error');
      return;
    }

    const slots = Math.max(0, 6 - lineup.length);
    if (slots === 0) {
      showNotification('阵容已满，无法添加更多宠物', 'error');
      return;
    }

    let magicTotal = lineup.reduce((sum, id) => sum + (getPetById(id)?.magic || 0), 0);
    const accepted: Pet[] = [];
    const acceptedIds = new Set<number>(lineup);
    const failed: string[] = [];
    const alreadyInLineup: string[] = [];
    const overLimit: string[] = [];

    uniqueInputs.forEach(input => {
      const petId = parseInt(input);
      let pet: Pet | undefined;

      if (!isNaN(petId)) {
        pet = getPetById(petId);
      } else {
        // 优先精确匹配，再模糊匹配
        pet = pets.find(p => p.name === input) || pets.find(p => p.name.includes(input));
      }

      if (!pet) {
        failed.push(input);
        return;
      }
      if (acceptedIds.has(pet.id)) {
        alreadyInLineup.push(input);
        return;
      }
      if (allBannedPets.includes(pet.id)) {
        failed.push(input);
        return;
      }
      // 先按最终阵容做原子校验：数量、互斥、总魔力都在写入前判断
      if (accepted.length >= slots) {
        overLimit.push(input);
        return;
      }
      const prospectiveIds = [...lineup, ...accepted.map(p => p.id)];
      if (prospectiveIds.some(id => arePetsExclusive(pet!.id, id))) {
        failed.push(input);
        return;
      }
      if (magicTotal + pet.magic > 16) {
        overLimit.push(input);
        return;
      }

      accepted.push(pet);
      acceptedIds.add(pet.id);
      magicTotal += pet.magic;
    });

    // 一次性提交，避免循环中 addToLineup 读到旧的 lineup 闭包
    accepted.forEach(pet => addToLineup(pet.id, true));
    const addedCount = accepted.length;

    // 构建通知消息
    const messages: string[] = [];
    if (addedCount > 0) {
      messages.push(`成功添加 ${addedCount} 个宠物到阵容`);
    }
    if (alreadyInLineup.length > 0) {
      messages.push(`${alreadyInLineup.length} 个宠物已在阵容中`);
    }
    if (overLimit.length > 0) {
      messages.push(`${overLimit.length} 个超出数量或魔力上限: ${overLimit.join(', ')}`);
    }
    if (failed.length > 0) {
      messages.push(`${failed.length} 个未找到或不可用: ${failed.join(', ')}`);
    }

    if (messages.length > 0) {
      const hasError = failed.length > 0 || alreadyInLineup.length > 0 || overLimit.length > 0;
      showNotification(messages.join('；'), hasError ? 'error' : 'success');
    }

    setBatchInput('');
    setModals(prev => ({ ...prev, batchLineup: false }));
  }, [batchInput, addToLineup, showNotification, lineup, pets, allBannedPets]);

  // 计算总魔力值
  const totalMagic = useMemo(() => {
    return lineup.reduce((sum, petId) => {
      const pet = getPetById(petId);
      if (pet) {
        return sum + pet.magic;
      }
      // 对于自定义宠物，从 customPets 中获取费用
      const customPet = customPets[petId];
      return sum + (customPet?.magic || 1);
    }, 0);
  }, [lineup, customPets]);

  // 处理右键菜单 - 带边界检测
  const handleContextMenu = useCallback((e: React.MouseEvent, petId: number, context: 'list' | 'banned' | 'lineup') => {
    e.preventDefault();

    // 菜单尺寸估算
    const menuWidth = 150;
    const menuHeight = 200;

    // 边界检测 - 确保菜单不会超出屏幕
    let x = e.clientX;
    let y = e.clientY;

    // 如果右侧空间不足，菜单向左显示
    if (x + menuWidth > window.innerWidth) {
      x = x - menuWidth;
    }

    // 如果底部空间不足，菜单向上显示
    if (y + menuHeight > window.innerHeight) {
      y = y - menuHeight;
    }

    setContextMenu({
      visible: true,
      x,
      y,
      petId,
      context,
    });
  }, []);

  // 隐藏右键菜单
  const hideContextMenu = useCallback(() => {
    setContextMenu(prev => ({ ...prev, visible: false }));
  }, []);

  // 渲染宠物卡片
  const renderPetCard = useCallback((pet: Pet, context: 'list' | 'banned' | 'lineup' | 'hidden') => {
    const isBanned = allBannedPets.includes(pet.id);
    // 是否为当前生效的官方每周禁赛：用于在禁赛面板中额外加标记，与用户自定义禁赛区分
    const isOfficialBanned = activeOfficialBannedPets.includes(pet.id);
    const inLineup = lineup.includes(pet.id);
    const hasSkins = skinPets[pet.id] && skinPets[pet.id].length > 1;
    const hasTalents = getPetTalents(pet.id).length > 0;
    const selectedTalentId = selectedTalents[pet.id];
    const isLarge = context === 'banned' || context === 'lineup';
    const imgSize = isLarge ? 'w-14 h-14' : 'w-12 h-12';
    // 账号管理相关状态
    const isOwned = accountManager.hasPet(pet.id);
    const isBatchSelected = selectedBatchPets.includes(pet.id);
    const showBatchCheckbox = isBatchMode && (context === 'list' || context === 'hidden');

    // 处理宠物图片加载成功 - 标记缓存
    const handlePetImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
      const img = e.currentTarget;
      // 标记这张图片已经成功加载过，下次刷新时可以直接从缓存读取
      markImageAsCached(img.src);
    };

    // 处理宠物图片加载失败 - 切换到本地备用图片，最多重试2次
    const handlePetImageError = (e: React.SyntheticEvent<HTMLImageElement>) => {
      const img = e.currentTarget;
      const localUrl = getLocalPetImageUrl(pet);
      // 获取重试次数
      const retryCount = parseInt(img.dataset.retryCount || '0');

      if (img.src !== localUrl && retryCount < 2) {
        // 第一次失败，尝试本地备用图片
        img.dataset.retryCount = String(retryCount + 1);
        img.src = localUrl;
      } else if (retryCount >= 2) {
        // 重试2次后仍然失败，显示占位符
        img.classList.add('opacity-50');
        img.alt = `${pet.name} (图片加载失败)`;
      }
    };

    // 处理血脉图片加载失败
    const handleTalentImageError = (e: React.SyntheticEvent<HTMLImageElement>) => {
      const img = e.currentTarget;
      const localUrl = getLocalTalentImageUrl(selectedTalentId || 0);
      if (img.src !== localUrl) {
        img.src = localUrl;
      }
    };

    // 处理批量选择复选框点击
    const handleBatchCheckboxClick = (e: React.MouseEvent) => {
      e.stopPropagation();
      setSelectedBatchPets(prev => {
        if (prev.includes(pet.id)) {
          return prev.filter(id => id !== pet.id);
        } else {
          return [...prev, pet.id];
        }
      });
    };

    // 处理标记拥有状态点击
    const handleOwnershipClick = (e: React.MouseEvent) => {
      e.stopPropagation();
      togglePetOwnership(pet.id);
    };

    // 处理宠物卡片点击 - 添加到阵容或从阵容移除
    const handlePetCardClick = () => {
      // 批量模式下不处理点击
      if (isBatchMode) return;
      
      // 禁赛列表中的宠物不能添加
      if (context === 'banned') return;
      
      // 如果已在阵容中，点击移除
      if (inLineup) {
        removeFromLineup(pet.id);
        return;
      }
      
      // 添加到阵容
      addToLineup(pet.id);
    };

    // 只有宠物列表（list 和 hidden 上下文）使用 layout 动画
    const shouldUseLayout = context === 'list' || context === 'hidden';

    return (
      <motion.div
        key={`${context}-${pet.id}`}
        layout={shouldUseLayout}
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        whileHover={{ scale: 1.05 }}
        className={`relative flex flex-col items-center p-1 rounded-lg cursor-pointer transition-colors min-h-[80px] hover:bg-[var(--color-accent)]/10 [content-visibility:auto] [contain-intrinsic-size:96px] ${inLineup ? 'ring-2 ring-green-500 bg-green-500/10' : ''} ${isOwned && !isBatchMode ? (isDark ? 'bg-green-900/20' : 'bg-green-50/50') : ''} ${isBatchSelected ? 'ring-2 ring-[var(--color-primary)]' : ''}`}
        onClick={handlePetCardClick}
        role="button"
        tabIndex={0}
        aria-label={`${pet.name}，点击${inLineup ? '移出' : '加入'}阵容`}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handlePetCardClick();
          }
        }}
        onContextMenu={(e) => handleContextMenu(e, pet.id, context === 'banned' ? 'banned' : context === 'lineup' ? 'lineup' : 'list')}
      >
        {/* 批量选择复选框 - 选中态用主题主色 */}
        {showBatchCheckbox && (
          <div
            className="absolute top-0 left-0 z-10 w-5 h-5 rounded-full border-2 flex items-center justify-center cursor-pointer"
            style={{
              backgroundColor: isBatchSelected ? 'var(--color-primary)' : 'var(--color-card)',
              borderColor: isBatchSelected ? 'var(--color-primary)' : 'var(--color-border)',
            }}
            onClick={handleBatchCheckboxClick}
          >
            {isBatchSelected && (
              <svg className="w-3 h-3 text-[var(--color-primary-foreground)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
              </svg>
            )}
          </div>
        )}
        {/* 宠物图片 - 占位背景使用主题静默色 */}
        <div className={`relative flex-shrink-0 ${imgSize} rounded-lg bg-[var(--color-muted)]`}>
          <img
            src={getPetImageUrlWithCache(pet)}
            alt={pet.name}
            onLoad={handlePetImageLoad}
            onError={handlePetImageError}
            loading="lazy"
            decoding="async"
            className={`${imgSize} rounded-lg object-cover border-2 ${
              context === 'banned' ? 'border-red-500' :
              context === 'lineup' ? getMagicColor(pet.magic).border :
              isOwned ? 'border-green-400 dark:border-green-500' :
              'border-[var(--color-border)]'
            }`}
          />
          {/* 魔力值徽章 */}
          <span className={`absolute -top-1 -right-1 w-4 h-4 rounded-full ${getMagicColor(pet.magic).bg} ${getMagicColor(pet.magic).badge} text-[10px] flex items-center justify-center font-bold`}>
            {pet.magic}
          </span>
          {/* 禁赛标记 */}
          {isBanned && context !== 'banned' && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/50 rounded-lg">
              <span className="text-red-500 text-2xl font-bold">×</span>
            </div>
          )}
          {/* 官方每周禁赛标记 - 仅在禁赛面板中显示，用于区分官方名单与用户自定义名单 */}
          {context === 'banned' && isOfficialBanned && (
            <span
              className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center"
              title="官方每周禁赛"
            >
              周
            </span>
          )}
          {/* 血脉标记 */}
          {selectedTalentId && selectedTalentId !== 0 && (
            <div className="absolute -bottom-1 -left-1 w-4 h-4 rounded-full bg-[var(--color-card)] border border-orange-400 flex items-center justify-center">
              <img
                src={getTalentImageUrl(selectedTalentId)}
                alt="血脉"
                onError={handleTalentImageError}
                className="w-3 h-3 rounded-full"
              />
            </div>
          )}
          {/* 外观按钮 */}
          {hasSkins && showSkinButton && context === 'list' && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                setCurrentPetId(pet.id);
                setModals(prev => ({ ...prev, skin: true }));
              }}
              className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-orange-500 text-white text-[10px] flex items-center justify-center"
              title="切换外观"
              aria-label="切换外观"
            >
              <Palette className="h-2.5 w-2.5" strokeWidth={2.5} aria-hidden="true" />
            </button>
          )}
        </div>
        {/* 宠物名称 - 根据长度调整字体大小 */}
        <span
          className={`mt-1 leading-tight flex justify-center whitespace-nowrap w-full px-0.5 text-[var(--color-foreground)]`}
          style={{
            fontSize: pet.name.length > 5 ? '9px' : pet.name.length > 3 ? '10px' : '11px'
          }}
        >
          {pet.name}
        </span>
        {/* 触屏/键盘可用的更多操作入口（替代仅右键可用的菜单） */}
        <button
          type="button"
          aria-label={`更多操作：${pet.name}`}
          title="更多操作"
          onClick={(e) => {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            handleContextMenu(
              {
                preventDefault: () => undefined,
                clientX: rect.left,
                clientY: rect.bottom,
              } as React.MouseEvent,
              pet.id,
              context === 'banned' ? 'banned' : context === 'lineup' ? 'lineup' : 'list',
            );
          }}
          className="absolute bottom-0 right-0 px-1 text-[10px] leading-none text-[var(--color-muted-foreground)] hover:text-[var(--color-primary)]"
        >
          ⋯
        </button>
      </motion.div>
    );
  }, [allBannedPets, activeOfficialBannedPets, lineup, selectedTalents, showSkinButton, getPetImageUrl, getPetImageUrlWithCache, getTalentImageUrl, getLocalPetImageUrl, getLocalTalentImageUrl, handleContextMenu, isDark, getMagicColor, isBatchMode, selectedBatchPets, togglePetOwnership, addToLineup, removeFromLineup]);

  // 按魔力值分组的宠物
  const petsByMagic = useMemo(() => getPetsByMagic(), []);

  // 过滤后的宠物列表 - 使用防抖后的搜索词
  const filteredPetsByMagic = useMemo(() => {
    const query = debouncedSearchQuery.toLowerCase();
    const filtered: typeof petsByMagic = { 1: [], 2: [], 3: [], 4: [], 5: [] };

    Object.entries(petsByMagic).forEach(([magic, magicPets]) => {
      // 魔力值筛选
      if (magicFilter !== 'all' && magic !== magicFilter) {
        return;
      }

      filtered[parseInt(magic) as keyof typeof filtered] = magicPets.filter(pet => {
        // 搜索筛选 - 使用防抖后的搜索词
        if (debouncedSearchQuery.trim()) {
          return pet.name.toLowerCase().includes(query) ||
                 pet.id.toString().includes(query);
        }
        return true;
      }).filter(pet => {
        // 宠物拥有状态筛选
        if (ownershipFilter === 'owned') {
          return accountManager.hasPet(pet.id);
        } else if (ownershipFilter === 'unowned') {
          return !accountManager.hasPet(pet.id);
        }
        return true;
      });
    });

    return filtered;
  // 添加 currentAccount 到依赖项，确保切换账号时刷新宠物列表
  }, [petsByMagic, debouncedSearchQuery, magicFilter, ownershipFilter, currentAccount]);

  // 是否有搜索结果
  const hasSearchResults = useMemo(() => {
    return Object.values(filteredPetsByMagic).some(list => list.length > 0);
  }, [filteredPetsByMagic]);

  return (
    <div className="space-y-6" style={DESATURATED_PALETTE}>
      {/* 通知 - 位置下移防止被导航栏遮挡，保留语义色（成功绿/错误红） */}
      <AnimatePresence>
        {notification && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className={`fixed top-20 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-lg shadow-xl backdrop-blur-md ring-1 flex items-center gap-2.5 ${
              notification.type === 'success'
                ? 'bg-green-500/95 text-white ring-green-400/30'
                : 'bg-red-500/95 text-white ring-red-400/30'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-white/25 flex items-center justify-center text-xs font-bold flex-shrink-0">
              {notification.type === 'success' ? '✓' : '!'}
            </span>
            <span>{notification.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 左右七三分布局 - 手机端改为上下布局，阵容在上方 */}
      <div className="flex flex-col lg:flex-row gap-6 relative">
        {/* 手机端：阵容和禁赛在上方 / 桌面端：右侧 30% */}
        {/* 悬浮方式参考博客页左侧卡片：改用纯 CSS sticky 固定，
            滚动时平滑跟随、保留原有占位（避免旧版 JS 监听滚动 + position:fixed 带来的抖动与布局塌陷）；
            self-start 使 flex 子项高度收缩为内容高度，sticky 才能生效；
            限制最大高度为一屏减去顶部偏移，内容过高时在列内独立滚动，避免底部被视口裁掉 */}
        <div className="lg:w-[30%] lg:order-2 lg:sticky lg:top-24 lg:self-start lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
          <div className="space-y-4">
            {/* 阵容区域 - 保留绿色语义色（阵容=积极/已选），按钮统一主题色 */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className={`rounded-xl border-2 p-4 backdrop-blur-sm transition-colors ${
                isDark
                  ? 'border-green-400/40 bg-green-900/10'
                  : 'border-green-400/40 bg-green-50/50'
              }`}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className={`text-lg font-bold ${isDark ? 'text-green-400' : 'text-green-600'}`}>
                  阵容 ({lineup.length}/6)
                </h3>
                <div className="flex gap-1">
                  {/* 放大按钮 - 改用主题主色 */}
                  <button
                    onClick={() => setIsLineupExpanded(true)}
                    className="px-2 py-1 text-xs rounded transition-colors bg-[var(--color-primary)] hover:bg-[var(--color-accent)] text-[var(--color-primary-foreground)]"
                    title="放大查看阵容"
                  >
                    ⛶
                  </button>
                  <button
                    onClick={() => setModals(prev => ({ ...prev, batchLineup: true }))}
                    className="px-2 py-1 text-xs bg-green-500 hover:bg-green-600 text-white rounded transition-colors"
                    title="批量添加"
                  >
                    +
                  </button>
                  <button
                    onClick={() => setShowCustomPetModal(true)}
                    className="px-2 py-1 text-xs bg-[var(--color-primary)] hover:bg-[var(--color-accent)] text-[var(--color-primary-foreground)] rounded transition-colors"
                    title="自定义宠物"
                  >
                    自定义
                  </button>
                  <button
                    onClick={clearLineup}
                    className="px-2 py-1 text-xs bg-red-500 hover:bg-red-600 text-white rounded transition-colors"
                    title="清空"
                  >
                    ×
                  </button>
                </div>
              </div>

              {/* 魔力值统计 - 固定高度避免跳动 */}
              <div className="mb-4 h-[72px] sm:h-[76px] flex flex-col justify-center">
                <div className="flex items-center justify-center gap-2 text-lg font-bold">
                  <span className={totalMagic > 16 ? 'text-red-500' : 'text-green-500'}>{totalMagic}</span>
                  <span className="text-[var(--color-muted-foreground)]">/ 16</span>
                </div>
                <div className={`h-3 rounded-full overflow-hidden mt-2 ${isDark ? 'bg-[var(--color-muted)]' : 'bg-[var(--color-muted)]'}`}>
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.min(100, (totalMagic / 16) * 100)}%` }}
                    className={`h-full rounded-full ${totalMagic > 16 ? 'bg-gradient-to-r from-red-400 to-red-600' : 'bg-gradient-to-r from-green-400 to-green-600'}`}
                    transition={{ duration: 0.3 }}
                  />
                </div>
                <div className="h-5 mt-1 flex items-center justify-center">
                  {totalMagic > 16 && (
                    <p className="text-red-500 text-xs">魔力值超限</p>
                  )}
                </div>
              </div>

              {/* 阵容列表 - 固定高度避免跳动，使用主题边框色 */}
              {lineup.length === 0 ? (
                <div className={`grid grid-cols-6 gap-1 min-h-[64px] sm:min-h-[72px] md:min-h-[80px] items-center justify-items-center rounded-lg border-2 border-dashed ${
                  isDark
                    ? 'border-[var(--color-border)] text-[var(--color-muted-foreground)]'
                    : 'border-[var(--color-border)] text-[var(--color-muted-foreground)]'
                }`}>
                  <div className="col-span-6 text-center">
                    <p className="text-sm">点击宠物添加到阵容</p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-6 gap-1 min-h-[64px] sm:min-h-[72px] md:min-h-[80px]">
                  {lineup.map((petId, index) => {
                    // 尝试从数据中获取宠物，如果不存在则使用自定义宠物信息
                    let pet = getPetById(petId);
                    if (!pet) {
                      // 使用已保存的自定义宠物信息，或创建默认对象
                      const customPetInfo = customPets[petId];
                      pet = {
                        id: petId,
                        name: customPetInfo?.name || `宠物#${petId}`,
                        magic: customPetInfo?.magic || 1,
                      };
                    }

                    // 处理阵容宠物图片加载失败
                    const handleLineupPetImageError = (e: React.SyntheticEvent<HTMLImageElement>) => {
                      const img = e.currentTarget;
                      const localUrl = `/roco-icons/pets/${pet.imageId || pet.id}.png`;
                      if (img.src !== localUrl) {
                        img.src = localUrl;
                      }
                    };
                    
                    // 处理阵容宠物血脉图片加载失败
                    const selectedTalentId = selectedTalents[pet.id];
                    const handleLineupTalentImageError = (e: React.SyntheticEvent<HTMLImageElement>) => {
                      const img = e.currentTarget;
                      const localUrl = `/roco-icons/talents/${selectedTalentId}.png`;
                      if (img.src !== localUrl) {
                        img.src = localUrl;
                      }
                    };
                    
                    // 获取宠物图片URL
                    const getLineupPetImageUrl = () => {
                      const skinIndex = selectedSkins[pet.id];
                      const imageId = pet.imageId || pet.id;
                      return getPetIconUrlWithSkin(imageId, pet.id, skinIndex, !!skinPets[pet.id]);
                    };
                    
                    const isLineupDragged = draggedIndex === index;
                    const isLineupDragOver = dragOverIndex === index;

                    return (
                      <motion.div
                        key={`lineup-${pet.id}`}
                        whileHover={{ scale: 1.05 }}
                        draggable
                        onDragStart={() => handleDragStart(index)}
                        onDragOver={(e) => handleDragOver(e, index)}
                        onDrop={(e) => handleDrop(e, index)}
                        onDragEnd={handleDragEnd}
                        className={`relative flex flex-col items-center justify-center p-1 rounded-lg cursor-move transition-all aspect-square hover:bg-[var(--color-accent)]/10 ${isLineupDragged ? 'opacity-60' : ''} ${isLineupDragOver ? 'ring-2 ring-green-400 bg-green-400/20' : ''}`}
                        onClick={() => {
                          // 只有没有发生拖拽时才移除宠物
                          if (!hasDragged) {
                            removeFromLineup(pet.id);
                          }
                          // 重置拖拽标志
                          setHasDragged(false);
                        }}
                        title="点击移除，拖拽排序"
                      >
                        {/* 宠物图片 */}
                        <div className="relative flex-shrink-0">
                          <img
                            src={getLineupPetImageUrl()}
                            alt={pet.name}
                            onError={handleLineupPetImageError}
                            className={`w-10 h-10 sm:w-11 sm:h-11 rounded-lg object-cover border-2 ${getMagicColor(pet.magic).border}`}
                          />
                          {/* 魔力值徽章 */}
                          <span className={`absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full ${getMagicColor(pet.magic).bg} ${getMagicColor(pet.magic).badge} text-[8px] flex items-center justify-center font-bold`}>
                            {pet.magic}
                          </span>
                          {/* 血脉标记 */}
                          {selectedTalentId && selectedTalentId !== 0 && (
                            <div className="absolute -bottom-0.5 -left-0.5 w-4 h-4 rounded-full bg-[var(--color-card)] border border-orange-400 flex items-center justify-center">
                              <img
                                src={getTalentIconUrl(selectedTalentId)}
                                alt="血脉"
                                onError={handleLineupTalentImageError}
                                className="w-2.5 h-2.5 rounded-full"
                              />
                            </div>
                          )}
                        </div>
                        {/* 宠物名称 - 根据长度调整字体大小 */}
                        <span
                          className={`mt-1 leading-tight flex justify-center whitespace-nowrap w-full px-0.5 text-[var(--color-foreground)]`}
                          style={{
                            fontSize: pet.name.length > 5 ? '8px' : pet.name.length > 3 ? '9px' : '10px'
                          }}
                        >
                          {pet.name}
                        </span>
                      </motion.div>
                    );
                  })}
                </div>
              )}

              {/* 操作按钮 - 外观保留橙色语义（装饰），互斥规则用主题主色 */}
              <div className="mt-4 flex gap-2">
                <button
                  onClick={() => setShowSkinButton(prev => !prev)}
                  className={`flex-1 px-2 py-1.5 text-xs rounded transition-colors ${
                    showSkinButton
                      ? 'bg-amber-600 text-white'
                      : 'bg-amber-500 text-white hover:bg-amber-600'
                  }`}
                >
                  {showSkinButton ? '隐藏外观' : '显示外观'}
                </button>
                <button
                  onClick={() => setModals(prev => ({ ...prev, rules: true }))}
                  className="flex-1 px-2 py-1.5 text-xs bg-[var(--color-primary)] hover:bg-[var(--color-accent)] text-[var(--color-primary-foreground)] rounded transition-colors"
                >
                  互斥规则
                </button>
              </div>
            </motion.div>

            {/* 禁赛宠物区域 - 保留红色语义色（禁赛=危险/警示），链接用主题主色 */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className={`rounded-xl border-2 border-red-400/40 p-4 ${isDark ? 'bg-red-900/10' : 'bg-red-50/50'} backdrop-blur-sm`}
            >
              <div className="flex items-center justify-between mb-2">
                <h3 className={`text-lg font-bold ${isDark ? 'text-red-400' : 'text-red-600'}`}>
                  禁赛 ({allBannedPets.length})
                </h3>
                <div className="flex gap-1">
                  {/* 一键恢复官方每周禁赛：仅在存在被移除的官方项时出现，避免无意义占位 */}
                  {excludedOfficialBans.length > 0 && (
                    <button
                      onClick={restoreOfficialBans}
                      className="px-2 py-1 text-xs bg-[var(--color-primary)] hover:opacity-90 text-white rounded transition-colors"
                      title={`恢复官方每周禁赛（已移除 ${excludedOfficialBans.length} 个）`}
                    >
                      ↺
                    </button>
                  )}
                  <button
                    onClick={() => setModals(prev => ({ ...prev, batchBan: true }))}
                    className="px-2 py-1 text-xs bg-green-500 hover:bg-green-600 text-white rounded transition-colors"
                    title="批量添加"
                  >
                    +
                  </button>
                  <button
                    onClick={clearBanned}
                    className="px-2 py-1 text-xs bg-red-500 hover:bg-red-600 text-white rounded transition-colors"
                    title="清空"
                  >
                    ×
                  </button>
                </div>
              </div>
              {allBannedPets.length === 0 ? (
                <p className={`text-center py-4 text-sm text-[var(--color-muted-foreground)]`}>
                  暂无禁赛宠物
                </p>
              ) : (
                <div className="grid grid-cols-4 gap-2">
                  {allBannedPets.map(petId => {
                    const pet = getPetById(petId);
                    return pet ? renderPetCard(pet, 'banned') : null;
                  })}
                </div>
              )}
              {/* 官方每周更新链接 - 使用主题主色 */}
              <div className="mt-3 pt-3 border-t border-red-400/20 text-right">
                <a
                  href="https://roco.qq.com/webplat/info/news_version3/397/11016/11018/m8583/list_1.shtml"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs underline hover:no-underline text-[var(--color-primary)] hover:text-[var(--color-accent)]"
                >
                  查看官方每周更新 →
                </a>
              </div>
            </motion.div>
          </div>
        </div>

        {/* 左侧 70% - 宠物列表 */}
        <div className="lg:w-[70%] lg:order-1">
          {/* 宠物列表卡片 - 使用主题卡片色和边框色 */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="rounded-xl border border-[var(--color-border)] bg-[var(--color-card)]/50 backdrop-blur-sm p-4">
            {/* 标题、搜索框和魔力值筛选 */}
            <div className="flex flex-col gap-4 mb-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                {/* 账号切换器 */}
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-[var(--color-foreground)]">宠物列表</h3>
                  <div className="relative">
                    <button
                      onClick={() => setShowAccountDropdown(prev => !prev)}
                      className="flex items-center gap-1 px-2 py-1 text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] text-[var(--color-foreground)] hover:bg-[var(--color-muted)] transition-colors"
                    >
                      <span className="max-w-[80px] truncate">{currentAccount || '默认账号'}</span>
                      <svg className={`w-3 h-3 transition-transform ${showAccountDropdown ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                      </svg>
                    </button>
                    {/* 账号下拉菜单 - 使用主题卡片色 */}
                    {showAccountDropdown && (
                      <div className="absolute top-full left-0 mt-1 z-20 rounded-lg shadow-xl py-1 min-w-[140px] bg-[var(--color-card)] border border-[var(--color-border)]">
                        {accounts.map(account => (
                          <div key={account.name} className="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--color-muted)] whitespace-nowrap">
                            <button
                              onClick={() => handleSwitchAccount(account.name)}
                              className={`text-left text-sm whitespace-nowrap ${
                                account.name === currentAccount
                                  ? 'text-[var(--color-primary)] font-medium'
                                  : 'text-[var(--color-foreground)]'
                              }`}
                            >
                              {account.name} ({account.petIds.length})
                            </button>
                            {accounts.length > 1 && (
                              <button
                                onClick={() => handleDeleteAccount(account.name)}
                                className="ml-2 text-red-500 hover:text-red-600 text-xs flex-shrink-0"
                                title="删除账号"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        ))}
                        {/* 新建账号输入框 */}
                        {showNewAccountInput ? (
                          <div className="px-3 py-1.5 flex items-center gap-1">
                            <input
                              type="text"
                              value={newAccountName}
                              onChange={(e) => setNewAccountName(e.target.value)}
                              placeholder="账号名称"
                              className="flex-1 px-2 py-1 text-xs rounded border border-[var(--color-border)] bg-[var(--color-card)] text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)]"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleCreateAccount();
                                if (e.key === 'Escape') {
                                  setShowNewAccountInput(false);
                                  setNewAccountName('');
                                }
                              }}
                              autoFocus
                            />
                            <button
                              onClick={handleCreateAccount}
                              className="text-green-500 hover:text-green-600 text-xs"
                              title="确认"
                            >
                              ✓
                            </button>
                            <button
                              onClick={() => {
                                setShowNewAccountInput(false);
                                setNewAccountName('');
                              }}
                              className="text-red-500 hover:text-red-600 text-xs"
                              title="取消"
                            >
                              ×
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setShowNewAccountInput(true)}
                            className="w-full text-left px-3 py-1.5 text-sm text-[var(--color-primary)] hover:bg-[var(--color-muted)]"
                          >
                            + 新建账号
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="搜索宠物名称或ID..."
                    className="w-full sm:w-64 px-4 py-2 pl-10 rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] text-sm text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/20 transition-colors"
                  />
                  <svg
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-muted-foreground)]"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20"
                    >
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  )}
                </div>
              </div>

              {/* 魔力值筛选按钮和账号管理操作 */}
              <div className="flex flex-wrap items-center gap-2">
                {MAGIC_FILTERS.map(filter => (
                  <button
                    key={filter.value}
                    onClick={() => setMagicFilter(filter.value)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-full transition-all ${
                      magicFilter === filter.value
                        ? `${isDark ? filter.color.dark : filter.color.light} ${isDark ? filter.badge.dark : filter.badge.light} shadow-md`
                        : 'bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20'
                    }`}
                  >
                    {filter.label}
                  </button>
                ))}
                {/* 分隔线 - 使用主题边框色 */}
                <div className="w-px h-5 mx-1 bg-[var(--color-border)]" />
                {/* 宠物拥有状态筛选 - 已拥有 */}
                <button
                  onClick={() => setOwnershipFilter(prev => prev === 'owned' ? 'all' : 'owned')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-full transition-all ${
                    ownershipFilter === 'owned'
                      ? 'bg-green-500 text-white shadow-md'
                      : 'bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20'
                  }`}
                  title={ownershipFilter === 'owned' ? '显示全部宠物' : '只显示已拥有的宠物'}
                >
                  {ownershipFilter === 'owned' ? '✓ 已拥有' : '已拥有'}
                </button>
                {/* 宠物拥有状态筛选 - 未拥有 */}
                <button
                  onClick={() => setOwnershipFilter(prev => prev === 'unowned' ? 'all' : 'unowned')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-full transition-all ${
                    ownershipFilter === 'unowned'
                      ? 'bg-red-500 text-white shadow-md'
                      : 'bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20'
                  }`}
                  title={ownershipFilter === 'unowned' ? '显示全部宠物' : '只显示未拥有的宠物'}
                >
                  {ownershipFilter === 'unowned' ? '✗ 未拥有' : '未拥有'}
                </button>
                {/* 批量选择按钮 - 选中态用主题主色 */}
                <button
                  onClick={() => {
                    setIsBatchMode(prev => !prev);
                    setSelectedBatchPets([]);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-full transition-all ${
                    isBatchMode
                      ? 'bg-[var(--color-primary)] text-[var(--color-primary-foreground)] shadow-md'
                      : 'bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20'
                  }`}
                >
                  {isBatchMode ? '✓ 批量' : '批量'}
                </button>
                {/* 导入/导出按钮 */}
                <button
                  onClick={() => setImportExportModal({ open: true, mode: 'import' })}
                  className="px-3 py-1.5 text-xs font-medium rounded-full transition-all bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20"
                  title="导入/导出宠物列表"
                >
                  导入/导出
                </button>
              </div>
            </div>

            {/* 搜索结果提示 - 使用主题次要文字色 */}
            {searchQuery && !hasSearchResults && (
              <div className="text-center py-8 text-[var(--color-muted-foreground)]">
                <p>未找到匹配的宠物</p>
                <p className="text-sm mt-1">请尝试其他关键词</p>
              </div>
            )}

            <div className="space-y-4">
              {[5, 4, 3, 2, 1].map(magic => {
                const magicPets = filteredPetsByMagic[magic] || [];
                const visiblePets = magicPets.filter(p => !isPetHidden(p.id));
                const hiddenMagicPets = magic === 1 ? magicPets.filter(p => isPetHidden(p.id)) : [];

                if (visiblePets.length === 0 && hiddenMagicPets.length === 0) return null;

                return (
                  <div key={magic} className="flex items-start gap-4">
                    <div className="w-8 flex-shrink-0 pt-2 text-center">
                      <div className={`text-2xl font-bold leading-none ${getMagicColor(magic).text}`}>{magic}</div>
                      <div className="text-[10px] text-[var(--color-muted-foreground)] mt-1">{visiblePets.length}</div>
                    </div>
                    <div className="grid grid-cols-5 sm:grid-cols-6 md:grid-cols-7 lg:grid-cols-9 xl:grid-cols-11 gap-3 flex-1">
                      {visiblePets.map(pet => renderPetCard(pet, 'list'))}
                      {magic === 1 && hiddenMagicPets.length > 0 && (
                        <>
                          {!showHiddenPets ? (
                            <button
                              onClick={() => setShowHiddenPets(true)}
                              className="w-[72px] h-[72px] rounded-lg border-2 border-dashed flex items-center justify-center text-xl border-[var(--color-border)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)]"
                              title="展开更多宠物"
                            >
                              ⋯
                            </button>
                          ) : (
                            <>
                              {hiddenMagicPets.map(pet => renderPetCard(pet, 'hidden'))}
                              <button
                                onClick={() => setShowHiddenPets(false)}
                                className={`w-[72px] h-[72px] rounded-lg border-2 border-dashed flex items-center justify-center text-xl ${
                                  isDark ? 'border-[var(--color-border)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)]' : 'border-[var(--color-border)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)]'
                                }`}
                                title="收起"
                              >
                                −
                              </button>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        </div>

      </div>

      {/* 右键菜单 - 使用主题卡片色，菜单项hover保留语义色 */}
      {contextMenu.visible && contextMenu.petId && (
        <div
          className="fixed z-50 rounded-lg shadow-xl py-2 min-w-[150px] bg-[var(--color-card)] border border-[var(--color-border)]"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={hideContextMenu}
        >
          {contextMenu.context !== 'banned' && !allBannedPets.includes(contextMenu.petId) && (
            <button
              onClick={() => toggleBanPet(contextMenu.petId!)}
              className={`w-full px-4 py-2 text-left text-sm hover:bg-red-500/10 text-red-500`}
            >
              加入禁赛
            </button>
          )}
          {contextMenu.context === 'banned' || allBannedPets.includes(contextMenu.petId) ? (
            // 官方项与用户自定义项均可移出；官方项移除后可通过面板的「恢复」按钮找回
            <button
              onClick={() => toggleBanPet(contextMenu.petId!)}
              className={`w-full px-4 py-2 text-left text-sm hover:bg-green-500/10 text-green-500`}
            >
              移出禁赛
            </button>
          ) : null}
          <div className="my-1 h-px bg-[var(--color-border)]" />
          {contextMenu.context !== 'lineup' && !lineup.includes(contextMenu.petId) && (
            <button
              onClick={() => addToLineup(contextMenu.petId!)}
              className={`w-full px-4 py-2 text-left text-sm hover:bg-green-500/10 text-green-500`}
            >
              加入阵容
            </button>
          )}
          {contextMenu.context === 'lineup' || lineup.includes(contextMenu.petId) ? (
            <button
              onClick={() => removeFromLineup(contextMenu.petId!)}
              className={`w-full px-4 py-2 text-left text-sm hover:bg-orange-500/10 text-orange-500`}
            >
              移出阵容
            </button>
          ) : null}
          {skinPets[contextMenu.petId] && skinPets[contextMenu.petId].length > 1 && (
            <>
              <div className="my-1 h-px bg-[var(--color-border)]" />
              <button
                onClick={() => {
                  setCurrentPetId(contextMenu.petId);
                  setModals(prev => ({ ...prev, skin: true }));
                }}
                className={`w-full px-4 py-2 text-left text-sm hover:bg-orange-500/10 text-orange-500`}
              >
                切换外观
              </button>
            </>
          )}
          {getPetTalents(contextMenu.petId).length > 0 && (
            <>
              <div className="my-1 h-px bg-[var(--color-border)]" />
              <button
                onClick={() => {
                  setCurrentPetId(contextMenu.petId);
                  setModals(prev => ({ ...prev, talent: true }));
                }}
                className={`w-full px-4 py-2 text-left text-sm hover:bg-purple-500/10 text-purple-500`}
              >
                选择血脉
              </button>
            </>
          )}
          {/* 标记拥有状态 */}
          {(contextMenu.context === 'list' || contextMenu.context === 'hidden') && (
            <>
              <div className="my-1 h-px bg-[var(--color-border)]" />
              {accountManager.hasPet(contextMenu.petId!) ? (
                <button
                  onClick={() => {
                    accountManager.removePetFromCurrentAccount(contextMenu.petId!);
                    refreshAccounts();
                    showNotification('已标记为未拥有');
                  }}
                  className={`w-full px-4 py-2 text-left text-sm hover:bg-red-500/10 text-red-500`}
                >
                  标记为未拥有
                </button>
              ) : (
                <button
                  onClick={() => {
                    accountManager.addPetToCurrentAccount(contextMenu.petId!);
                    refreshAccounts();
                    showNotification('已标记为已拥有');
                  }}
                  className={`w-full px-4 py-2 text-left text-sm hover:bg-green-500/10 text-green-500`}
                >
                  标记为已拥有
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* 点击其他地方隐藏右键菜单 */}
      {contextMenu.visible && (
        <div className="fixed inset-0 z-40" onClick={hideContextMenu} />
      )}

      {/* 批量操作栏 - 可拖拽，悬浮在页面上 */}
      {isBatchMode && (
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.8, opacity: 0 }}
          style={{
            left: `${batchPanelPos.x}px`,
            top: `${batchPanelPos.y}px`,
          }}
          onMouseDown={handleBatchPanelMouseDown}
          className={`fixed z-[10003] px-3 py-2 rounded-xl shadow-2xl border max-w-[280px] cursor-default select-none bg-[var(--color-card)]/95 border-[var(--color-border)] backdrop-blur-sm ${isDraggingBatchPanel ? 'cursor-move' : ''}`}
        >
          {/* 拖拽标题栏 */}
          <div className="batch-panel-header flex items-center justify-between mb-2 cursor-move">
            <span className="text-xs font-medium text-[var(--color-foreground)]">
              已选 <span className="text-[var(--color-primary)] font-bold">{selectedBatchPets.length}</span>
            </span>
            <button
              onClick={() => {
                setIsBatchMode(false);
                setSelectedBatchPets([]);
              }}
              className="w-5 h-5 rounded-full flex items-center justify-center text-xs bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20"
              title="退出批量模式"
            >
              ×
            </button>
          </div>

          {/* 快捷操作 - 全选/清空使用主题次要色 */}
          <div className="flex items-center gap-1 mb-2">
            <button
              onClick={() => {
                // 全选当前可见的所有宠物
                const allVisiblePetIds: number[] = [];
                Object.values(filteredPetsByMagic).forEach(list => {
                  list.forEach(pet => {
                    if (!allVisiblePetIds.includes(pet.id)) {
                      allVisiblePetIds.push(pet.id);
                    }
                  });
                });
                setSelectedBatchPets(allVisiblePetIds);
              }}
              className="flex-1 px-2 py-1 text-[10px] rounded transition-colors bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20"
            >
              全选
            </button>
            <button
              onClick={() => setSelectedBatchPets([])}
              className="flex-1 px-2 py-1 text-[10px] rounded transition-colors bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20"
            >
              清空
            </button>
          </div>

          {/* 主要操作按钮 */}
          <div className="flex flex-col gap-1">
            <button
              onClick={() => batchToggleOwnership(true)}
              className="w-full px-2 py-1.5 text-[11px] bg-green-500 hover:bg-green-600 text-white rounded transition-colors"
            >
              标记为已拥有
            </button>
            <button
              onClick={() => batchToggleOwnership(false)}
              className="w-full px-2 py-1.5 text-[11px] bg-red-500 hover:bg-red-600 text-white rounded transition-colors"
            >
              标记为未拥有
            </button>
          </div>
        </motion.div>
      )}

      {/* 外观选择模态框 */}
      {modals.skin && currentPetId && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={() => setModals(prev => ({ ...prev, skin: false }))}>
          <div className={`rounded-xl p-6 max-w-lg w-full max-h-[80vh] overflow-y-auto bg-[var(--color-card)]`} onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className={`text-xl font-bold text-[var(--color-foreground)]`}>选择外观</h3>
              <button
                onClick={() => setModals(prev => ({ ...prev, skin: false }))}
                className="w-8 h-8 rounded-full flex items-center justify-center transition-colors bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20 hover:text-[var(--color-foreground)]"
                title="关闭"
              >
                ×
              </button>
            </div>
            <div className="grid grid-cols-3 gap-4">
              {skinPets[currentPetId]?.map((skinName, index) => {
                const pet = getPetById(currentPetId);
                if (!pet) return null;
                const isSelected = (selectedSkins[currentPetId] || 0) === index;
                const imageId = pet.imageId || pet.id;
                // 网络URL（index 0 为原皮，其余为对应序号皮肤）
                const networkUrl = index === 0
                  ? getPetIconUrl(imageId)
                  : getPetSkinIconUrl(pet.id, index);
                // 本地备用URL
                const localUrl = `/roco-icons/pets/${imageId}.png`;

                const handleImageError = (e: React.SyntheticEvent<HTMLImageElement>) => {
                  const img = e.currentTarget;
                  if (img.src !== localUrl) {
                    img.src = localUrl;
                  }
                };

                return (
                  <button
                    key={index}
                    onClick={() => selectSkin(currentPetId, index)}
                    className={`relative flex flex-col items-center p-3 rounded-lg border-2 transition-all ${
                      isSelected
                        ? 'border-green-500 bg-green-500/10'
                        : isDark
                        ? 'border-[var(--color-border)] hover:border-[var(--color-primary)]'
                        : 'border-[var(--color-border)] hover:border-[var(--color-primary)]'
                    }`}
                  >
                    <img
                      src={networkUrl}
                      alt={skinName}
                      onError={handleImageError}
                      className="w-16 h-16 rounded-lg object-cover mb-2"
                    />
                    <span className={`text-sm text-center text-[var(--color-foreground)]`}>{skinName}</span>
                    {isSelected && (
                      <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-green-500 text-white flex items-center justify-center shadow-md">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                        </svg>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 血脉选择模态框 */}
      {modals.talent && currentPetId && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={() => setModals(prev => ({ ...prev, talent: false }))}>
          <div className={`rounded-xl p-6 max-w-lg w-full max-h-[80vh] overflow-y-auto bg-[var(--color-card)]`} onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className={`text-xl font-bold text-[var(--color-foreground)]`}>选择血脉</h3>
              <button
                onClick={() => setModals(prev => ({ ...prev, talent: false }))}
                className="w-8 h-8 rounded-full flex items-center justify-center transition-colors bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20 hover:text-[var(--color-foreground)]"
                title="关闭"
              >
                ×
              </button>
            </div>
            <div className="space-y-3">
              <button
                onClick={() => selectTalent(currentPetId, 0)}
                className={`w-full flex items-center gap-4 p-3 rounded-lg border-2 transition-all ${
                  (selectedTalents[currentPetId] || 0) === 0
                    ? 'border-green-500 bg-green-500/10'
                    : 'border-[var(--color-border)] hover:border-[var(--color-primary)]'
                }`}
              >
                <img src={getTalentImageUrl(0)} alt="不携带" className="w-10 h-10 rounded-lg" />
                <div className="text-left">
                  <div className={`font-medium text-[var(--color-foreground)]`}>不携带血脉</div>
                  <div className={`text-sm text-[var(--color-muted-foreground)]`}>参赛时不携带任何血脉</div>
                </div>
              </button>
              {getPetTalents(currentPetId).map(talentId => {
                const talent = talentData.find(t => t.id === talentId);
                if (!talent) return null;
                const isSelected = selectedTalents[currentPetId] === talentId;
                const networkUrl = getTalentIconUrl(talentId);
                const localUrl = `/roco-icons/talents/${talentId}.png`;

                const handleTalentModalError = (e: React.SyntheticEvent<HTMLImageElement>) => {
                  const img = e.currentTarget;
                  if (img.src !== localUrl) {
                    img.src = localUrl;
                  }
                };

                return (
                  <button
                    key={talentId}
                    onClick={() => selectTalent(currentPetId, talentId)}
                    className={`w-full flex items-start gap-4 p-3 rounded-lg border-2 transition-all ${
                      isSelected
                        ? 'border-green-500 bg-green-500/10'
                        : isDark
                        ? 'border-[var(--color-border)] hover:border-[var(--color-primary)]'
                        : 'border-[var(--color-border)] hover:border-[var(--color-primary)]'
                    }`}
                  >
                    <img
                      src={networkUrl}
                      alt={talent.name}
                      onError={handleTalentModalError}
                      className="w-10 h-10 rounded-lg flex-shrink-0"
                    />
                    <div className="text-left flex-1">
                      <div className={`font-medium text-[var(--color-foreground)]`}>{talent.name}</div>
                      <div className={`text-sm text-[var(--color-muted-foreground)]`}>{talent.effect}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 互斥规则模态框 */}
      {modals.rules && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setModals(prev => ({ ...prev, rules: false }))}>
          <div className={`rounded-xl p-6 max-w-2xl w-full max-h-[80vh] overflow-y-auto bg-[var(--color-card)]`} onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className={`text-xl font-bold text-[var(--color-foreground)]`}>互斥规则说明</h3>
              <button
                onClick={() => setModals(prev => ({ ...prev, rules: false }))}
                className="w-8 h-8 rounded-full flex items-center justify-center transition-colors bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20 hover:text-[var(--color-foreground)]"
                title="关闭"
              >
                ×
              </button>
            </div>
            <div className="space-y-4">
              {exclusiveGroups.map((group, index) => (
                <div key={index} className="p-4 rounded-lg bg-[var(--color-muted)]/50">
                  <div className="font-medium mb-2 text-[var(--color-primary)]">互斥组 {index + 1}</div>
                  <div className="flex flex-wrap gap-2">
                    {group.map(petId => {
                      const pet = getPetById(petId);
                      if (!pet) return null;
                      const localIcon = `/roco-icons/pets/${pet.imageId || pet.id}.png`;
                      return (
                        <span key={petId} className="flex items-center gap-1.5 pl-1 pr-3 py-1 rounded-full text-sm bg-[var(--color-card)] text-[var(--color-foreground)] border border-[var(--color-border)]">
                          <img
                            src={getPetIconUrl(pet.imageId || pet.id)}
                            alt={pet.name}
                            onError={(e) => {
                              const img = e.currentTarget;
                              if (img.src !== localIcon) img.src = localIcon;
                            }}
                            className="w-6 h-6 rounded-full object-cover"
                          />
                          {pet.name}
                        </span>
                      );
                    })}
                  </div>
                  <p className="text-sm mt-2 text-[var(--color-muted-foreground)]">这些宠物不可同时参赛</p>
                </div>
              ))}
            </div>
            <div className={`mt-4 p-4 rounded-lg ${isDark ? 'bg-green-900/20' : 'bg-green-50'}`}>
              <p className={`text-sm ${isDark ? 'text-green-400' : 'text-green-600'}`}>
                <strong>规则说明：</strong>同一互斥组内的宠物不可同时出现在阵容中。当您尝试添加互斥宠物时，系统会提示冲突信息。
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 批量添加禁赛模态框 */}
      {modals.batchBan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setModals(prev => ({ ...prev, batchBan: false }))}>
          <div className={`rounded-xl p-6 max-w-md w-full bg-[var(--color-card)]`} onClick={e => e.stopPropagation()}>
            <h3 className={`text-xl font-bold mb-4 text-[var(--color-foreground)]`}>批量添加禁赛宠物</h3>
            <textarea
              value={batchInput}
              onChange={(e) => setBatchInput(e.target.value)}
              placeholder="输入宠物序号/名称，多个请用逗号分隔&#10;例如：2585, 2810, 海芙约忒, 巴哈姆特"
              className={`w-full h-32 p-3 rounded-lg border resize-none ${
                isDark
                  ? 'bg-[var(--color-card)] border-[var(--color-border)] text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)]'
                  : 'bg-[var(--color-card)] border-[var(--color-border)] text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)]'
              }`}
            />
            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={() => setModals(prev => ({ ...prev, batchBan: false }))}
                className={`px-4 py-2 rounded-lg bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20`}
              >
                取消
              </button>
              <button
                onClick={batchAddBanned}
                className="px-4 py-2 bg-green-500 hover:bg-green-600 text-white rounded-lg"
              >
                添加
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 批量添加阵容模态框 */}
      {modals.batchLineup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setModals(prev => ({ ...prev, batchLineup: false }))}>
          <div className={`rounded-xl p-6 max-w-md w-full bg-[var(--color-card)]`} onClick={e => e.stopPropagation()}>
            <h3 className={`text-xl font-bold mb-4 text-[var(--color-foreground)]`}>批量添加阵容</h3>
            <textarea
              value={batchInput}
              onChange={(e) => setBatchInput(e.target.value)}
              placeholder="请输入宠物名称，多个名称用逗号或换行分隔"
              className={`w-full h-32 p-3 rounded-lg border resize-none ${
                isDark
                  ? 'bg-[var(--color-card)] border-[var(--color-border)] text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)]'
                  : 'bg-[var(--color-card)] border-[var(--color-border)] text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)]'
              }`}
            />
            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={() => setModals(prev => ({ ...prev, batchLineup: false }))}
                className={`px-4 py-2 rounded-lg bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20`}
              >
                取消
              </button>
              <button
                onClick={batchAddLineup}
                className="px-4 py-2 bg-green-500 hover:bg-green-600 text-white rounded-lg"
              >
                确认
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 自定义宠物模态框 */}
      {showCustomPetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowCustomPetModal(false)}>
          <div className={`rounded-xl p-6 max-w-md w-full bg-[var(--color-card)]`} onClick={e => e.stopPropagation()}>
            <h3 className={`text-xl font-bold mb-4 text-[var(--color-foreground)]`}>添加自定义宠物</h3>
            <div className="space-y-4">
              {/* 宠物编号 */}
              <div>
                <label className={`block text-sm font-medium mb-1 text-[var(--color-foreground)]`}>
                  宠物编号 <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  value={customPetId}
                  onChange={(e) => setCustomPetId(e.target.value)}
                  placeholder="请输入宠物编号"
                  className={`w-full p-3 rounded-lg border ${
                    isDark
                      ? 'bg-[var(--color-card)] border-[var(--color-border)] text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)]'
                      : 'bg-[var(--color-card)] border-[var(--color-border)] text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)]'
                  }`}
                />
              </div>
              {/* 宠物名称 */}
              <div>
                <label className={`block text-sm font-medium mb-1 text-[var(--color-foreground)]`}>
                  宠物名称 <span className={`text-xs text-[var(--color-muted-foreground)]`}>(选填)</span>
                </label>
                <input
                  type="text"
                  value={customPetName}
                  onChange={(e) => setCustomPetName(e.target.value)}
                  placeholder="请输入宠物名称"
                  className={`w-full p-3 rounded-lg border ${
                    isDark
                      ? 'bg-[var(--color-card)] border-[var(--color-border)] text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)]'
                      : 'bg-[var(--color-card)] border-[var(--color-border)] text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)]'
                  }`}
                />
              </div>
              {/* 费用 */}
              <div>
                <label className={`block text-sm font-medium mb-1 text-[var(--color-foreground)]`}>
                  费用
                </label>
                <select
                  value={customPetMagic}
                  onChange={(e) => setCustomPetMagic(parseInt(e.target.value))}
                  className={`w-full p-3 rounded-lg border ${
                    isDark
                      ? 'bg-[var(--color-card)] border-[var(--color-border)] text-[var(--color-foreground)]'
                      : 'bg-[var(--color-card)] border-[var(--color-border)] text-[var(--color-foreground)]'
                  }`}
                >
                  <option value={1}>1费</option>
                  <option value={2}>2费</option>
                  <option value={3}>3费</option>
                  <option value={4}>4费</option>
                  <option value={5}>5费</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <button
                onClick={() => setShowCustomPetModal(false)}
                className={`px-4 py-2 rounded-lg bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20`}
              >
                取消
              </button>
              <button
                onClick={addCustomPetToLineup}
                className="px-4 py-2 bg-[var(--color-primary)] hover:bg-[var(--color-accent)] text-[var(--color-primary-foreground)] rounded-lg"
              >
                添加
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 阵容放大模态框 */}
      {isLineupExpanded && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setIsLineupExpanded(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="rounded-2xl p-6 w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-[var(--color-card)] border border-green-400/30"
            onClick={e => e.stopPropagation()}
          >
            {/* 模态框标题 */}
            <div className="flex items-center justify-between mb-6">
              <h3 className={`text-2xl font-bold ${isDark ? 'text-green-400' : 'text-green-600'}`}>
                阵容详情 ({lineup.length}/6)
              </h3>
              <button
                onClick={() => setIsLineupExpanded(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center transition-colors bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20 hover:text-[var(--color-foreground)]"
                title="关闭"
              >
                ×
              </button>
            </div>

            {/* 魔力值统计 - 放大版 */}
            <div className="mb-8">
              <div className="flex items-center justify-center gap-3 text-2xl font-bold">
                <span className={totalMagic > 16 ? 'text-red-500' : 'text-green-500'}>
                  {totalMagic}
                </span>
                <span className="text-[var(--color-muted-foreground)]">/ 16</span>
              </div>
              <div className={`h-4 rounded-full overflow-hidden mt-3 mx-auto max-w-md ${isDark ? 'bg-[var(--color-muted)]' : 'bg-[var(--color-muted)]'}`}>
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(100, (totalMagic / 16) * 100)}%` }}
                  className={`h-full rounded-full ${totalMagic > 16 ? 'bg-gradient-to-r from-red-400 to-red-600' : 'bg-gradient-to-r from-green-400 to-green-600'}`}
                  transition={{ duration: 0.5 }}
                />
              </div>
              {totalMagic > 16 && (
                <p className="mt-2 flex items-center justify-center gap-1 text-sm text-red-500">
                  <TriangleAlert className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                  魔力值超限
                </p>
              )}
            </div>

            {/* 阵容宠物展示 - 固定1行6列布局 */}
            {lineup.length === 0 ? (
              <div className={`text-center py-12 rounded-xl border-2 border-dashed ${
                isDark
                  ? 'border-[var(--color-border)] text-[var(--color-muted-foreground)]'
                  : 'border-[var(--color-border)] text-[var(--color-muted-foreground)]'
              }`}>
                <p className="text-base">阵容为空</p>
                <p className="text-sm mt-1">点击宠物添加到阵容</p>
              </div>
            ) : (
              <div className="grid grid-cols-6 gap-2 sm:gap-3 md:gap-4">
                {lineup.map((petId, index) => {
                  // 尝试从数据中获取宠物，如果不存在则使用自定义宠物信息
                  let pet = getPetById(petId);
                  if (!pet) {
                    // 使用已保存的自定义宠物信息，或创建默认对象
                    const customPetInfo = customPets[petId];
                    pet = {
                      id: petId,
                      name: customPetInfo?.name || `宠物#${petId}`,
                      magic: customPetInfo?.magic || 1,
                    };
                  }

                  // 处理阵容宠物图片加载失败
                  const handleLineupPetImageError = (e: React.SyntheticEvent<HTMLImageElement>) => {
                    const img = e.currentTarget;
                    const localUrl = `/roco-icons/pets/${pet.imageId || pet.id}.png`;
                    if (img.src !== localUrl) {
                      img.src = localUrl;
                    }
                  };

                  // 处理阵容宠物血脉图片加载失败
                  const selectedTalentId = selectedTalents[pet.id];
                  const handleLineupTalentImageError = (e: React.SyntheticEvent<HTMLImageElement>) => {
                    const img = e.currentTarget;
                    const localUrl = `/roco-icons/talents/${selectedTalentId}.png`;
                    if (img.src !== localUrl) {
                      img.src = localUrl;
                    }
                  };

                  // 获取宠物图片URL
                  const getLineupPetImageUrl = () => {
                    const skinIndex = selectedSkins[pet.id];
                    const imageId = pet.imageId || pet.id;
                    return getPetIconUrlWithSkin(imageId, pet.id, skinIndex, !!skinPets[pet.id]);
                  };

                  const isDragged = draggedIndex === index;
                  const isDragOver = dragOverIndex === index;

                  return (
                    <motion.div
                      key={`expanded-lineup-${pet.id}`}
                      layout
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: index * 0.05 }}
                      whileHover={{ scale: 1.05 }}
                      draggable
                      onDragStart={() => handleDragStart(index)}
                      onDragOver={(e) => handleDragOver(e, index)}
                      onDrop={(e) => handleDrop(e, index)}
                      onDragEnd={handleDragEnd}
                      className={`relative flex flex-col items-center justify-center p-1.5 sm:p-2 md:p-3 rounded-lg sm:rounded-xl cursor-move transition-all hover:bg-[var(--color-accent)]/10 ${isDragged ? 'opacity-60' : ''} ${isDragOver ? 'ring-2 ring-green-400 bg-green-400/20' : ''}`}
                      onClick={() => {
                        // 只有没有发生拖拽时才移除宠物
                        if (!hasDragged) {
                          removeFromLineup(pet.id);
                        }
                        // 重置拖拽标志
                        setHasDragged(false);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        // 只有有外观或血脉的宠物才显示右键菜单
                        if ((skinPets[pet.id] && skinPets[pet.id].length > 1) || getPetTalents(pet.id).length > 0) {
                          // 菜单尺寸估算
                          const menuWidth = 150;
                          const menuHeight = 100;

                          // 边界检测
                          let x = e.clientX;
                          let y = e.clientY;

                          if (x + menuWidth > window.innerWidth) {
                            x = x - menuWidth;
                          }
                          if (y + menuHeight > window.innerHeight) {
                            y = y - menuHeight;
                          }

                          setExpandedContextMenu({
                            visible: true,
                            x,
                            y,
                            petId: pet.id,
                          });
                        }
                      }}
                      title="点击移除，右键切换外观/血脉，拖拽调整顺序"
                    >
                      {/* 宠物图片 - 放大版 */}
                      <div className="relative flex-shrink-0">
                        <img
                          src={getLineupPetImageUrl()}
                          alt={pet.name}
                          onError={handleLineupPetImageError}
                          className={`w-10 h-10 sm:w-14 sm:h-14 md:w-16 md:h-16 lg:w-20 lg:h-20 rounded-lg sm:rounded-xl object-cover border-2 ${getMagicColor(pet.magic).border}`}
                        />
                        {/* 魔力值徽章 - 放大版 */}
                        <span className={`absolute -top-0.5 -right-0.5 sm:-top-1 sm:-right-1 w-4 h-4 sm:w-5 sm:h-5 md:w-6 md:h-6 rounded-full ${getMagicColor(pet.magic).bg} ${getMagicColor(pet.magic).badge} text-[8px] sm:text-[10px] md:text-xs flex items-center justify-center font-bold shadow-md`}>
                          {pet.magic}
                        </span>
                        {/* 血脉标记 - 放大版 */}
                        {selectedTalentId && selectedTalentId !== 0 && (
                          <div className="absolute -bottom-0.5 -left-0.5 sm:-bottom-1 sm:-left-1 w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-5 md:h-5 rounded-full bg-[var(--color-card)] border border-orange-400 flex items-center justify-center shadow-md">
                            <img
                              src={getTalentIconUrl(selectedTalentId)}
                              alt="血脉"
                              onError={handleLineupTalentImageError}
                              className="w-2.5 h-2.5 sm:w-3 sm:h-3 md:w-3.5 md:h-3.5 rounded-full"
                            />
                          </div>
                        )}
                      </div>
                      {/* 宠物名称 - 放大版 */}
                      <span className={`mt-1 sm:mt-2 text-[10px] sm:text-xs md:text-sm font-medium flex justify-center whitespace-nowrap w-full px-0.5 text-[var(--color-foreground)]`}>
                        {pet.name}
                      </span>
                    </motion.div>
                  );
                })}
              </div>
            )}

            {/* 操作提示 */}
            {lineup.length > 0 && (
              <p className={`text-center text-sm mt-6 text-[var(--color-muted-foreground)]`}>
                点击移除，右键菜单，拖拽调整顺序
              </p>
            )}

            {/* 放大模态框专用的右键菜单 */}
            {expandedContextMenu.visible && expandedContextMenu.petId && (
              <>
                <div
                  className="fixed z-[70] rounded-lg shadow-xl py-2 min-w-[150px] bg-[var(--color-card)] border border-[var(--color-border)]"
                  style={{ left: expandedContextMenu.x, top: expandedContextMenu.y }}
                >
                  {/* 切换外观选项 */}
                  {skinPets[expandedContextMenu.petId] && skinPets[expandedContextMenu.petId].length > 1 && (
                    <button
                      onClick={() => {
                        setCurrentPetId(expandedContextMenu.petId);
                        setModals(prev => ({ ...prev, skin: true }));
                        setExpandedContextMenu(prev => ({ ...prev, visible: false }));
                      }}
                      className={`w-full px-4 py-2 text-left text-sm hover:bg-orange-500/10 text-orange-500`}
                    >
                      切换外观
                    </button>
                  )}
                  {/* 选择血脉选项 */}
                  {getPetTalents(expandedContextMenu.petId).length > 0 && (
                    <button
                      onClick={() => {
                        setCurrentPetId(expandedContextMenu.petId);
                        setModals(prev => ({ ...prev, talent: true }));
                        setExpandedContextMenu(prev => ({ ...prev, visible: false }));
                      }}
                      className={`w-full px-4 py-2 text-left text-sm hover:bg-purple-500/10 text-purple-500`}
                    >
                      选择血脉
                    </button>
                  )}
                </div>
                {/* 点击其他地方隐藏右键菜单 */}
                <div
                  className="fixed inset-0 z-[65]"
                  onClick={() => setExpandedContextMenu(prev => ({ ...prev, visible: false }))}
                />
              </>
            )}
          </motion.div>
        </div>
      )}

      {/* 导入/导出模态框 */}
      {importExportModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setImportExportModal({ open: false, mode: 'import' })}>
          <div className={`rounded-xl p-6 max-w-lg w-full max-h-[80vh] overflow-y-auto bg-[var(--color-card)]`} onClick={e => e.stopPropagation()}>
            {/* 模态框标题和模式切换 */}
            <div className="flex items-center justify-between mb-4">
              <h3 className={`text-xl font-bold text-[var(--color-foreground)]`}>
                {importExportModal.mode === 'import' ? '导入宠物' : '导出宠物'}
              </h3>
              <div className="flex rounded-lg overflow-hidden border">
                <button
                  onClick={() => {
                    setImportExportModal({ open: true, mode: 'import' });
                    setImportText('');
                  }}
                  className={`px-3 py-1 text-xs transition-colors ${
                    importExportModal.mode === 'import'
                      ? 'bg-[var(--color-primary)] text-[var(--color-primary-foreground)]'
                      : isDark ? 'bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20' : 'bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20'
                  }`}
                >
                  导入
                </button>
                <button
                  onClick={() => {
                    setImportExportModal({ open: true, mode: 'export' });
                    setExportFormat('id');
                  }}
                  className={`px-3 py-1 text-xs transition-colors ${
                    importExportModal.mode === 'export'
                      ? 'bg-[var(--color-primary)] text-[var(--color-primary-foreground)]'
                      : isDark ? 'bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20' : 'bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20'
                  }`}
                >
                  导出
                </button>
              </div>
            </div>

            {/* 导入模式内容 */}
            {importExportModal.mode === 'import' && (
              <div className="space-y-4">
                <p className={`text-sm text-[var(--color-muted-foreground)]`}>
                  输入宠物ID或名称，多个宠物用逗号、换行或空格分隔。系统会自动识别并匹配宠物。
                </p>
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="例如：2585, 海芙约忒, 巴哈姆特&#10;或者每行一个宠物名称"
                  className={`w-full h-48 p-3 rounded-lg border resize-none text-sm ${
                    isDark
                      ? 'bg-[var(--color-card)] border-[var(--color-border)] text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)]'
                      : 'bg-[var(--color-card)] border-[var(--color-border)] text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)]'
                  }`}
                />
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => setImportExportModal({ open: false, mode: 'import' })}
                    className={`px-4 py-2 rounded-lg bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20`}
                  >
                    取消
                  </button>
                  <button
                    onClick={handleImportPets}
                    className="px-4 py-2 bg-green-500 hover:bg-green-600 text-white rounded-lg"
                  >
                    导入
                  </button>
                </div>
              </div>
            )}

            {/* 导出模式内容 */}
            {importExportModal.mode === 'export' && (
              <div className="space-y-4">
                <p className={`text-sm text-[var(--color-muted-foreground)]`}>
                  导出当前账号拥有的宠物列表。选择导出格式后，可以复制到剪贴板。
                </p>
                {/* 导出格式选择 */}
                <div className="flex gap-2">
                  <button
                    onClick={() => setExportFormat('id')}
                    className={`px-3 py-1.5 text-xs rounded-full transition-all ${
                      exportFormat === 'id'
                        ? 'bg-[var(--color-primary)] text-[var(--color-primary-foreground)]'
                        : isDark ? 'bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20' : 'bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20'
                    }`}
                  >
                    ID格式
                  </button>
                  <button
                    onClick={() => setExportFormat('name')}
                    className={`px-3 py-1.5 text-xs rounded-full transition-all ${
                      exportFormat === 'name'
                        ? 'bg-[var(--color-primary)] text-[var(--color-primary-foreground)]'
                        : isDark ? 'bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20' : 'bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20'
                    }`}
                  >
                    名称格式
                  </button>
                </div>
                {/* 导出内容预览 */}
                <div className="p-3 rounded-lg border max-h-48 overflow-y-auto bg-[var(--color-muted)] border-[var(--color-border)]">
                  <pre className={`text-xs whitespace-pre-wrap break-all text-[var(--color-foreground)]`}>
                    {getExportText() || '当前账号没有宠物'}
                  </pre>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => setImportExportModal({ open: false, mode: 'import' })}
                    className={`px-4 py-2 rounded-lg bg-[var(--color-muted)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]/20`}
                  >
                    关闭
                  </button>
                  <button
                    onClick={() => copyToClipboard(getExportText())}
                    disabled={!getExportText()}
                    className="px-4 py-2 bg-[var(--color-primary)] hover:bg-[var(--color-accent)] disabled:bg-[var(--color-muted)] text-[var(--color-primary-foreground)] rounded-lg transition-colors"
                  >
                    复制到剪贴板
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
