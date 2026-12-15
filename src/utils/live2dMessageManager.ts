/**
 * Live2D消息管理器
 * 用于向洛天依Live2D看板娘发送消息提示
 * 重构版本：支持配置化消息、优化的显示逻辑和优先级机制
 */

import {
  getRandomMessage,
  WelcomeMessages,
  TimeMessages,
  ReadingMessages,
  ThemeMessages,
  MusicMessages,
  CopyMessages,
  MarkdownMessages,
  EasterEggMessages,
  GalleryMessages,
  MomentsMessages,
  ChangelogsMessages,
  RocoSimulatorMessages,
  ExternalLinkMessages,
  ContextAwareMessages,
  getTimeGreetingConfig,
  getPageMessageConfig,
  getHolidayMessageConfig,
  renderMessageTemplate,
  getContextAwareMessageConfig,
  type MessageConfig
} from '../setting/live2dMessages';
import { live2dContextTracker, type BehaviorContext } from './live2dContextTracker';

class Live2DMessageManager {
  private static instance: Live2DMessageManager;
  private isInitialized = false;
  // 队列条目可携带一个点击动作：气泡被点击时执行
  // queuedAt 用于丢弃排队过久的陈旧消息：连续悬停时队列会堆满早就过时的提示
  // path 记录入队页面：换页后，旧页面排队的消息不应在新页面冒出来
  private messageQueue: Array<{message: string, duration: number, priority: number, action?: () => void, queuedAt: number, path: string}> = [];
  private isDisplayingMessage = false;
  private currentTimeout: NodeJS.Timeout | null = null;
  // 当前消息所属页面：换页后据此判断旧页面的消息是否已经过时
  private currentMessagePath = '';
  // React 侧注册的气泡收起回调：hideMessage 只改管理器状态的话，气泡会一直挂到自然到期
  private hideHandler: (() => void) | null = null;
  private lastMessage = '';
  private lastMessageTime = 0;
  private readonly MESSAGE_COOLDOWN = 500; // 消息冷却时间（毫秒）
  private readonly MIN_MESSAGE_INTERVAL = 800; // 消息间最小间隔（毫秒）
  // 队列上限与过期时间：只保留优先级最高的 3 条，超过 8 秒的条目直接丢弃
  private readonly MAX_QUEUE_LENGTH = 3;
  private readonly QUEUE_MAX_AGE = 8000;
  private currentPriority = 0; // 当前显示消息的优先级
  
  // 彩蛋模式状态
  private isEasterEggMode = false;
  // 彩蛋消息优先级阈值
  private readonly EASTER_EGG_PRIORITY = 10;
  // 烟花模式状态（独立于彩蛋模式，优先级更高）
  private isFireworksMode = false;
  // 歌词模式状态：屏蔽所有 showMessage 调用（除歌词自身渲染外）
  private isLyricsMode = false;
  // 音乐播放静音模式：播放期间不弹任何普通消息，暂停后恢复
  private isQuietMode = false;
  // 歌词模式期间保存的原 window.showMessage（React 桥接版），用于退出时恢复
  // 第三参 action 是「气泡可点击」的动作回调，转发时必须原样透传
  private originalWindowShowMessage: ((text: string, timeout?: number, action?: () => void) => void) | null = null;
  // 上下文监听的取消函数，保证 startContextListening 幂等且可清理
  private contextListenerCleanup: (() => void) | null = null;

  // 性能优化：将关键词集合提取为类级别常量，避免每次调用时重新创建
  private static readonly KEYWORD_SET = new Set(['复制', '成功', '完成', '加载', '切换', '模式']);
  private static readonly GREETING_KEYWORDS = new Set(['你好', '洛天依']);
  /*
    同一页面只提醒一次的上下文消息。
    追踪器每分钟上报一次，timeOnPage 达标后如果不加限制，
    LONG_READ / LATE_NIGHT 会每分钟重复一句。事件型的消息
    （无操作、快速滚动、频繁返回）不在此列，允许再次触发。
  */
  private static readonly ONE_SHOT_CONTEXT_CONFIGS: ReadonlySet<MessageConfig> = new Set([
    ContextAwareMessages.LATE_NIGHT,
    ContextAwareMessages.LONG_READ,
    ContextAwareMessages.MORNING_BLOG,
    ContextAwareMessages.EVENING_GALLERY,
    ContextAwareMessages.NIGHT_TOOLS
  ]);

  private constructor() {}

  static getInstance(): Live2DMessageManager {
    if (!Live2DMessageManager.instance) {
      Live2DMessageManager.instance = new Live2DMessageManager();
    }
    return Live2DMessageManager.instance;
  }

  /**
   * 显示消息给Live2D看板娘
   * @param message 要显示的消息文本
   * @param duration 显示时长（毫秒），默认3000ms
   * @param priority 消息优先级（0-10），数值越高优先级越高，默认1
   * @param action 可选：气泡被点击时执行的动作（用于「继续阅读」等可交互消息）
   */
  showMessage(message: string, duration: number = 3000, priority: number = 1, action?: () => void): void {
    if (typeof window === 'undefined') return;

    // 烟花模式下阻塞所有消息（包括彩蛋消息）
    if (this.isFireworksMode) {
      return;
    }

    // 歌词模式下阻塞所有其他消息（歌词自身走直接 DOM 控制，不经过此方法）
    if (this.isLyricsMode) {
      return;
    }

    // 音乐播放期间静音：普通消息一律不弹，只放行彩蛋级别
    if (this.isQuietMode && priority < this.EASTER_EGG_PRIORITY) {
      return;
    }

    /*
      新页面已经开始发消息：说明路由已经切换，旧页面遗留的气泡/彩蛋模式
      不能再挡路（页面组件的 effect 早于布局组件执行，必须在这里先清）。
    */
    this.dropStalePageState();

    // 彩蛋消息处理（优先级 >= 10）
    if (priority >= this.EASTER_EGG_PRIORITY) {
      // 进入彩蛋模式：清除队列、中断当前消息、设置标志
      this.enterEasterEggMode();
      // 显示彩蛋消息
      this.displayMessage(message, duration, priority);
      return;
    }

    // 彩蛋模式下屏蔽普通消息
    if (this.isEasterEggMode) {
      return;
    }

    // 防止重复消息和消息洪水 - 增强防重复机制
    const now = Date.now();
    const isSimilarMessage = this.isSimilarToLastMessage(message);
    const timeSinceLastMessage = now - this.lastMessageTime;
    
    // 更严格的重复消息检测
    if (isSimilarMessage && timeSinceLastMessage < this.MESSAGE_COOLDOWN * 2) {
      return;
    }

    // 防止消息洪水 - 限制短时间内消息数量
    if (timeSinceLastMessage < 500 && priority < 3) {
      return;
    }

    // 如果正在显示消息，检查优先级
    if (this.isDisplayingMessage) {
      // 高优先级消息可以中断当前消息
      if (priority > this.currentPriority) {
        this.interruptCurrentMessage();
        this.displayMessage(message, duration, priority, action);
        return;
      }

      // 低优先级消息加入队列
      this.messageQueue.push({ message, duration, priority, action, queuedAt: now, path: this.getCurrentPath() });
      // 按优先级排序并清理过期/超长条目
      this.pruneQueue(now);
      return;
    }

    // 立即显示消息
    this.displayMessage(message, duration, priority, action);
  }

  /**
   * 整理队列：丢弃过期条目、换页前的条目，按优先级排序（同级取最新），并限制长度。
   *
   * 连续悬停标题/导航时，低优先级消息会不断堆积；不加限制的话，
   * 用户早就离开那个元素了，队列里的旧提示还会一条条慢悠悠放出来。
   */
  private pruneQueue(now: number): void {
    const path = this.getCurrentPath();
    this.messageQueue = this.messageQueue
      .filter((item) => item.path === path)
      .filter((item) => now - item.queuedAt <= this.QUEUE_MAX_AGE)
      .sort((a, b) => b.priority - a.priority || b.queuedAt - a.queuedAt)
      .slice(0, this.MAX_QUEUE_LENGTH);
  }

  /** 当前页面路径：用于判断排队消息是否已经跨页 */
  private getCurrentPath(): string {
    if (typeof window === 'undefined') return '';
    // 测试环境可能只 mock 了 window.showMessage，没有 location
    return window.location?.pathname ?? '';
  }

  /**
   * 内部消息显示方法
   */
  private displayMessage(message: string, duration: number, priority: number = 0, action?: () => void): void {
    this.isDisplayingMessage = true;
    this.currentMessagePath = this.getCurrentPath();
    this.lastMessage = message;
    this.lastMessageTime = Date.now();
    this.currentPriority = priority;

    // 清除之前的超时
    if (this.currentTimeout) {
      clearTimeout(this.currentTimeout);
    }

    // 优先调用保存的原 window.showMessage（绕过歌词模式下的重写转发器），
    // 避免 showFireworksMessage 等需要穿透模式屏蔽的内部调用被 canShowMessage 误拦
    const showFn = this.originalWindowShowMessage
      || (typeof window !== 'undefined' ? (window as any).showMessage : null);
    if (typeof showFn === 'function') {
      showFn.call(window, message, duration, action);
    } else {
      // window.showMessage 尚未就绪（理论上不会发生，组件挂载时即桥接）
      console.warn('[Live2D] showMessage 未就绪，跳过显示:', message);
    }

    // 设置消息结束后的处理
    this.currentTimeout = setTimeout(() => {
      this.onMessageComplete();
    }, duration);
  }

  /**
   * 中断当前消息显示
   */
  private interruptCurrentMessage(): void {
    if (this.currentTimeout) {
      clearTimeout(this.currentTimeout);
      this.currentTimeout = null;
    }
    
    // 如果当前是彩蛋消息，退出彩蛋模式
    if (this.currentPriority >= this.EASTER_EGG_PRIORITY) {
      this.exitEasterEggMode();
    }
    
    // 重置状态
    this.isDisplayingMessage = false;
    this.currentPriority = 0;
  }

  /**
   * 注册/注销气泡收起回调（由 React 侧在挂载时注册）。
   * 管理器只维护逻辑状态，真正把气泡内容清空需要 React 配合。
   */
  setHideHandler(handler: (() => void) | null): void {
    this.hideHandler = handler;
  }

  /**
   * 路由切换后清掉旧页面遗留的显示状态。
   * 新页面自己的消息（currentMessagePath 已等于新路径）不受影响，
   * 避免布局组件的 effect 晚于页面组件执行时把新欢迎语误伤。
   */
  dropStalePageState(): void {
    const path = this.getCurrentPath();

    if (this.isDisplayingMessage && this.currentMessagePath !== path) {
      this.interruptCurrentMessage();
      this.currentMessagePath = '';
      this.hideHandler?.();
    }
    if (!this.isDisplayingMessage && this.isEasterEggMode) {
      this.exitEasterEggMode();
    }

    // 队列里旧页面的条目直接丢弃
    this.messageQueue = this.messageQueue.filter((item) => item.path === path);
  }

  /**
   * 进入彩蛋模式
   * 1. 清除消息队列
   * 2. 中断当前消息
   * 3. 设置彩蛋模式标志
   */
  private enterEasterEggMode(): void {
    // 清除消息队列
    this.clearMessageQueue();
    
    // 中断当前消息
    this.interruptCurrentMessage();
    
    // 进入彩蛋模式
    this.isEasterEggMode = true;
  }

  /**
   * 退出彩蛋模式
   * 恢复正常的消息处理流程
   */
  private exitEasterEggMode(): void {
    this.isEasterEggMode = false;
  }

  /**
   * 进入烟花模式
   * 阻塞所有消息（包括彩蛋消息）
   */
  enterFireworksMode(): void {
    // 清除消息队列
    this.clearMessageQueue();
    // 中断当前消息
    this.interruptCurrentMessage();
    // 进入烟花模式
    this.isFireworksMode = true;
  }

  /**
   * 退出烟花模式
   * 恢复正常的消息处理流程
   */
  exitFireworksMode(): void {
    this.isFireworksMode = false;
  }

  /**
   * 检查是否处于烟花模式
   */
  isInFireworksMode(): boolean {
    return this.isFireworksMode;
  }

  /**
   * 判断一条「直连显示」的消息在彩蛋期间是否应当被拦截
   *
   * 为什么需要这个方法：
   * 本管理器的 showMessage 能靠 isEasterEggMode 屏蔽普通消息，但前提是消息走了 showMessage。
   * 实际上有几条高频旁路是直接调用 React 侧的 updateMessage 落到气泡上的，
   * 完全不经过本管理器，因此优先级与彩蛋模式对它们形同虚设：
   *   1. 一言定时器（每 45 秒拉一句）—— 撞上 9 秒彩蛋的概率约两成，是最主要的元凶
   *   2. live2dEventEmitter 的 custom-message 事件
   *   3. 任何直接调用 window.showMessage 的三方脚本
   * 由 React 侧在显示前调用本方法做一次兜底过滤，即可把这几条旁路统一纳入彩蛋保护。
   *
   * 判定要点：彩蛋消息自身也是经过 updateMessage 显示到气泡上的，
   * 所以绝不能「彩蛋模式下拒绝一切」，只拦「内容与当前彩蛋不同」的那些。
   * displayMessage 在调用显示函数之前就已把文本写入 lastMessage，
   * 因此此刻 lastMessage 记录的恰好是正在展示的彩蛋原文，可直接用于比对。
   *
   * @param text 即将直连显示的消息文本
   * @returns true 表示应当拦截（静默丢弃）
   */
  shouldBlockDirectMessage(text: string): boolean {
    // 音乐播放期间静音：直连消息同样不打扰
    if (this.isQuietMode) return true;
    // 不在彩蛋模式，无需拦截
    if (!this.isEasterEggMode) return false;
    // 内容相同视为彩蛋自身的显示，放行
    return text !== this.lastMessage;
  }

  /**
   * 进入歌词模式
   * 屏蔽所有普通消息（除烟花彩蛋可穿透），歌词自身走独立 DOM 渲染不经过此处
   * 重写 window.showMessage 为带优先级过滤的转发器
   */
  enterLyricsMode(): void {
    if (this.isLyricsMode) return;

    this.clearMessageQueue();
    this.interruptCurrentMessage();
    this.isLyricsMode = true;
    this.overrideWindowShowMessage();
  }

  /**
   * 退出歌词模式
   * 恢复之前保存的 window.showMessage
   */
  exitLyricsMode(): void {
    this.isLyricsMode = false;

    // 静音/烟花模式仍会接管消息，不能在这里提前恢复原始 showMessage
    if (
      typeof window !== 'undefined' &&
      this.originalWindowShowMessage &&
      !this.isQuietMode &&
      !this.isFireworksMode
    ) {
      (window as any).showMessage = this.originalWindowShowMessage;
      this.originalWindowShowMessage = null;
    }
  }

  /**
   * 进入音乐静音模式
   *
   * 播放期间收起当前气泡、清空排队消息，并屏蔽普通消息；
   * 彩蛋级别（>=10）仍可穿透，避免用户主动触发的彩蛋被吞掉。
   */
  enterQuietMode(): void {
    if (this.isQuietMode) return;

    this.clearMessageQueue();
    this.interruptCurrentMessage();
    this.isQuietMode = true;
    this.overrideWindowShowMessage();
  }

  /**
   * 退出音乐静音模式，恢复普通消息
   */
  exitQuietMode(): void {
    if (!this.isQuietMode) return;

    this.isQuietMode = false;

    if (
      typeof window !== 'undefined' &&
      this.originalWindowShowMessage &&
      !this.isLyricsMode &&
      !this.isFireworksMode
    ) {
      (window as any).showMessage = this.originalWindowShowMessage;
      this.originalWindowShowMessage = null;
    }
  }

  /**
   * 检查是否处于音乐静音模式
   */
  isInQuietMode(): boolean {
    return this.isQuietMode;
  }

  /**
   * 重写 window.showMessage 为带优先级过滤的转发器（幂等，可重复调用）
   * 1. 首次调用时保存当前 window.showMessage（React 桥接版），避免重入覆盖
   * 2. 替换为转发函数：先过 canShowMessage 过滤，通过则调保存的原函数显示
   *
   * 不会循环：转发函数直接调 originalWindowShowMessage，
   * 不走 manager 内部，不会触发 canShowMessage 再次检查
   */
  private overrideWindowShowMessage(): void {
    if (typeof window === 'undefined') return;
    const w = window as any;
    if (!this.originalWindowShowMessage && typeof w.showMessage === 'function') {
      this.originalWindowShowMessage = w.showMessage;
    }
    const self = this;
    w.showMessage = function (text: string, timeout?: number, action?: () => void) {
      // window.showMessage 是普通消息入口，priority=1
      if (self.canShowMessage(1) && self.originalWindowShowMessage) {
        self.originalWindowShowMessage.call(window, text, timeout, action);
      }
      // canShowMessage 返回 false（歌词/烟花/彩蛋模式）：静默丢弃
    };
  }

  /**
   * 检查是否处于歌词模式
   */
  isInLyricsMode(): boolean {
    return this.isLyricsMode;
  }

  /**
   * 统一的消息显示判定：合并烟花/歌词/彩蛋三个模式的状态检查
   * @param priority 消息优先级（0-10），数值越高越优先
   * @returns 是否允许显示该消息
   *
   * 优先级规则：
   * - 烟花模式：仅允许 priority >= 10（彩蛋）的 showFireworksMessage 穿透
   * - 歌词模式：完全阻塞（歌词自身直接 innerHTML，不走 showMessage）
   * - 彩蛋模式：仅允许 priority >= 10 的彩蛋消息
   * - 正常模式：全部允许
   */
  private canShowMessage(priority: number): boolean {
    if (typeof window === 'undefined') return false;
    if (this.isFireworksMode) {
      return priority >= this.EASTER_EGG_PRIORITY;
    }
    // 音乐静音模式：普通消息一律拦截，彩蛋级别可穿透
    if (this.isQuietMode) {
      return priority >= this.EASTER_EGG_PRIORITY;
    }
    if (this.isLyricsMode) {
      return false;
    }
    if (this.isEasterEggMode && priority < this.EASTER_EGG_PRIORITY) {
      return false;
    }
    return true;
  }

  /**
   * 显示烟花消息（仅在烟花模式下使用）
   * 此方法绕过烟花模式的阻塞，用于显示烟花相关的消息
   */
  showFireworksMessage(message: string, duration: number = 5000): void {
    // 直接显示消息，不经过正常的阻塞检查
    this.displayMessage(message, duration, 10);
  }

  /**
   * 消息显示完成后的处理
   */
  private onMessageComplete(): void {
    // 如果是彩蛋消息结束，退出彩蛋模式
    if (this.currentPriority >= this.EASTER_EGG_PRIORITY) {
      this.exitEasterEggMode();
    }

    this.isDisplayingMessage = false;
    this.currentPriority = 0;

    // 烟花模式下不处理队列中的消息
    if (this.isFireworksMode) {
      return;
    }

    // 检查队列中是否有待显示的消息
    if (this.messageQueue.length > 0) {
      this.pruneQueue(Date.now());
      const nextMessage = this.messageQueue.shift();
      if (nextMessage) {
        // 延迟一点时间再显示下一条消息，避免消息闪烁
        setTimeout(() => {
          /*
            这 300ms 里状态可能已经变了，出队前必须重新检查：
            - 进入了彩蛋/烟花/歌词模式：排队消息一律丢弃，不能顶掉模式内的内容；
            - 已经换页：入队时的页面提示不该在新页面出现；
            - 已有新消息在显示：只有优先级更高才打断，否则这条排队消息已经过时。
            （此前无条件 displayMessage，会把刚显示的新消息直接覆盖掉。）
          */
          if (this.isFireworksMode || this.isLyricsMode || this.isEasterEggMode) return;
          if (nextMessage.path !== this.getCurrentPath()) return;
          if (this.isDisplayingMessage) {
            if (nextMessage.priority <= this.currentPriority) return;
            this.interruptCurrentMessage();
          }
          this.displayMessage(nextMessage.message, nextMessage.duration, nextMessage.priority, nextMessage.action);
        }, 300);
      }
    }
  }

  /**
   * 主动隐藏当前显示的消息
   * @param delay 延迟时间（毫秒），默认0立即隐藏
   * @param maxPriority 最大优先级，只有当前消息优先级小于等于此值时才隐藏，默认5（中等优先级）
   */
  hideMessage(delay: number = 0, maxPriority: number = 5): void {
    if (typeof window === 'undefined') return;

    // 检查当前消息的优先级，只有低优先级消息才允许被隐藏
    if (this.currentPriority > maxPriority) {
      return;
    }

    // 如果指定了延迟，使用延迟隐藏
    if (delay > 0) {
      /*
        记录此刻的消息时间戳：延迟期间如果已经换成新消息，
        这次「离开悬停」不该把读者刚看到的新内容一起收掉。
      */
      const targetMessageTime = this.lastMessageTime;
      setTimeout(() => {
        if (this.lastMessageTime !== targetMessageTime) return;
        if (this.currentPriority <= maxPriority) {
          this.performHideMessage();
        }
      }, delay);
    } else {
      // 立即隐藏
      this.performHideMessage();
    }
  }

  /**
   * 执行隐藏消息的实际操作
   */
  private performHideMessage(): void {
    // 清除当前超时
    if (this.currentTimeout) {
      clearTimeout(this.currentTimeout);
      this.currentTimeout = null;
    }

    // 如果当前是彩蛋消息，退出彩蛋模式
    if (this.currentPriority >= this.EASTER_EGG_PRIORITY) {
      this.exitEasterEggMode();
    }

    this.isDisplayingMessage = false;
    this.currentPriority = 0;
    this.currentMessagePath = '';

    // 通知 React 侧把气泡收起（此前只重置管理器状态，气泡会挂到自然到期）
    this.hideHandler?.();
  }

  /**
   * 清除消息队列
   */
  clearMessageQueue(): void {
    this.messageQueue = [];
  }

  /**
   * 强制重置消息管理器状态
   * 用于处理异常情况或组件卸载时清理状态
   */
  forceReset(): void {
    // 清除所有定时器
    if (this.currentTimeout) {
      clearTimeout(this.currentTimeout);
      this.currentTimeout = null;
    }

    // 退出彩蛋模式
    if (this.isEasterEggMode) {
      this.exitEasterEggMode();
    }

    /*
      歌词模式会重写 window.showMessage 为带过滤的转发器，
      不在这里退出的话，重置后所有消息都会被静默丢弃、且再也恢复不了。
      烟花模式同理（阻塞全部消息），一并清掉。
    */
    if (this.isLyricsMode) {
      this.exitLyricsMode();
    }
    if (this.isQuietMode) {
      this.exitQuietMode();
    }
    this.isFireworksMode = false;

    // 重置所有状态
    this.isDisplayingMessage = false;
    this.currentPriority = 0;
    this.currentMessagePath = '';
    this.messageQueue = [];
    this.lastMessage = '';
    this.lastMessageTime = 0;
  }

  /**
   * 检查消息是否与上一条消息相似（性能优化版）
   */
  private isSimilarToLastMessage(message: string): boolean {
    if (!this.lastMessage) return false;

    // 完全相同的消息 - 最快路径
    if (message === this.lastMessage) return true;

    // 问候语组合检查：两条消息都包含问候关键词才算相似
    const hasGreeting = (msg: string): boolean => {
      for (const keyword of Live2DMessageManager.GREETING_KEYWORDS) {
        if (msg.includes(keyword)) return true;
      }
      return false;
    };

    if (hasGreeting(message) && hasGreeting(this.lastMessage)) {
      return true;
    }

    // 关键词匹配：使用 Set 进行 O(1) 查找
    let currentHasKeyword = false;
    let lastHasKeyword = false;

    Live2DMessageManager.KEYWORD_SET.forEach(keyword => {
      if (!currentHasKeyword && message.includes(keyword)) {
        currentHasKeyword = true;
      }
      if (!lastHasKeyword && this.lastMessage.includes(keyword)) {
        lastHasKeyword = true;
      }
    });

    return currentHasKeyword && lastHasKeyword;
  }

  /**
   * 获取当前状态信息
   */
  getStatus(): { isDisplaying: boolean; queueLength: number; lastMessage: string; isEasterEggMode: boolean; isFireworksMode: boolean } {
    return {
      isDisplaying: this.isDisplayingMessage,
      queueLength: this.messageQueue.length,
      lastMessage: this.lastMessage,
      isEasterEggMode: this.isEasterEggMode,
      isFireworksMode: this.isFireworksMode
    };
  }

  /**
   * 本次会话是否已经由启动时的深夜提醒占位。
   * 深夜提醒有两种入口：
   * 1. 页面加载后的一次性 ambient 消息（LuoTianyiLive2D，写入同 key）；
   * 2. 上下文追踪器在 23:00–06:00 的常规 LATE_NIGHT 消息。
   * 已走第 1 条时跳过第 2 条，避免一分钟内提醒两遍。
   */
  private hasAmbientLateNightMessage(): boolean {
    try {
      return (
        typeof window !== 'undefined' &&
        window.sessionStorage.getItem('live2d-late-night-ambient') === '1'
      );
    } catch {
      return false;
    }
  }

  /**
   * 显示上下文感知消息
   * 根据用户行为和上下文智能选择消息
   */
  showContextAwareMessage(context: BehaviorContext): void {
    const config = getContextAwareMessageConfig(context);
    if (!config) return;

    if (
      config === ContextAwareMessages.LATE_NIGHT &&
      this.hasAmbientLateNightMessage()
    ) {
      return;
    }

    const message = getRandomMessage(config);
    this.showMessage(message, config.duration, config.priority);
  }
  
  /**
   * 启动上下文监听
   * 自动根据用户行为显示智能消息
   * @returns 取消监听的函数；重复调用时返回已有的取消函数，不会重复注册
   */
  startContextListening(): () => void {
    // 幂等：已注册则直接返回现有取消函数，避免重复注册导致消息重复与泄漏
    if (this.contextListenerCleanup) {
      return this.contextListenerCleanup;
    }

    let lastContextMessageTime = 0;
    const MESSAGE_COOLDOWN = 30000; // 30秒冷却
    // 本页已经提醒过的一次性上下文消息（换页时清空）
    const shownOneShot = new Set<MessageConfig>();
    let listenerPath = live2dContextTracker.getContext().currentPage;

    const unsubscribe = live2dContextTracker.onBehaviorChange((context) => {
      // 换页后重新允许「长时间/深夜」这类一次性提醒
      if (context.currentPage !== listenerPath) {
        listenerPath = context.currentPage;
        shownOneShot.clear();
      }

      const now = Date.now();
      if (now - lastContextMessageTime < MESSAGE_COOLDOWN) {
        return;
      }

      /*
        只在有明显行为变化时显示消息。
        timeOnPage > 300 用于放行「长时间阅读」与「时间+页面组合」两类消息——
        追踪器会周期性上报，缺了这条门控它们永远抽不到。
      */
      if (context.isInactive ||
          context.scrollSpeed === 'fast' ||
          context.returnVisits > 2 ||
          context.timeOnPage > 300 ||
          (context.isLateNight && context.timeOnPage > 60)) {
        const config = getContextAwareMessageConfig(context);
        if (!config) return;

        // 时间型提醒每页只说一次，避免每分钟重复同一句
        if (Live2DMessageManager.ONE_SHOT_CONTEXT_CONFIGS.has(config)) {
          if (shownOneShot.has(config)) return;
          shownOneShot.add(config);
        }

        this.showContextAwareMessage(context);
        lastContextMessageTime = now;
      }
    });

    this.contextListenerCleanup = () => {
      unsubscribe();
      this.contextListenerCleanup = null;
    };

    return this.contextListenerCleanup;
  }

  /**
   * 停止上下文监听，释放已注册的 handler
   */
  stopContextListening(): void {
    if (this.contextListenerCleanup) {
      this.contextListenerCleanup();
    }
  }
}

// 创建单例实例
const live2dMessageManager = Live2DMessageManager.getInstance();

export default live2dMessageManager;

/**
 * 便捷方法：显示配置化消息
 */
export class Live2DMessageHelper {
  /**
   * 显示欢迎消息
   */
  static showWelcomeMessage(type: 'PAGE_LOAD' | 'WELCOME_BACK' = 'PAGE_LOAD'): void {
    const config = WelcomeMessages[type];
    live2dMessageManager.showMessage(
      getRandomMessage(config),
      config.duration,
      config.priority
    );
  }

  /**
   * 显示页面消息
   */
  static showPageMessage(pageType: string): void {
    const config = getPageMessageConfig(pageType);
    live2dMessageManager.showMessage(
      getRandomMessage(config),
      config.duration,
      config.priority
    );
  }

  /**
   * 显示时间问候
   */
  static showTimeGreeting(hour?: number): void {
    const h = hour ?? new Date().getHours();
    const config = getTimeGreetingConfig(h);
    live2dMessageManager.showMessage(
      getRandomMessage(config),
      config.duration,
      config.priority
    );
  }

  /**
   * 显示阅读进度消息
   */
  static showReadingProgress(progress: number): void {
    let config;
    if (progress >= 75) {
      config = ReadingMessages.THREE_QUARTERS;
    } else if (progress >= 50) {
      config = ReadingMessages.HALF;
    } else if (progress >= 25) {
      config = ReadingMessages.QUARTER;
    } else {
      return;
    }
    live2dMessageManager.showMessage(
      getRandomMessage(config),
      config.duration,
      config.priority
    );
  }

  /**
   * 显示主题切换消息
   */
  static showThemeMessage(theme: 'light' | 'dark' | 'system'): void {
    const config = ThemeMessages[theme.toUpperCase() as keyof typeof ThemeMessages];
    if (config) {
      live2dMessageManager.showMessage(
        getRandomMessage(config),
        config.duration,
        config.priority
      );
    }
  }

  /**
   * 显示音乐消息
   */
  static showMusicMessage(action: 'PLAY' | 'PAUSE'): void {
    const config = MusicMessages[action];
    live2dMessageManager.showMessage(
      getRandomMessage(config),
      config.duration,
      config.priority
    );
  }

  /**
   * 显示复制消息
   */
  static showCopyMessage(): void {
    const config = CopyMessages.COPY;
    live2dMessageManager.showMessage(
      getRandomMessage(config),
      config.duration,
      config.priority
    );
  }

  /**
   * 显示Markdown编辑器消息
   */
  static showMarkdownMessage(
    action: keyof typeof MarkdownMessages
  ): void {
    const config = MarkdownMessages[action];
    if (config) {
      live2dMessageManager.showMessage(
        getRandomMessage(config),
        config.duration,
        config.priority
      );
    }
  }

  /**
   * 显示节日或特殊日期消息
   * 返回是否显示了节日消息
   *
   * 年份一并传入：七夕、中秋等农历节日需要公历年份才能换算。
   */
  static showHolidayMessage(month?: number, date?: number): boolean {
    const now = new Date();
    const m = month ?? (now.getMonth() + 1);
    const d = date ?? now.getDate();
    const config = getHolidayMessageConfig(m, d, now.getFullYear());
    
    if (config) {
      live2dMessageManager.showMessage(
        getRandomMessage(config),
        config.duration,
        config.priority
      );
      return true;
    }
    return false;
  }

  /**
   * 显示页面停留时间消息
   */
  static showStayTimeMessage(minutes: number): void {
    let config;
    if (minutes >= 30) {
      config = TimeMessages.STAY_TIME.THIRTY_MINUTES;
    } else if (minutes >= 15) {
      config = TimeMessages.STAY_TIME.FIFTEEN_MINUTES;
    } else if (minutes >= 10) {
      config = TimeMessages.STAY_TIME.TEN_MINUTES;
    } else if (minutes >= 5) {
      config = TimeMessages.STAY_TIME.FIVE_MINUTES;
    } else {
      return;
    }
    live2dMessageManager.showMessage(
      getRandomMessage(config),
      config.duration,
      config.priority
    );
  }

  /**
   * 智能页面消息：优先显示节日消息，然后是页面消息，最后是时间问候
   */
  static showSmartPageMessage(pageType: string): void {
    // 先尝试显示节日消息
    if (this.showHolidayMessage()) {
      return;
    }
    
    // 30% 概率显示时间问候，70% 概率显示页面消息
    if (Math.random() < 0.3) {
      this.showTimeGreeting();
    } else {
      this.showPageMessage(pageType);
    }
  }

  /**
   * 显示隐藏文章的彩蛋消息
   * 当用户打开 frontmatter 标记了 hidden 的文章时触发
   */
  static showHiddenTagEasterEgg(): void {
    // 随机选择发现消息或特别提示
    const useDiscovery = Math.random() < 0.6; // 60% 概率显示发现消息

    if (useDiscovery) {
      const config = EasterEggMessages.HIDDEN_TAG.DISCOVERY;
      live2dMessageManager.showMessage(
        getRandomMessage(config),
        config.duration,
        config.priority
      );
    } else {
      const config = EasterEggMessages.HIDDEN_TAG.SPECIAL_NOTE;
      live2dMessageManager.showMessage(
        getRandomMessage(config),
        config.duration,
        config.priority
      );
    }
  }

  /**
   * 显示特定文章的专属彩蛋消息
   * 当用户打开配置了专属彩蛋的文章时触发（按 slug 匹配）
   * @param slug 文章 slug
   */
  static showArticleEasterEgg(slug: string): void {
    const config = EasterEggMessages.ARTICLE[slug];
    if (!config) return;

    live2dMessageManager.showMessage(
      getRandomMessage(config),
      config.duration,
      config.priority
    );
  }

  // 列表悬停彩蛋的延迟定时器：连续悬停只保留最后一次，换页时作废
  private static pendingListHoverTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * 显示博客列表页悬停彩蛋消息
   * 当用户悬停配置了彩蛋的文章卡片时触发（按 slug 匹配）
   * @param slug 文章 slug
   * @returns 是否命中了彩蛋（true 表示已处理，调用方无需再显示普通悬停消息）
   */
  static showListHoverEasterEgg(slug: string): boolean {
    const config = EasterEggMessages.LIST_HOVER[slug];
    if (!config) return false;
    if (typeof window === 'undefined') return true;

    live2dMessageManager.clearMessageQueue();

    /*
      连续悬停时只保留最后一次：旧的 200ms 定时器不清掉，
      会接连弹多个彩蛋互相打断，最后只剩最后一条可见。
    */
    if (Live2DMessageHelper.pendingListHoverTimer) {
      clearTimeout(Live2DMessageHelper.pendingListHoverTimer);
      Live2DMessageHelper.pendingListHoverTimer = null;
    }

    const path = window.location.pathname;
    Live2DMessageHelper.pendingListHoverTimer = setTimeout(() => {
      Live2DMessageHelper.pendingListHoverTimer = null;
      // 悬停后立刻点进文章：延迟的彩蛋不该落到新页面上
      if (window.location.pathname !== path) return;
      live2dMessageManager.showMessage(
        getRandomMessage(config),
        config.duration,
        config.priority
      );
    }, 200);
    return true;
  }

  /**
   * 显示「时光河流滑到最右端」彩蛋消息
   * 归档页把时间轴滑到最右端（时间最早处）时触发，
   * 与页面末端的题词「悟已往之不谏，知来者之可追」相呼应
   */
  static showArchiveRiverEndEasterEgg(): void {
    const config = EasterEggMessages.ARCHIVE_RIVER_END;
    live2dMessageManager.showMessage(
      getRandomMessage(config),
      config.duration,
      config.priority
    );
  }

  /**
   * 显示画廊页面消息
   * @param type 消息类型（PAGE_VISIT, CATEGORY_CHANGE, IMAGE_PREVIEW, PREVIEW_CLOSE, SCROLL）
   * @param data 可选数据，用于模板渲染（如 {category} 占位符替换）
   */
  static showGalleryMessage(
    type: 'PAGE_VISIT' | 'CATEGORY_CHANGE' | 'IMAGE_PREVIEW' | 'PREVIEW_CLOSE' | 'SCROLL',
    data?: { category?: string }
  ): void {
    const config = GalleryMessages[type];
    if (!config) return;

    let message = getRandomMessage(config);

    // 处理模板占位符：将 {category} 替换为实际分类名
    if (type === 'CATEGORY_CHANGE' && data?.category) {
      message = renderMessageTemplate(message, { category: data.category });
    }

    live2dMessageManager.showMessage(
      message,
      config.duration,
      config.priority
    );
  }

  /**
   * 显示个人动态页面消息
   * @param type 消息类型（目前仅支持 PAGE_VISIT）
   */
  static showMomentsMessage(type: 'PAGE_VISIT'): void {
    const config = MomentsMessages[type];
    if (!config) return;

    live2dMessageManager.showMessage(
      getRandomMessage(config),
      config.duration,
      config.priority
    );
  }

  /**
   * 显示更新日志页面消息
   * @param type 消息类型（目前仅支持 PAGE_VISIT）
   */
  static showChangelogsMessage(type: 'PAGE_VISIT'): void {
    const config = ChangelogsMessages[type];
    if (!config) return;

    live2dMessageManager.showMessage(
      getRandomMessage(config),
      config.duration,
      config.priority
    );
  }

  /**
   * 显示洛克王国宠物模拟器消息
   * @param type 消息类型（PAGE_VISIT, ADD_TO_LINEUP, REMOVE_FROM_LINEUP, SWITCH_SKIN, SELECT_TALENT, CLEAR_LINEUP, BAN_PET, UNBAN_PET, LINEUP_FULL, EXCLUSIVE_CONFLICT）
   */
  static showRocoSimulatorMessage(
    type: 'PAGE_VISIT' | 'ADD_TO_LINEUP' | 'REMOVE_FROM_LINEUP' | 'SWITCH_SKIN' | 'SELECT_TALENT' | 'CLEAR_LINEUP' | 'BAN_PET' | 'UNBAN_PET' | 'LINEUP_FULL' | 'EXCLUSIVE_CONFLICT'
  ): void {
    const config = RocoSimulatorMessages[type];
    if (!config) return;

    live2dMessageManager.showMessage(
      getRandomMessage(config),
      config.duration,
      config.priority
    );
  }

  /**
   * 显示外链跳转提醒相关消息
   * @param type 消息类型（BLOCKED 拦截提醒 / CONTINUE 继续访问 / BACK 返回上一页 / COPY 复制链接）
   */
  static showExternalLinkMessage(
    type: 'BLOCKED' | 'CONTINUE' | 'BACK' | 'COPY'
  ): void {
    const config = ExternalLinkMessages[type];
    if (!config) return;

    live2dMessageManager.showMessage(
      getRandomMessage(config),
      config.duration,
      config.priority
    );
  }
}