/**
 * Live2D 上下文追踪器
 * 用于追踪用户行为并提供上下文信息，支持智能消息选择
 */

export interface BehaviorContext {
  // 时间上下文
  timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night';
  isLateNight: boolean; // 0-5点

  // 页面上下文
  currentPage: string;
  pageVisitCount: number;
  timeOnPage: number; // 秒

  // 行为上下文
  scrollSpeed: 'slow' | 'normal' | 'fast';
  isInactive: boolean; // 3分钟无操作
  lastActivityTime: number;

  // 访问历史
  recentPages: string[];
  returnVisits: number; // 10秒内返回次数
}

type ContextChangeHandler = (context: BehaviorContext) => void;

// 滚动采样点：记录位置与时间戳，用于准确计算滚动速度
interface ScrollSample {
  y: number;
  t: number;
}

export class Live2DContextTracker {
  private context: BehaviorContext;
  private handlers: Set<ContextChangeHandler> = new Set();
  private inactiveTimer: ReturnType<typeof setTimeout> | null = null;
  private scrollSamples: ScrollSample[] = [];
  private pageStartTime: number = Date.now();
  private recentPageChanges: number[] = [];
  private updateTimer: ReturnType<typeof setInterval> | null = null;
  private timeContextTimer: ReturnType<typeof setInterval> | null = null;
  // 滚动通知节流时间戳，避免每次 scroll 事件都通知所有 handler
  private lastScrollNotifyTime: number = 0;
  private readonly SCROLL_NOTIFY_INTERVAL = 500;
  // 保存被包装前的 history.pushState / replaceState，destroy 时还原，避免污染全局
  private originalPushState: typeof history.pushState | null = null;
  private originalReplaceState: typeof history.replaceState | null = null;
  private isDestroyed = false;
  // 保存绑定后的监听器，destroy 时才真正移除（匿名函数无法移除）
  private activityListeners: Array<{ type: string; handler: EventListener }> = [];
  private scrollHandler: (() => void) | null = null;
  private popStateHandler: (() => void) | null = null;
  private pushStateHandler: ((...args: Parameters<typeof history.pushState>) => void) | null = null;
  private replaceStateHandler: ((...args: Parameters<typeof history.replaceState>) => void) | null = null;
  // 活动计时器重置节流：鼠标移动不必每帧 clear/set 定时器
  private lastActivityResetTime = 0;

  constructor() {
    this.context = this.getInitialContext();
    this.setupEventListeners();
    this.startTimers();
  }

  private getInitialContext(): BehaviorContext {
    return {
      timeOfDay: this.getTimeOfDay(),
      isLateNight: this.isLateNight(),
      currentPage: typeof window !== 'undefined' ? window.location.pathname : '/',
      pageVisitCount: 1,
      timeOnPage: 0,
      scrollSpeed: 'normal',
      isInactive: false,
      lastActivityTime: Date.now(),
      recentPages: [],
      returnVisits: 0
    };
  }

  private getTimeOfDay(): 'morning' | 'afternoon' | 'evening' | 'night' {
    const hour = new Date().getHours();
    // 23:00 起算深夜：天依在 23 点就该开始催睡了，而不是等到 0 点
    if (hour >= 23 || hour < 6) return 'night';
    if (hour < 12) return 'morning';
    if (hour < 18) return 'afternoon';
    return 'evening';
  }

  private isLateNight(): boolean {
    const hour = new Date().getHours();
    return hour >= 23 || hour < 6;
  }

  private setupEventListeners(): void {
    if (typeof window === 'undefined') return;

    // 监听用户活动。
    // 不再监听 mousemove：它是全站最高频的事件，而 onActivity 内部本身
    // 只按 5 秒粒度重置状态，用 pointerdown/keydown/touchstart 足够。
    const activityEvents = ['pointerdown', 'keydown', 'touchstart'];
    activityEvents.forEach(event => {
      const handler = () => this.onActivity();
      this.activityListeners.push({ type: event, handler });
      window.addEventListener(event, handler, { passive: true });
    });

    // 监听滚动速度；滚动同时视为用户活动，合并为一个监听器
    this.scrollHandler = () => {
      this.onActivity();
      this.onScroll();
    };
    window.addEventListener('scroll', this.scrollHandler, { passive: true });

    // 监听页面切换
    this.popStateHandler = () => this.onPageChange();
    window.addEventListener('popstate', this.popStateHandler);

    // 监听路由变化（Next.js）：包装 pushState / replaceState，destroy 时还原
    /*
      只在路径真正变化时刷新页面上下文：
      replaceState 也常用于同页查询参数（如画廊分类），那种情况不能把
      timeOnPage 归零，否则「停留时长」永远攒不起来。
    */
    const handleHistoryCall = (original: () => void) => {
      const previousPath = window.location.pathname;
      original();
      if (window.location.pathname !== previousPath) {
        this.onPageChange();
      }
    };

    this.originalPushState = history.pushState;
    this.pushStateHandler = (...args) => {
      handleHistoryCall(() => this.originalPushState!.apply(history, args));
    };
    history.pushState = this.pushStateHandler;

    this.originalReplaceState = history.replaceState;
    this.replaceStateHandler = (...args) => {
      handleHistoryCall(() => this.originalReplaceState!.apply(history, args));
    };
    history.replaceState = this.replaceStateHandler;
  }

  private startTimers(): void {
    // 每分钟更新页面停留时间
    this.updateTimer = setInterval(() => {
      this.context.timeOnPage = Math.floor((Date.now() - this.pageStartTime) / 1000);
      this.notifyHandlers();
    }, 60000);

    // 每小时更新时间上下文
    this.timeContextTimer = setInterval(() => {
      this.context.timeOfDay = this.getTimeOfDay();
      this.context.isLateNight = this.isLateNight();
      this.notifyHandlers();
    }, 3600000);
  }

  private onActivity(): void {
    const now = Date.now();
    this.context.lastActivityTime = now;
    this.context.isInactive = false;

    // 5 秒内只重置一次定时器，避免 mousemove 高频 clear/set
    if (this.inactiveTimer && now - this.lastActivityResetTime < 5000) {
      return;
    }
    this.lastActivityResetTime = now;

    if (this.inactiveTimer) {
      clearTimeout(this.inactiveTimer);
    }

    // 3分钟无操作触发
    this.inactiveTimer = setTimeout(() => {
      this.context.isInactive = true;
      this.notifyHandlers();
    }, 180000); // 3分钟
  }

  private onScroll(): void {
    const now = Date.now();
    const scrollTop = window.pageYOffset || document.documentElement.scrollTop;

    // 记录滚动位置与时间戳
    this.scrollSamples.push({ y: scrollTop, t: now });

    // 按时间裁剪：只保留最近 1 秒的采样点（严格基于时间戳，避免数组无限增长）
    const cutoff = now - 1000;
    while (this.scrollSamples.length > 0 && this.scrollSamples[0].t < cutoff) {
      this.scrollSamples.shift();
    }
    // 上限保护，防止极端高频事件导致短期堆积
    if (this.scrollSamples.length > 120) {
      this.scrollSamples.splice(0, this.scrollSamples.length - 120);
    }

    // 计算滚动速度
    if (this.scrollSamples.length >= 2) {
      const first = this.scrollSamples[0];
      const last = this.scrollSamples[this.scrollSamples.length - 1];
      const distance = Math.abs(last.y - first.y);

      if (distance > 500) {
        this.context.scrollSpeed = 'fast';
      } else if (distance > 100) {
        this.context.scrollSpeed = 'normal';
      } else {
        this.context.scrollSpeed = 'slow';
      }

      // 节流通知：滚动为高频事件，最多每 SCROLL_NOTIFY_INTERVAL 通知一次
      if (now - this.lastScrollNotifyTime >= this.SCROLL_NOTIFY_INTERVAL) {
        this.lastScrollNotifyTime = now;
        this.notifyHandlers();
      }
    }
  }

  private onPageChange(): void {
    const currentPath = window.location.pathname;

    // 记录最近访问的页面
    this.context.recentPages.unshift(this.context.currentPage);
    if (this.context.recentPages.length > 5) {
      this.context.recentPages.pop();
    }

    // 检测是否是返回访问（10秒内）
    const now = Date.now();
    this.recentPageChanges.push(now);
    this.recentPageChanges = this.recentPageChanges.filter(t => now - t < 10000);
    this.context.returnVisits = this.recentPageChanges.length - 1;

    // 更新当前页面
    this.context.currentPage = currentPath;
    this.context.pageVisitCount++;
    this.context.timeOnPage = 0;
    this.pageStartTime = now;

    // 重置滚动速度
    this.context.scrollSpeed = 'normal';

    this.notifyHandlers();
  }

  getContext(): BehaviorContext {
    return { ...this.context };
  }

  onBehaviorChange(handler: ContextChangeHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  private notifyHandlers(): void {
    if (this.isDestroyed) return;
    const context = this.getContext();
    this.handlers.forEach(handler => {
      try {
        handler(context);
      } catch (error) {
        console.warn('[Live2DContextTracker] Handler error:', error);
      }
    });
  }

  destroy(): void {
    this.isDestroyed = true;

    if (typeof window !== 'undefined') {
      this.activityListeners.forEach(({ type, handler }) => {
        window.removeEventListener(type, handler);
      });
      if (this.scrollHandler) {
        window.removeEventListener('scroll', this.scrollHandler);
      }
      if (this.popStateHandler) {
        window.removeEventListener('popstate', this.popStateHandler);
      }
    }
    this.activityListeners = [];
    this.scrollHandler = null;
    this.popStateHandler = null;

    if (this.inactiveTimer) {
      clearTimeout(this.inactiveTimer);
      this.inactiveTimer = null;
    }
    if (this.updateTimer) {
      clearInterval(this.updateTimer);
      this.updateTimer = null;
    }
    if (this.timeContextTimer) {
      clearInterval(this.timeContextTimer);
      this.timeContextTimer = null;
    }
    // 还原被包装的 history.pushState / replaceState，避免污染全局
    if (typeof window !== 'undefined' && this.originalPushState) {
      history.pushState = this.originalPushState;
      this.originalPushState = null;
    }
    if (typeof window !== 'undefined' && this.originalReplaceState) {
      history.replaceState = this.originalReplaceState;
      this.originalReplaceState = null;
    }
    this.pushStateHandler = null;
    this.replaceStateHandler = null;
    this.handlers.clear();
    this.scrollSamples = [];
    this.recentPageChanges = [];
  }
}

// 创建全局单例
export const live2dContextTracker = new Live2DContextTracker();
