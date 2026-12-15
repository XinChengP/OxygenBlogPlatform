'use client';

import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { usePathname } from 'next/navigation';
import { live2dEventEmitter } from '../utils/live2dEventEmitter';
import live2dMessageManager, { Live2DMessageHelper } from '../utils/live2dMessageManager';
import {
  InteractionMessages,
  WeatherMessages,
  ContextAwareMessages,
  MessagePriority,
  getRandomMessage,
  renderMessageTemplate,
  type MessageConfig,
} from '../setting/live2dMessages';
import { useLive2DLoader } from '../hooks/useLive2DLoader';
import { prefersReducedMotion } from '../utils/live2dReducedMotion';
import { useAmbientWeather } from '../hooks/useAmbientWeather';
import { fetchHitokoto } from '../utils/live2dHitokoto';
import {
  getLive2DVisibility,
  setLive2DVisibility,
  onLive2DVisibilityChange,
} from '../utils/live2dVisibility';
import Live2DBubble from './Live2DBubble';
import Live2DControls from './Live2DControls';

/** 天依 AI 问答面板：懒加载，仅在首次点「问天依」时下载 */
const TianyiChatPanel = lazy(() => import('./TianyiChatPanel'));

interface LuoTianyiLive2DProps {
  hidden?: boolean;
}

/**
 * 注册页面级交互消息（鼠标悬停标题/导航、点击看板娘）
 *
 * 放在模块作用域，引用恒定，避免组件每次渲染都生成新函数、
 * 导致 useLive2DLoader 的 loadLive2D 依赖变化并反复重建加载监听。
 */
function setupLive2DMessageSystem(_basePath: string, signal: AbortSignal): void {
  if (signal.aborted) return;
  if ((window as any).messageSystemInitialized) return;
  (window as any).messageSystemInitialized = true;

  const triggerLimits = {
    mouseover: new Map<string, number>(),
    click: new Map<string, number>(),
  };
  const THROTTLE_DELAY = 2000;

  const messageConfig: Record<'mouseover' | 'click', Array<{ selector: string; config: MessageConfig }>> = {
    mouseover: [
      { selector: '.title a, h1, h2, h3', config: InteractionMessages.TITLE_HOVER },
      { selector: ".searchbox, input[type='search']", config: InteractionMessages.SEARCH_HOVER },
      { selector: 'nav a, .nav-link, .navigation a, header a, .navbar a, .menu-item a', config: InteractionMessages.NAVIGATION_HOVER },
    ],
    click: [
      { selector: '#landlord #live2d', config: InteractionMessages.LIVE2D_CLICK },
    ],
  };

  const setupThrottledEvents = () => {
    if (signal.aborted) return;

    const createHandler = (tips: { selector: string; config: MessageConfig }, eventType: 'mouseover' | 'click') => (e: Event) => {
      if (live2dMessageManager.isInFireworksMode()) return;
      const target = e.target as HTMLElement;
      if (!target.matches(tips.selector)) return;
      // 已由组件自己接管悬停消息的区域（如文章列表卡片）不再重复触发
      if (target.closest('[data-live2d-hover="handled"]')) return;

      // 节流判断在前，stopPropagation 在后——避免无意义地阻断不相关事件
      const now = Date.now();
      const lastTrigger = triggerLimits[eventType].get(tips.selector) || 0;
      if (now - lastTrigger < THROTTLE_DELAY) return;
      triggerLimits[eventType].set(tips.selector, now);

      // 节流通过后才阻断事件传播
      e.stopPropagation();

      /*
        走管理器而不是直连 window.showMessage：
        直连时配置里的 duration / priority 全部失效（实际固定 5 秒），
        还会顶掉「上次读到 N%」气泡、天气与节日提醒，也不做重复抑制。
      */
      live2dMessageManager.showMessage(
        getRandomMessage(tips.config),
        tips.config.duration,
        tips.config.priority
      );
    };

    messageConfig.mouseover.forEach((tips) => {
      document.addEventListener('mouseover', createHandler(tips, 'mouseover'), { signal } as any);
    });
    messageConfig.click.forEach((tips) => {
      document.addEventListener('click', createHandler(tips, 'click'), { signal } as any);
    });
  };

  const timeoutId = setTimeout(() => {
    if (!signal.aborted) setupThrottledEvents();
  }, 1000);
  signal.addEventListener('abort', () => clearTimeout(timeoutId));
}

/**
 * 自带页面欢迎语的页面。
 * 画廊 / 个人动态 / 开发日志由各自的页面组件在挂载时立即发欢迎语，
 * 全局的「首次加载」与「站内跳转」问候必须跳过，否则同一句欢迎会播两遍。
 */
const SELF_MANAGED_VISIT_PAGES = new Set(['画廊页面', '个人动态', '开发日志']);

/**
 * 自带欢迎语的子页面路径（页面类型仍归到「工具页面」等大类，
 * 但欢迎语由页面组件自己发，全局问候需跳过）。
 */
const SELF_MANAGED_VISIT_PATHS = ['/tools/roco-team'];

export default function LuoTianyiLive2D({ hidden = false }: LuoTianyiLive2DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fadeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const messageAbortRef = useRef<AbortController | null>(null);
  const hiddenRef = useRef<boolean>(hidden);
  hiddenRef.current = hidden;
  const hasLoadedRef = useRef<boolean>(false);

  // 从 localStorage 读取用户上次选择的显隐偏好，首次访问默认显示
  const [isVisible, setIsVisible] = useState(() => getLive2DVisibility());
  const [isMobileDevice, setIsMobileDevice] = useState(false);
  const [message, setMessage] = useState('');
  const [messageOpacity, setMessageOpacity] = useState(1);
  /*
    气泡的点击动作：只有「继续阅读」这类消息会带。
    存函数必须用 setMessageAction(() => fn) 的写法，
    直接 setMessageAction(fn) 会被 React 当成 updater 执行。
  */
  const [messageAction, setMessageAction] = useState<(() => void) | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState(0);
  const [isModelReady, setIsModelReady] = useState(false);
  // 天依 AI 问答面板开关
  const [chatOpen, setChatOpen] = useState(false);
  // 主题类名（'dark' | ''）：用 state 承载并监听 html class 变化，
  // 保证切换主题时气泡/控件立即重渲染同步（此前是渲染时快照，
  // 切主题后组件不重渲染，类名停留在旧主题直到下一次无关更新）
  const [themeClass, setThemeClass] = useState('');
  const pageStartTimeRef = useRef(Date.now());
  const weatherMessageShownRef = useRef(false);
  const lateNightMessageShownRef = useRef(false);
  // 停留时长与阅读进度都按「档位」提醒，每档只说一次
  // （此前每分钟 / 每 10 秒会重复同一档，读到后段会一直刷屏）
  const stayTimeShownRef = useRef<Set<number>>(new Set());
  const readingProgressShownRef = useRef<Set<number>>(new Set());
  // 页面欢迎语：站内跳转时补一句，60 秒内只补一次，避免连续翻页刷屏
  const lastPageMessageTimeRef = useRef(0);
  const prevPathnameRef = useRef<string | null>(null);
  const pathname = usePathname();

  // 天气联动：桌面端才请求；移动端/隐藏时 hook 内部直接跳过
  const ambientWeather = useAmbientWeather(!hidden && !isMobileDevice);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncThemeClass = () => {
      setThemeClass(document.documentElement.classList.contains('dark') ? 'dark' : '');
    };
    syncThemeClass();
    const observer = new MutationObserver(syncThemeClass);
    observer.observe(document.documentElement, { attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  /*
    「减少动态效果」：看板娘照常加载，只在 <html> 上打标记，
    由 live2d.css 关掉气泡、按钮与全局 toast 的过渡和动画
    （模型自发的空闲动作由 useLive2DLoader 里的补丁屏蔽）。
    Electron 恒为 false（见 utils/live2dReducedMotion），桌面端表现不变。
  */
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncReducedMotionClass = () => {
      document.documentElement.classList.toggle(
        'live2d-reduced-motion',
        prefersReducedMotion()
      );
    };
    syncReducedMotionClass();
    media.addEventListener('change', syncReducedMotionClass);
    return () => {
      media.removeEventListener('change', syncReducedMotionClass);
      document.documentElement.classList.remove('live2d-reduced-motion');
    };
  }, []);

  const triggerFadeOut = useCallback((duration: number = 5000) => {
    if (fadeTimeoutRef.current) clearTimeout(fadeTimeoutRef.current);
    fadeTimeoutRef.current = setTimeout(() => setMessageOpacity(0), duration);
  }, []);

  /** 天气播报：悬停胶囊点击和首次自动提醒共用 */
  const showWeatherMessage = useCallback(() => {
    if (!ambientWeather) return;

    const config = WeatherMessages[ambientWeather.kind];
    const text = renderMessageTemplate(getRandomMessage(config), {
      temp: String(Math.round(ambientWeather.temperature)),
    });

    live2dMessageManager.showMessage(
      text,
      config.duration,
      config.priority
    );
  }, [ambientWeather]);

  /*
    天气首次提醒：等模型加载完、欢迎语让位之后再出现，每个标签页会话一次。
    深夜/天气同时命中时，深夜提醒由 live2dContextTracker 的 23:00–06:00
    上下文消息负责，这里只播天气，避免两套逻辑抢同一句话。
  */
  useEffect(() => {
    if (
      !ambientWeather ||
      hidden ||
      isMobileDevice ||
      !isVisible ||
      !isModelReady
    ) {
      return;
    }
    if (weatherMessageShownRef.current) return;

    try {
      if (window.sessionStorage.getItem('live2d-weather-ambient')) {
        return;
      }
    } catch {
      // 隐私模式下 sessionStorage 可能不可用，本次照常提醒
    }

    const timer = window.setTimeout(() => {
      weatherMessageShownRef.current = true;
      try {
        window.sessionStorage.setItem('live2d-weather-ambient', '1');
      } catch {
        // ignore
      }
      showWeatherMessage();
    }, 7000);

    return () => window.clearTimeout(timer);
  }, [
    ambientWeather,
    hidden,
    isMobileDevice,
    isVisible,
    isModelReady,
    showWeatherMessage,
  ]);

  /*
    深夜提醒：23:00–06:00 首次进入页面时主动说一句，每个标签页会话一次。
    13 秒是给欢迎语和天气播报让位；写入 sessionStorage 后，
    上下文追踪器的 LATE_NIGHT 会跳过本会话，避免重复提醒。
  */
  useEffect(() => {
    if (hidden || isMobileDevice || !isVisible || !isModelReady) {
      return;
    }
    if (lateNightMessageShownRef.current) return;

    const hour = new Date().getHours();
    if (!(hour >= 23 || hour < 6)) return;

    try {
      if (window.sessionStorage.getItem('live2d-late-night-ambient')) {
        return;
      }
    } catch {
      // 隐私模式下 sessionStorage 不可用，本次照常提醒
    }

    const timer = window.setTimeout(() => {
      lateNightMessageShownRef.current = true;
      try {
        window.sessionStorage.setItem('live2d-late-night-ambient', '1');
      } catch {
        // ignore
      }

      const config = ContextAwareMessages.LATE_NIGHT;
      live2dMessageManager.showMessage(
        getRandomMessage(config),
        config.duration,
        config.priority
      );
    }, 13000);

    return () => window.clearTimeout(timer);
  }, [hidden, isMobileDevice, isVisible, isModelReady]);

  const updateMessage = useCallback(
    (newMessage: string, type: 'normal' | 'interaction' | 'fireworks' = 'normal', duration: number = 5000, action?: () => void) => {
      if (hiddenRef.current) return;
      if (!newMessage || typeof newMessage !== 'string' || newMessage.trim() === '') return;
      if (type !== 'fireworks' && live2dMessageManager.isInFireworksMode()) return;
      // 彩蛋消息显示期间，拦下绕过消息管理器的直连消息（一言定时器、custom-message 事件等）。
      // 这些入口直接落到气泡上、不经过 showMessage，管理器的优先级机制对它们无效，
      // 若不在此处兜底，彩蛋往往还没读完就被顶掉。彩蛋自身的显示会被放行（内容相同）。
      if (type !== 'fireworks' && live2dMessageManager.shouldBlockDirectMessage(newMessage)) return;

      setMessage(newMessage);
      // 每条新消息都重置点击动作：一言、互动等直连消息都不带动作，必须避免沿用上一条的动作
      setMessageAction(() => action ?? null);
      setMessageOpacity(1);
      triggerFadeOut(duration);
    },
    [triggerFadeOut]
  );

  // 组件挂载时立即桥接 window.showMessage → React updateMessage
  // 不依赖 Live2D 异步加载，确保 smart page message (3s)、一言 timer (45s) 等早期消息不会丢失
  useEffect(() => {
    if (typeof window === 'undefined') return;
    (window as any).showMessage = (msg: string, timeout?: number, action?: () => void) => {
      if (msg && typeof msg === 'string' && msg.trim() !== '') {
        const isFireworksMode = live2dMessageManager.isInFireworksMode();
        // 透传 timeout 作为气泡停留时长，action 作为气泡点击动作
        updateMessage(msg, isFireworksMode ? 'fireworks' : 'normal', timeout, action);
      }
    };
  }, [updateMessage]);

  // 管理器主动收起气泡（悬停离开、换页清理旧页消息）时同步清空 React 侧状态
  useEffect(() => {
    live2dMessageManager.setHideHandler(() => {
      setMessage('');
      setMessageAction(null);
      setMessageOpacity(0);
      if (fadeTimeoutRef.current) {
        clearTimeout(fadeTimeoutRef.current);
        fadeTimeoutRef.current = null;
      }
    });
    return () => live2dMessageManager.setHideHandler(null);
  }, []);

  /**
   * 气泡点击：执行消息附带的动作并立刻收起气泡。
   * 先清空动作再执行，防止收起动画期间重复点击触发两次滚动。
   */
  const handleBubbleAction = useCallback(() => {
    const action = messageAction;
    if (!action) return;
    setMessageAction(null);
    setMessageOpacity(0);
    action();
  }, [messageAction]);

  useEffect(() => {
    if (hidden) {
      setMessage('');
      setMessageAction(null);
      setMessageOpacity(0);
      if (fadeTimeoutRef.current) {
        clearTimeout(fadeTimeoutRef.current);
        fadeTimeoutRef.current = null;
      }
      /*
        同步清掉管理器里的状态：首页/后台/404 会把气泡内容清空，
        但单例里的「显示中」与彩蛋模式不会跟着结束——不重置的话，
        几秒内跳回可见页面时，新页面的问候会被这团看不见的消息吞掉或延后。
      */
      live2dMessageManager.hideMessage(0, 10);
      live2dMessageManager.clearMessageQueue();
    }
  }, [hidden]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (fadeTimeoutRef.current) clearTimeout(fadeTimeoutRef.current);
      if (messageAbortRef.current) {
        messageAbortRef.current.abort();
        messageAbortRef.current = null;
      }
      if (typeof window !== 'undefined') {
        if ((window as any).__live2dInterval) clearInterval((window as any).__live2dInterval);
        if ((window as any).__live2dTimeout) clearTimeout((window as any).__live2dTimeout);
      }
      // 卸载时释放上下文监听，避免 handler 泄漏导致重复消息
      live2dMessageManager.stopContextListening();
    };
  }, []);

  const { loadLive2D } = useLive2DLoader({
    isMountedRef,
    canvasRef,
    setLoadProgress,
    setIsLoading,
    setIsModelReady,
    setMessage,
    setMessageOpacity,
    setupMessageSystem: setupLive2DMessageSystem,
    messageAbortRef,
  });

  const getCurrentPageInfo = useCallback(() => {
    if (typeof window === 'undefined') return { page: '', path: '' };
    const path = window.location.pathname;
    // 结尾斜杠统一去掉（trailingSlash 下 /blogs/ 与 /blogs 是同一个页面）
    const normalized = path.replace(/\/+$/, '') || '/';
    const pageMap: Record<string, string> = {
      '/': '首页',
      '/about': '关于页面',
      '/archive': '归档页面',
      '/guestbook': '留言板',
      '/settings': '设置页面',
      '/tools': '工具页面',
      '/blogs': '博客文章',
      '/gallery': '画廊页面',
      '/moments': '个人动态',
      '/changelogs': '开发日志',
      '/friends': '友链页面',
      '/links': '相关链接',
    };
    let pageType = '其他页面';
    for (const [route, name] of Object.entries(pageMap)) {
      /*
        '/' 必须精确匹配：startsWith('/') 对任何路径都成立，
        放在循环第一位会让所有页面都被判成「首页」，其余页面的欢迎语永远不会触发。
        其余路由允许「自身」或「自身 + 子路径」（/blogs/slug 归到「博客文章」）。
      */
      const matched = route === '/'
        ? normalized === '/'
        : normalized === route || normalized.startsWith(`${route}/`);
      if (matched) {
        pageType = name;
        break;
      }
    }
    return { page: pageType, path };
  }, []);

  const showSmartPageMessage = useCallback(() => {
    const { page } = getCurrentPageInfo();
    Live2DMessageHelper.showSmartPageMessage(page);
  }, [getCurrentPageInfo]);

  /** 当前页面是否自带欢迎语：是的话全局的首次/跳转问候都要让路 */
  const isSelfManagedVisitPage = useCallback(() => {
    if (typeof window === 'undefined') return false;
    const normalized = window.location.pathname.replace(/\/+$/, '') || '/';
    if (SELF_MANAGED_VISIT_PATHS.some(
      (path) => normalized === path || normalized.startsWith(`${path}/`)
    )) {
      return true;
    }
    return SELF_MANAGED_VISIT_PAGES.has(getCurrentPageInfo().page);
  }, [getCurrentPageInfo]);

  /** 是否文章详情页（兼容 trailingSlash 带来的结尾斜杠差异） */
  const isArticlePath = useCallback((path: string) => {
    const normalized = path.replace(/\/+$/, '');
    return normalized.startsWith('/blogs/') && normalized !== '/blogs';
  }, []);

  const checkPageStayTime = useCallback(() => {
    const stayMinutes = Math.floor((Date.now() - pageStartTimeRef.current) / 60000);
    const thresholds = [5, 10, 15, 30];
    const pending = thresholds.filter(
      (threshold) => stayMinutes >= threshold && !stayTimeShownRef.current.has(threshold)
    );
    if (pending.length === 0) return;

    // 一次只说最高的一档，并把更低的档位一并标记为已提醒，避免之后倒序补说
    const hit = Math.max(...pending);
    thresholds
      .filter((threshold) => threshold <= hit)
      .forEach((threshold) => stayTimeShownRef.current.add(threshold));
    Live2DMessageHelper.showStayTimeMessage(hit);
  }, []);

  const detectReadingProgress = useCallback(() => {
    if (typeof window === 'undefined') return;
    const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
    const scrollHeight = document.documentElement.scrollHeight - window.innerHeight;
    if (scrollHeight <= 0) return;
    const progress = Math.min((scrollTop / scrollHeight) * 100, 100);

    const thresholds = [25, 50, 75];
    const pending = thresholds.filter(
      (threshold) => progress >= threshold && !readingProgressShownRef.current.has(threshold)
    );
    if (pending.length === 0) return;

    // 同停留时长：只说最高的一档，更低的档位一并标记为已提醒
    const hit = Math.max(...pending);
    thresholds
      .filter((threshold) => threshold <= hit)
      .forEach((threshold) => readingProgressShownRef.current.add(threshold));
    Live2DMessageHelper.showReadingProgress(hit);
  }, []);

  // 首次加载：3 秒后按「节日 → 时间问候 / 页面欢迎」智能问候
  useEffect(() => {
    if (typeof window === 'undefined') return;
    /*
      只问候首次落地的页面：
      - 3 秒内已经跳走，交给站内跳转逻辑，避免用新页面的名字补一句旧页面的问候；
      - 画廊 / 动态 / 日志 / 洛克王国模拟器由页面组件自己发欢迎语，这里跳过以免重复。
    */
    const initialPath = window.location.pathname;
    const timer = setTimeout(() => {
      if (window.location.pathname !== initialPath) return;
      if (isSelfManagedVisitPage()) return;
      lastPageMessageTimeRef.current = Date.now();
      showSmartPageMessage();
    }, 3000);
    return () => clearTimeout(timer);
  }, [showSmartPageMessage, isSelfManagedVisitPage]);

  /*
    站内跳转：换页面后补一句该页面的欢迎语。
    首次挂载由上面的 effect 负责（prevPathnameRef 为 null 时跳过），
    且 60 秒内只补一次，避免连续翻页时每页都弹。
  */
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (prevPathnameRef.current === null) {
      prevPathnameRef.current = pathname;
      return;
    }
    if (prevPathnameRef.current === pathname) return;
    prevPathnameRef.current = pathname;

    /*
      新页面没有立即发消息时，旧页面的大彩蛋会留在气泡里继续阻塞新页面；
      在这里主动收掉。新页面已经显示了自己的消息时，管理器按路径判定为
      同页消息，不会误伤。
    */
    live2dMessageManager.dropStalePageState();

    if (isMobileDevice) return;

    const timer = setTimeout(() => {
      /*
        先取页面再判重：画廊 / 动态 / 日志 / 洛克王国模拟器的页面组件
        已经在挂载时欢迎过，全局这里再补一次就是同一句文案播两遍。
        跳过时也不写 lastPageMessageTimeRef，让之后跳到其它页面仍能正常补欢迎语。
      */
      if (isSelfManagedVisitPage()) return;
      if (Date.now() - lastPageMessageTimeRef.current < 60000) return;
      lastPageMessageTimeRef.current = Date.now();
      const { page } = getCurrentPageInfo();
      Live2DMessageHelper.showPageMessage(page);
    }, 3000);
    return () => clearTimeout(timer);
  }, [pathname, isMobileDevice, getCurrentPageInfo, isSelfManagedVisitPage]);

  const handleThemeChange = useCallback((event: any) => {
    if (!event.data) return;
    const { newTheme } = event.data;
    const now = Date.now();
    const lastTime = (window as any).__lastThemeChangeTime || 0;
    if (now - lastTime < 1000) return;
    (window as any).__lastThemeChangeTime = now;
    Live2DMessageHelper.showThemeMessage(newTheme as 'light' | 'dark' | 'system');
  }, []);

  /*
    停留时长按「本页」计算：文案是「你已经在这里停留了 X 分钟」，
    不随路由重置的话，刚切到的新页面可能立刻被说成停留了半小时。
  */
  useEffect(() => {
    pageStartTimeRef.current = Date.now();
    stayTimeShownRef.current = new Set();
  }, [pathname]);

  useEffect(() => {
    if (isMobileDevice) return;
    const interval = setInterval(checkPageStayTime, 60000);
    return () => clearInterval(interval);
  }, [checkPageStayTime, isMobileDevice]);

  // 一言定时器：每 45 秒从 v1.hitokoto.cn 拉一句随机句子显示
  // 使用递归 setTimeout：页面隐藏时暂停请求，连续失败时按退避间隔重试
  useEffect(() => {
    if (hidden || isMobileDevice) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let failureCount = 0;

    const schedule = (delay: number) => {
      timer = setTimeout(run, delay);
    };

    const run = async () => {
      if (cancelled) return;
      // 页面隐藏时跳过本次请求，直接按正常间隔等待下一轮，避免后台无谓请求
      if (typeof document !== 'undefined' && document.hidden) {
        schedule(45000);
        return;
      }
      const text = await fetchHitokoto();
      if (cancelled) return;
      if (text) {
        failureCount = 0;
        /*
          走管理器（低优先级）而不是直连 updateMessage：
          直连会顶掉任何正在显示的消息，并重置气泡的点击动作——
          撞上「上次读到 N%」时，读者不仅看不到提示，跳回入口也一起丢了。
        */
        live2dMessageManager.showMessage(text, 5000, MessagePriority.LOW);
        schedule(45000);
      } else {
        // 失败退避：45s → 90s → 180s，上限 180s
        failureCount = Math.min(failureCount + 1, 2);
        schedule(45000 * Math.pow(2, failureCount));
      }
    };

    schedule(45000);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [hidden, isMobileDevice]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // 换文章就重新计进度：档位记录只对当前文章有效
    readingProgressShownRef.current = new Set();
    if (!isArticlePath(pathname)) return;

    let lastProgressMessage = 0;
    const handleScroll = () => {
      const now = Date.now();
      if (now - lastProgressMessage < 10000) return;
      detectReadingProgress();
      lastProgressMessage = now;
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [detectReadingProgress, isArticlePath, pathname]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        (window as any).__pageHiddenTime = Date.now();
      } else {
        const hiddenTime = (window as any).__pageHiddenTime;
        if (hiddenTime && Date.now() - hiddenTime > 30000) {
          Live2DMessageHelper.showWelcomeMessage('WELCOME_BACK');
        }
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
      return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
  }, []);

  useEffect(() => {
    const handleCopy = (_event: ClipboardEvent) => {
      setTimeout(() => {
        const selection = window.getSelection()?.toString();
        if ((selection || '').length > 10) {
          Live2DMessageHelper.showCopyMessage();
        }
      }, 100);
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('copy', handleCopy, true);
      return () => document.removeEventListener('copy', handleCopy, true);
    }
  }, []);

  useEffect(() => {
    if (hidden) return;
    if (hasLoadedRef.current) return;
    hasLoadedRef.current = true;

    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    setIsMobileDevice(isMobile);
    if (isMobile) {
      setIsVisible(false);
      return;
    }

    // 移动端不加载看板娘，也不启动上下文监听
    live2dMessageManager.startContextListening();
    setIsVisible(true);

    const eventListeners: Array<{ type: string; listener: EventListenerOrEventListenerObject }> = [];

    const initLive2D = () => {
      if (!isMountedRef.current) return;
      if (document.readyState === 'complete') {
        loadLive2D();
      } else if (document.readyState === 'interactive') {
        const loadHandler = () => {
          setTimeout(() => {
            if (isMountedRef.current) loadLive2D();
          }, 300);
        };
        window.addEventListener('load', loadHandler);
        eventListeners.push({ type: 'load', listener: loadHandler });
      } else {
        const domContentLoadedHandler = () => {
          setTimeout(() => {
            if (isMountedRef.current) loadLive2D();
          }, 500);
        };
        document.addEventListener('DOMContentLoaded', domContentLoadedHandler);
        eventListeners.push({ type: 'DOMContentLoaded', listener: domContentLoadedHandler });
      }
    };

    try {
      initLive2D();
    } catch (error) {
      console.error('[LuoTianyiLive2D] loadLive2D failed:', error);
    }

    return () => {
      eventListeners.forEach(({ type, listener }) => {
        if (type === 'load') window.removeEventListener(type, listener);
        else document.removeEventListener(type, listener);
      });
    };
  }, [loadLive2D, hidden]);

  useEffect(() => {
    const unsubscribeTheme = live2dEventEmitter.on('theme-change', handleThemeChange);
    const unsubscribeCustom = live2dEventEmitter.on('custom-message', (event: any) => {
      const msg = typeof event === 'string' ? event : event?.message || event?.data?.message || '收到消息啦～';
      // 同样走管理器：这些是工具页的复制成功/失败反馈，不该顶掉更高优先级的消息
      live2dMessageManager.showMessage(msg, 5000, MessagePriority.NORMAL);
    });
    /*
      播放音乐时收起看板娘的消息：只进入静音模式，不再弹「开始播放」气泡。
      暂停后恢复普通消息，避免听歌时被看板娘/定时提醒打扰。
    */
    const unsubscribeMusicPlay = live2dEventEmitter.on('music-play', () => {
      live2dMessageManager.enterQuietMode();
    });
    const unsubscribeMusicPause = live2dEventEmitter.on('music-pause', () => {
      live2dMessageManager.exitQuietMode();
    });

    return () => {
      unsubscribeTheme();
      unsubscribeCustom();
      unsubscribeMusicPlay();
      unsubscribeMusicPause();
    };
  }, [handleThemeChange]);

  // 订阅全局显隐状态变化（右下角悬浮按钮触发时同步到此组件）
  useEffect(() => {
    const unsubscribe = onLive2DVisibilityChange((visible) => {
      setIsVisible(visible);
    });
    return unsubscribe;
  }, []);

  // 内部 toggle 也需同步写入全局状态，保证双向一致
  // 注意：setLive2DVisibility 必须放在 updater 函数外面，
  // 因为 updater 是在 React 渲染阶段同步执行的，
  // 若在里面 dispatch CustomEvent → 触发 ScrollToTop 的 setState，
  // 会报 "Cannot update a component while rendering a different component"
  const toggleVisibility = useCallback(() => {
    const next = !isVisible;
    setIsVisible(next);
    setLive2DVisibility(next);
  }, [isVisible]);

  const refreshLive2D = useCallback(async () => {
    if (isLoading) return;
    setMessage('天依正在重新加载～');
    setMessageOpacity(1);
    setIsLoading(true);
    setLoadProgress(0);
    setIsModelReady(false);

    try {
      if (typeof window !== 'undefined') {
        (window as any).messageSystemInitialized = false;
      }
      if (messageAbortRef.current) {
        messageAbortRef.current.abort();
        messageAbortRef.current = null;
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
      await loadLive2D();
      setMessage('天依已重新加载！');
      setMessageOpacity(1);
      triggerFadeOut();
    } catch (error) {
      console.error('[LuoTianyiLive2D] 刷新失败:', error);
      setMessage('刷新失败了，请刷新页面试试～');
      setMessageOpacity(1);
      setIsLoading(false);
      triggerFadeOut();
    }
  }, [loadLive2D, triggerFadeOut, isLoading]);

  return (
    <>
      <Live2DStyles />
      <div
        id="landlord"
        className={`landlord ${themeClass}`}
        style={{ display: hidden || !isVisible ? 'none' : 'block' }}
      >
        <Live2DBubble
          message={message}
          opacity={messageOpacity}
          isLoading={isLoading}
          loadProgress={loadProgress}
          isVisible={isVisible}
          themeClass={themeClass}
          onAction={messageAction ? handleBubbleAction : null}
        />

        <canvas
          ref={canvasRef}
          id="live2d"
          width="280"
          height="250"
          className="live2d"
          style={{
            opacity: isLoading ? 0.3 : 1,
            transition: 'opacity 0.3s ease-in-out',
            pointerEvents: isModelReady ? 'auto' : 'none',
          }}
        />

        <Live2DControls
          isLoading={isLoading}
          onToggle={toggleVisibility}
          onRefresh={refreshLive2D}
          onAsk={() => setChatOpen((prev) => !prev)}
          chatOpen={chatOpen}
          themeClass={themeClass}
        />

        {/* 天依 AI 问答面板：懒加载，挂在看板娘上方 */}
        {chatOpen && (
          <Suspense fallback={null}>
            <TianyiChatPanel onClose={() => setChatOpen(false)} />
          </Suspense>
        )}
      </div>
    </>
  );
}

declare global {
  interface Window {
    loadlive2d?: (canvasId: string, modelPath: string) => void;
    showMessage?: (msg: string, timeout?: number) => void;
    message_Path?: string;
    home_Path?: string;
    __luotianyiWelcomeShown?: boolean;
    __lastThemeChangeTime?: number;
  }
}

const Live2DStyles = () => (
  <style jsx global>{`
    @keyframes spin {
      0% { transform: rotate(0deg); }
      100% { transform: rotate(360deg); }
    }
    @keyframes refresh-spin {
      0% { transform: rotate(0deg); }
      100% { transform: rotate(-360deg); }
    }
    .refresh-button.loading .refresh-icon {
      animation: refresh-spin 1s linear infinite;
    }
    .refresh-button:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
  `}</style>
);
