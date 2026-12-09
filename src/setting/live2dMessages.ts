import { getLunar } from 'chinese-lunar-calendar';

/**
 * Live2D 消息配置文件
 * 包含所有普通消息的配置，彩蛋消息保留在原系统中
 *
 * 消息类型说明：
 * - WELCOME: 欢迎消息（页面加载、欢迎回来等）
 * - INTERACTION: 互动消息（鼠标悬停、点击等）
 * - PAGE: 页面相关消息（不同页面的欢迎语）
 * - TIME: 时间相关消息（问候、停留时间等）
 * - READING: 阅读进度消息
 * - THEME: 主题切换消息
 * - MUSIC: 音乐相关消息
 * - COPY: 复制内容消息
 * - MARKDOWN: Markdown编辑器相关消息
 * - GENERAL: 通用消息
 */

export interface MessageConfig {
  messages: readonly string[];
  duration: number;
  priority: number;
  /**
   * 可选的抽取权重，数组长度需与 messages 一致。
   *
   * 为什么需要它：默认所有消息等概率抽取，但某些配置里句子的「分量」并不相同。
   * 以归档页彩蛋为例，前四句是原创文案、后四句是歌词引用，
   * 创作者希望原创部分出现得更多，就需要能按权重分配概率。
   *
   * 实现要点：数组里存的是「相对整数」，不要求加起来等于 100。
   * 例如 [3,3,3,3,1,1,1,1] 表示前四句各占 3/16（合计 75%），后四句各占 1/16（合计 25%）。
   * 未配置该项（或长度不匹配）时退化为等概率，保证老配置行为不变。
   */
  weights?: readonly number[];
}

// 消息优先级定义
export const MessagePriority = {
  LOW: 1,
  NORMAL: 3,
  MEDIUM: 5,
  HIGH: 7,
  URGENT: 9,
  // 彩蛋消息：高于所有常规消息，确保彩蛋触发时不被覆盖
  EASTER_EGG: 10,
} as const;

// 消息显示时长定义（毫秒）
export const MessageDuration = {
  SHORT: 2000,
  NORMAL: 3000,
  LONG: 4000,
} as const;

/**
 * 欢迎消息配置
 */
export const WelcomeMessages = {
  // 页面初次加载欢迎
  PAGE_LOAD: {
    messages: [
      '天依来啦！很高兴见到你～',
      '欢迎光临！天依在这里陪你～',
      '你来啦！今天也要开心哦～',
      '天依已上线！准备好开始了吗？'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  },

  // 欢迎回来（页面重新可见）
  WELCOME_BACK: {
    messages: [
      '你回来啦！天依一直在这里等你～',
      '欢迎回来！继续刚才的阅读吧～',
      '天依没有离开过哦～',
      '页面重新可见了呢，太好了！',
      '天依想念你了～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  }
} as const;

/**
 * 互动消息配置
 */
export const InteractionMessages = {
  // 标题悬停
  TITLE_HOVER: {
    messages: [
      '这个标题看起来很吸引人呢！',
      '想点进去看看吗？',
      '感兴趣的话就打开看看吧～',
      '标题里有不少故事哦～'
    ],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },

  // 搜索框悬停
  SEARCH_HOVER: {
    messages: [
      '在找什么东西呢，需要帮忙吗？',
      '搜索很重要哦，天依来帮你～',
      '找不到想要的内容吗？',
      '有什么想知道的吗？'
    ],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },

  // 导航链接悬停
  NAVIGATION_HOVER: {
    messages: [
      '这里好像有很好玩的内容！',
      '要去看其他地方吗？',
      '导航很重要呢～',
      '想去哪里看看呢？'
    ],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },

  // 点击看板娘
  LIVE2D_CLICK: {
    messages: [
      '想听我唱歌吗？',
      '天依很萌的！',
      '要请我吃小笼包吗qwq',
      '呀！你好呀～',
      '有什么事吗？'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  }
} as const;

/**
 * 页面相关消息配置
 */
export const PageMessages = {
  // 关于页面
  ABOUT: {
    messages: [
      '想了解博主更多信息吗？这里有很多有趣的故事哦～',
      '关于页面能让我们更好地了解博主的背景和兴趣～',
      '每个博主的关于页面都很有特色呢！',
      '来认识一下博主吧～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  },

  // 归档页面
  ARCHIVE: {
    messages: [
      '这里记录了博主的所有创作历程呢～',
      '归档页面就像时间胶囊，记录着点点滴滴～',
      '可以按时间顺序回顾博主的成长轨迹哦！',
      '来看看博主都写了些什么吧～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  },

  // 留言板
  GUESTBOOK: {
    messages: [
      '留言板是和大家交流的好地方，有什么想说的吗？',
      '这里可以留下你的想法和建议，博主会很开心的～',
      '天依也喜欢热闹的留言板呢！',
      '来留句话吧～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  },

  // 博客文章页面
  BLOGS: {
    messages: [
      '开始阅读新文章了呢，天依陪你一起～',
      '这篇文章看起来很有意思，期待你的感想～',
      '博主的文笔真不错，天依也学到了很多呢～',
      '来看看这篇文章吧～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  },

  // 工具页面
  TOOLS: {
    messages: [
      '工具页面有很多实用的功能哦，试试看吧～',
      '这里的小工具会让你的体验更加便利呢！',
      '天依也觉得这些工具很实用呢～',
      '来试试这些工具吧～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  },

  // 设置页面
  SETTINGS: {
    messages: [
      '想要个性化你的浏览体验吗？这里可以调整各种设置哦～',
      '设置页面让你可以按照自己的喜好来定制界面～',
      '天依也喜欢个性化的设置呢！',
      '来调整一下设置吧～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  },

  // 友链页面
  FRIENDS: {
    messages: [
      '这里是友链页面～认识一下博主的朋友们吧！',
      '友情链接是博主和其他博主之间的桥梁呢～',
      '来看看都有哪些有趣的博客吧～',
      '欢迎和博主交换友链哦～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  },

  // 相关链接页面
  LINKS: {
    messages: [
      '这里是相关链接页面～收集了很多有用的资源！',
      '来看看博主推荐的一些好网站吧～',
      '这些链接都是博主精心挑选的呢～',
      '说不定能找到你感兴趣的内容哦～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  },

  // 其他页面
  OTHER: {
    messages: [
      '欢迎来到这个页面！天依在这里等你哦～',
      '这是一个特别的页面呢，有什么新发现吗？',
      '天依会在这里陪伴你浏览每一个页面～',
      '来到新页面了呢～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  }
} as const;

/**
 * 时间相关消息配置
 */
export const TimeMessages = {
  // 时间段问候
  GREETING: {
    MIDNIGHT: {
      messages: ['凌晨好～新的一天从此刻开始呢', '这个点还醒着，天依陪着你～'],
      duration: MessageDuration.NORMAL,
      priority: MessagePriority.LOW
    },
    MORNING: {
      messages: ['早上好！今天也要充满活力哦～', '新的一天开始啦！'],
      duration: MessageDuration.NORMAL,
      priority: MessagePriority.LOW
    },
    AFTERNOON: {
      messages: ['下午好！午后的阳光很适合阅读呢～', '下午好，来杯茶吧～'],
      duration: MessageDuration.NORMAL,
      priority: MessagePriority.LOW
    },
    EVENING: {
      messages: ['晚上好！天依陪你度过美好的夜晚～', '夜幕降临了呢～'],
      duration: MessageDuration.NORMAL,
      priority: MessagePriority.LOW
    }
  },

  // 页面停留时间
  STAY_TIME: {
    FIVE_MINUTES: {
      messages: [
        '你已经在这里停留了5分钟呢，天依很开心能陪伴你～',
        '5分钟过去了，还看得津津有味呢～',
        '不知不觉聊了5分钟啦，喜欢这里吗？'
      ],
      duration: MessageDuration.NORMAL,
      priority: MessagePriority.LOW
    },
    TEN_MINUTES: {
      messages: [
        '10分钟了！看来你对这个内容很感兴趣呢～',
        '10分钟啦，要不要喝口水休息一下～',
        '已经10分钟了呢，天依一直在这里陪你～'
      ],
      duration: MessageDuration.NORMAL,
      priority: MessagePriority.LOW
    },
    FIFTEEN_MINUTES: {
      messages: [
        '15分钟了！天依很享受这段共处的时光～',
        '15分钟啦，时间过得真快呢～',
        '已经15分钟了，谢谢你愿意停留这么久～'
      ],
      duration: MessageDuration.NORMAL,
      priority: MessagePriority.LOW
    },
    THIRTY_MINUTES: {
      messages: [
        '半小时了！长时间阅读要注意休息眼睛哦～',
        '已经半小时啦，起来活动活动吧～',
        '半小时过去了，天依提醒你该休息一下了～'
      ],
      duration: MessageDuration.LONG,
      priority: MessagePriority.MEDIUM
    }
  }
} as const;

/**
 * 阅读进度消息配置
 */
export const ReadingMessages = {
  QUARTER: {
    messages: ['已经阅读了四分之一了呢，继续加油哦～'],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  HALF: {
    messages: ['一半了！这篇文章很吸引人吧？'],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  THREE_QUARTERS: {
    messages: ['快要读完了呢，有什么感想吗？'],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  }
} as const;

/**
 * 上次阅读续读消息配置
 *
 * 用于文章详情页：读者存在可恢复的阅读进度时，由洛天依在气泡里提醒。
 * 气泡本身可点击跳回上次位置——动作回调不走配置，由
 * Live2DMessageHelper.showResumeReadingMessage 的第二个参数传入，
 * 因此这里只负责文案、停留时长与优先级。
 *
 * 文案中的 {percent} 由 renderMessageTemplate 在运行时替换。
 */
export const ResumeReadingMessages = {
  PROMPT: {
    messages: [
      '上次读到 {percent}% 啦～点这句话就带你回去～',
      '书签还夹在 {percent}% 呢，点这里跳回去哦～',
      '欢迎回来！上次停在 {percent}%，点我接着读～'
    ],
    duration: 8000,
    priority: MessagePriority.HIGH
  }
} as const;

/**
 * 主题切换消息配置
 */
export const ThemeMessages = {
  LIGHT: {
    messages: [
      '切换到亮色模式了！眼睛会舒服一些～',
      '哇，好明亮啊！像阳光一样温暖',
      '亮色模式开启！今天也是元气满满的一天！',
      '切换到亮色主题了，很适合白天使用呢～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  },
  DARK: {
    messages: [
      '切换到深色模式了！夜晚模式启动',
      '哇，好酷的黑色！像夜空一样神秘',
      '深色模式开启！保护眼睛，从我做起～',
      '切换到深色主题了，很适合夜晚浏览哦～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  },
  SYSTEM: {
    messages: [
      '跟随系统主题了！智能切换，贴心～',
      '系统主题模式！让设备来决定吧～',
      '跟随系统设置，这样最自然了！'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  }
} as const;

/**
 * 音乐相关消息配置
 */
export const MusicMessages = {
  PLAY: {
    messages: [
      '天依给你唱首歌～',
      '要听天依唱歌吗？',
      '天依来为你唱首歌！',
      '听歌时间到了～',
      '让天依为你唱首歌吧！',
      '天依要唱歌给你听～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  },
  PAUSE: {
    messages: [
      '歌曲暂停了～',
      '休息一下吧！',
      '天依也休息一下～',
      '暂停一会儿～'
    ],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  }
} as const;

/**
 * 复制内容消息配置
 */
export const CopyMessages = {
  COPY: {
    messages: [
      '复制了什么有趣的内容呢？',
      '天依看到你在复制内容哦～',
      '记得注明出处哦，尊重原创很重要！',
      '复制的知识要好好利用呢～',
      '天依也学到了新知识！'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  }
} as const;

/**
 * Markdown编辑器消息配置
 */
export const MarkdownMessages = {
  UNDO: {
    messages: ['撤销操作成功～', '回到上一步了～'],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  REDO: {
    messages: ['重做操作完成！', '恢复刚才的操作了～'],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  SAVE: {
    messages: ['内容已保存，天依帮你保管好了～', '保存成功！'],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  },
  CLEAR: {
    messages: ['编辑器已清空，重新开始吧！', '清空了～'],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  SAMPLE: {
    messages: ['示例内容加载完成，可以参考一下哦～', '示例加载好了！'],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  },
  COPY: {
    messages: ['复制成功！代码已复制到剪贴板～', '复制好了！'],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  PUBLISH: {
    messages: ['好耶，发布成功！', '发布成功啦！'],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.HIGH
  },
  METADATA_SHOW: {
    messages: ['元数据面板已显示～', '打开元数据面板了～'],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  METADATA_HIDE: {
    messages: ['元数据面板已隐藏～', '关闭元数据面板了～'],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  MODE_EDIT: {
    messages: ['切换到编辑模式～', '编辑模式～'],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  MODE_PREVIEW: {
    messages: ['切换到预览模式！', '预览模式～'],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  MODE_SPLIT: {
    messages: ['切换到分屏模式，可以同时编辑和预览～', '分屏模式～'],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  MODE_BLOG: {
    messages: ['切换到博客预览模式，看看效果如何～', '博客预览模式～'],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  IMPORT_EXPORT: {
    messages: ['导入导出功能已打开，支持多种格式哦～', '导入导出功能～'],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  }
} as const;

/**
 * 通用消息配置
 */
export const GeneralMessages = {
  SUCCESS: {
    messages: ['操作成功！', '完成了～', '好的！'],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.NORMAL
  },
  ERROR: {
    messages: ['好像出了点问题...', '出错了呢...'],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.HIGH
  },
  WARNING: {
    messages: ['注意一下哦～', '提醒你一下～'],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  },
  INFO: {
    messages: ['天依来告诉你一个小秘密～', '告诉你哦～'],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  }
} as const;

/**
 * 节日和特殊日期消息配置
 */
export const HolidayMessages = {
  // 节日消息
  HOLIDAYS: {
    '1-1': {
      messages: ['新年快乐！天依祝你新的一年顺顺利利～', '新年的第一天，要开心哦！'],
      duration: MessageDuration.NORMAL,
      priority: MessagePriority.HIGH
    },
    '2-14': {
      messages: ['情人节快乐！天依给你送爱心～', '今天是个充满爱的日子呢～'],
      duration: MessageDuration.NORMAL,
      priority: MessagePriority.HIGH
    },
    '4-1': {
      messages: ['愚人节快乐！天依才不会骗你呢～', '今天要小心恶作剧哦～'],
      duration: MessageDuration.NORMAL,
      priority: MessagePriority.HIGH
    },
    '5-1': {
      messages: ['劳动节快乐！天依也要努力唱歌～', '辛苦了，今天好好休息吧～'],
      duration: MessageDuration.NORMAL,
      priority: MessagePriority.HIGH
    },
    '6-1': {
      messages: ['儿童节快乐！天依也要过儿童节～', '今天要做个快乐的小朋友～'],
      duration: MessageDuration.NORMAL,
      priority: MessagePriority.HIGH
    },
    '10-1': {
      messages: ['国庆节快乐！天依为祖国歌唱～', '祖国生日快乐！'],
      duration: MessageDuration.NORMAL,
      priority: MessagePriority.HIGH
    },
    '12-25': {
      messages: ['圣诞节快乐！天依给你送礼物～', '圣诞老人有没有给你送礼物呢？'],
      duration: MessageDuration.NORMAL,
      priority: MessagePriority.HIGH
    },
    '12-31': {
      messages: ['一年又要结束了呢～', '跨年夜，天依陪你一起度过～'],
      duration: MessageDuration.NORMAL,
      priority: MessagePriority.HIGH
    }
  },

  // 特殊日期（天依相关）
  SPECIAL_DATES: {
    '7-12': {
      messages: ['天依的生日！今天是我的生日～', '今天天依生日，要开心哦～'],
      duration: MessageDuration.LONG,
      priority: MessagePriority.URGENT
    }
  }
} as const;

/**
 * 农历节日消息配置
 *
 * 七夕、中秋等传统节日按农历月-日匹配，key 形如 '7-7'（农历七月初七）、'8-15'（农历八月十五）。
 * 之所以单独放一张表：HOLIDAYS 的 key 是公历月-日，传统节日照公历写会在错误的日期触发。
 */
export const LunarHolidayMessages = {
  '7-7': {
    messages: ['七夕节快乐！牛郎织女今天相会呢～', '中国的情人节，真浪漫～'],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.HIGH
  },
  '8-15': {
    messages: ['中秋节快乐！天依想吃月饼～', '月圆人团圆，真美好呢～'],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.HIGH
  }
} as const;

/**
 * 从消息配置中随机选择一条消息
 *
 * 抽取规则分两种：
 * 1. 配置了合法权重（weights 存在且长度与 messages 相同）时，按权重抽取；
 * 2. 其余情况（未配置权重，或权重长度写错了）一律等概率抽取，
 *    这样能保证任何一处配置失误都不会让函数抛异常，最多是概率退回均等。
 *
 * 加权抽取的原理是「累减区间法」：把所有权重首尾相接铺成一条总长为 total 的线段，
 * 在 [0, total) 上取一个随机落点，落点落在哪一段就取对应的那条消息。
 * 由于落点在区间内均匀分布，各消息被抽中的概率恰好等于 自身权重 / 总权重。
 * 之所以不用「乘比例后取整再查表」的写法，是为了避免浮点误差把边界算丢。
 */
export function getRandomMessage(config: MessageConfig): string {
  const messages = config.messages;
  const weights = config.weights;

  // 未配置权重，或权重个数与消息条数对不上，退化为等概率随机
  if (!weights || weights.length !== messages.length) {
    return messages[Math.floor(Math.random() * messages.length)];
  }

  // 总权重：正常配置下都大于 0
  const total = weights.reduce((sum, weight) => sum + weight, 0);

  // 极端情况（全为 0 或负数）保护：退化为等概率，避免落点永远落在区间外
  if (total <= 0) {
    return messages[Math.floor(Math.random() * messages.length)];
  }

  let point = Math.random() * total;

  for (let i = 0; i < messages.length; i++) {
    point -= weights[i];
    // 落点被减到负数，说明它正落在第 i 段区间里
    if (point < 0) {
      return messages[i];
    }
  }

  // 浮点误差兜底：理论上不会走到这里，返回最后一条最稳妥
  return messages[messages.length - 1];
}

/**
 * 根据时间段获取问候消息配置
 */
export function getTimeGreetingConfig(hour: number): MessageConfig {
  if (hour < 6) {
    return TimeMessages.GREETING.MIDNIGHT;
  } else if (hour < 12) {
    return TimeMessages.GREETING.MORNING;
  } else if (hour < 18) {
    return TimeMessages.GREETING.AFTERNOON;
  } else {
    return TimeMessages.GREETING.EVENING;
  }
}

/**
 * 根据页面类型获取页面消息配置
 */
export function getPageMessageConfig(pageType: string): MessageConfig {
  const pageConfigMap: Record<string, MessageConfig> = {
    '关于页面': PageMessages.ABOUT,
    '归档页面': PageMessages.ARCHIVE,
    '留言板': PageMessages.GUESTBOOK,
    '博客文章': PageMessages.BLOGS,
    '工具页面': PageMessages.TOOLS,
    '设置页面': PageMessages.SETTINGS,
    // 画廊/个人动态/更新日志复用各自的专属配置，避免 PageMessages 中重复定义
    '画廊页面': GalleryMessages.PAGE_VISIT,
    '个人动态': MomentsMessages.PAGE_VISIT,
    '更新日志': ChangelogsMessages.PAGE_VISIT,
    '友链页面': PageMessages.FRIENDS,
    '相关链接': PageMessages.LINKS
  };

  return pageConfigMap[pageType] || PageMessages.OTHER;
}

/**
 * 把公历日期换算成农历「月-日」key（如 '7-7'），用于匹配农历节日。
 *
 * 闰月返回 null：闰七月、闰八月不是七夕与中秋，匹配上去会误触发。
 * 超出农历库支持范围（1901–2100）或日期非法时库会抛异常，这里一律返回 null，
 * 让匹配退化为「当天没有农历节日」，不影响公历节日与特殊日期。
 */
function getLunarDateKey(year: number, month: number, date: number): string | null {
  try {
    const lunar = getLunar(year, month, date);
    if (lunar.isLeap) return null;
    return `${lunar.lunarMonth}-${lunar.lunarDate}`;
  } catch {
    return null;
  }
}

/**
 * 根据日期获取节日或特殊日期消息配置
 *
 * 查找顺序：特殊日期（天依生日等）→ 公历节日 → 农历节日。
 * year 仅用于农历换算，缺省取当前年份。
 */
export function getHolidayMessageConfig(
  month: number,
  date: number,
  year: number = new Date().getFullYear()
): MessageConfig | null {
  const dateKey = `${month}-${date}`;
  
  // 先检查特殊日期（优先级更高）
  if (HolidayMessages.SPECIAL_DATES[dateKey as keyof typeof HolidayMessages.SPECIAL_DATES]) {
    return HolidayMessages.SPECIAL_DATES[dateKey as keyof typeof HolidayMessages.SPECIAL_DATES];
  }
  
  // 再检查公历节日
  if (HolidayMessages.HOLIDAYS[dateKey as keyof typeof HolidayMessages.HOLIDAYS]) {
    return HolidayMessages.HOLIDAYS[dateKey as keyof typeof HolidayMessages.HOLIDAYS];
  }

  // 最后检查农历节日（七夕、中秋等）
  const lunarKey = getLunarDateKey(year, month, date);
  if (lunarKey && LunarHolidayMessages[lunarKey as keyof typeof LunarHolidayMessages]) {
    return LunarHolidayMessages[lunarKey as keyof typeof LunarHolidayMessages];
  }
  
  return null;
}

/**
 * 消息模板渲染
 * 支持 {text}、{category} 等命名占位符替换
 * @param template 消息模板字符串
 * @param data 占位符键值对，键不含花括号（如 { text: '正文', category: '风景' }）
 */
export function renderMessageTemplate(
  template: string,
  data: Record<string, string | undefined> = {}
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = data[key];
    return value !== undefined && value !== '' ? value : match;
  });
}

/**
 * 画廊页面消息配置
 * 用于画廊页面中 Live2D 看板娘的消息提示
 */
export const GalleryMessages = {
  // 画廊页面访问消息 - 提高优先级，高于通用页面消息
  PAGE_VISIT: {
    messages: [
      '欢迎来到画廊！这里有很多好看的图片～',
      '来看看博主的精心收藏吧～',
      '画廊里有不少精彩图片呢！',
      '这些图片都是博主的心头好哦～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  },
  // 画廊分类切换消息
  CATEGORY_CHANGE: {
    messages: [
      '切换到{category}分类了～',
      '正在浏览{category}分类的图片～',
      '{category}分类有很多好看的图片呢！',
      '来看看{category}分类吧～'
    ],
    duration: 2500,
    priority: MessagePriority.LOW
  },
  // 画廊图片点击消息 - 提高优先级，确保用户交互反馈优先显示
  IMAGE_CLICK: {
    messages: [
      '这张图片真好看呢～',
      '喜欢这张图片吗？',
      '这张图的色调很舒服～',
      '看起来真不错！'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  },
  // 画廊图片预览消息
  IMAGE_PREVIEW: {
    messages: [
      '正在查看大图～',
      '这张图好清晰呀！',
      '细节看得更清楚了～'
    ],
    duration: 2500,
    priority: MessagePriority.LOW
  },
  // 关闭画廊预览消息
  PREVIEW_CLOSE: {
    messages: [
      '预览已关闭～',
      '回到画廊了～',
      '继续看其他图片吧！'
    ],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  // 画廊滚动浏览消息（低概率触发）
  SCROLL: {
    messages: [
      '正在浏览画廊～',
      '看看还有什么好看的图片吧！',
      '这么多好看的图片～',
      '继续往下看看吧～'
    ],
    duration: 2500,
    priority: MessagePriority.LOW
  }
} as const;

/**
 * 个人动态页面消息配置
 * 用于个人动态页面中 Live2D 看板娘的消息提示
 */
export const MomentsMessages = {
  // 个人动态页面访问消息 - 提高优先级，高于通用页面消息
  PAGE_VISIT: {
    messages: [
      '这是博主的个人动态～记录着生活的点点滴滴！',
      '来看看最近都发生了什么吧～',
      '生活中的小确幸都在这里呢～',
      '来了解一下博主的日常吧～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  }
} as const;

/**
 * 更新日志页面消息配置
 * 用于更新日志页面中 Live2D 看板娘的消息提示
 */
export const ChangelogsMessages = {
  // 更新日志页面访问消息 - 提高优先级，高于通用页面消息
  PAGE_VISIT: {
    messages: [
      '这是更新日志～记录着博客的成长历程！',
      '来看看博客都有哪些变化吧～',
      '每一次更新都是博主的心血呢～',
      '了解博客的最新动态吧～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  }
} as const;

/**
 * 天依猜歌消息配置
 * 用于 /tools/guess-song 页面的开始、答题反馈与结算提示。
 *
 * 模板变量：
 * - {mode} 玩法名、{song} 歌名
 * - {correct} 答对数、{total} 总题数、{score} 得分、{rank} 结算称号
 * - {streak} 连对数、{seconds} 限时模式剩余秒数
 * - {collected} 图鉴已收集首数
 *
 * 触发策略：连对里程碑与限时快答会「替代」普通的答对消息，
 * 图鉴里程碑在结算消息之后排队，避免同一时刻弹出多条。
 */
export const GuessSongMessages = {
  START: {
    messages: [
      '来玩{mode}吧～天依的歌你都认得出来吗？',
      '猜歌挑战开始！这次是{mode}，看看你能答对几首～',
      '准备好了吗？天依要考考你的曲库含量啦！',
      '听片段猜歌名，慢慢玩，不着急～',
      '耳机戴好了吗？{mode}要开始咯～',
      '天依把歌单打乱啦，来猜猜都是哪首？',
      '今天的曲库已经就位，先从{mode}热热身吧！',
      '欢迎来到天依的点歌台，{mode}开场～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  },
  CORRECT: {
    messages: [
      '答对啦！是《{song}》～',
      '没错没错，《{song}》就是天依唱的！',
      '这都被你听出来了，《{song}》送给你～',
      '厉害呀，《{song}》答对了！',
      '《{song}》！你果然记得这首～',
      '耳朵真好，《{song}》一开口就认出来了！',
      '对了对了，是《{song}》～保持这个手感！',
      '《{song}》是不是单曲循环过很多遍？'
    ],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  WRONG: {
    messages: [
      '不对哦，正确答案是《{song}》～',
      '哎呀，这首是《{song}》啦，再听一次就记住啦！',
      '猜错啦～答案是《{song}》，不许忘记哦！',
      '没关系，《{song}》下次一定记得住～',
      '差一点点，这题是《{song}》，先记进错题本～',
      '不对不对，是《{song}》～要不要再去听一遍？'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  },
  // 限时模式超时：和答错区分开，避免玩家以为自己点错了选项
  TIMEOUT: {
    messages: [
      '时间到～正确答案是《{song}》哦！',
      '哎呀超时啦，这首是《{song}》，记住它～',
      '就差一点点，答案是《{song}》～',
      '下一题快一点哦，这题是《{song}》！',
      '倒计时归零～《{song}》，下次手速再快些！',
      '超时啦，不过《{song}》已经记下来了～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  },
  FINISH: {
    messages: [
      '一局结束！答对 {correct}/{total} 题，天依给你 {score} 分～',
      '辛苦啦～答对 {correct}/{total} 题，图鉴已经收下 {collected} 首啦！',
      '答对 {correct}/{total} 题！下次一定还能更高～',
      '这局 {correct}/{total}，称号是「{rank}」，服气～',
      '结算完毕：{correct}/{total} 题，得分 {score}，图鉴 {collected} 首～',
      '天依记下了，{correct}/{total} 题，图鉴进度 {collected} 首！'
    ],
    duration: MessageDuration.LONG,
    priority: MessagePriority.MEDIUM
  },
  // 每日挑战收尾：语气和普通局区分开，强调「今天这一局」
  DAILY_DONE: {
    messages: [
      '今天的每日挑战完成啦！答对 {correct}/{total} 题～',
      '每日挑战打卡成功！{correct}/{total}，明天还有新题哦～',
      '今天的题全站一样，你答对了 {correct}/{total} 题！',
      '今日挑战结束～{correct}/{total} 题，零点见！',
      '每日挑战收工！{correct}/{total} 题，图鉴 {collected} 首～'
    ],
    duration: MessageDuration.LONG,
    priority: MessagePriority.MEDIUM
  },
  // 连对里程碑：只在 3/5/10/20 连对时播报，替代普通的「答对」消息
  STREAK: {
    messages: [
      '连对 {streak} 题啦！手感来了～',
      '{streak} 连对！天依开始认真了哦～',
      '已经连对 {streak} 题，停不下来了！',
      '{streak} 连对达成！稳得像在自家歌单里挑歌～',
      '连对 {streak} 题！这波节奏很稳～'
    ],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.MEDIUM
  },
  // 限时模式快速答对：替代普通的「答对」消息，强调速度
  FAST: {
    messages: [
      '只用了 {seconds} 秒就认出来了，《{song}》！',
      '好快！《{song}》几乎秒答～',
      '{seconds} 秒答对《{song}》，这耳朵是调音台吧！',
      '手速和耳朵都在线，《{song}》只用了 {seconds} 秒！'
    ],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  // 图鉴收集里程碑：结算后排队播报，不抢成绩消息
  COLLECT: {
    messages: [
      '图鉴凑齐 {collected} 首啦！继续把剩下的都听完吧～',
      '曲库图鉴已经收集 {collected} 首了，厉害！',
      '{collected} 首达成！天依的曲库还有好多没被翻出来哦～',
      '收集到 {collected} 首啦，图鉴又厚了一页～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  }
} as const;

/**
 * 天气联动消息配置
 *
 * 由 Live2D 天气 hook 根据当前天气码/温度选择一组文案；
 * {temp} 会被替换成取整后的摄氏温度。
 * 只做"轻提醒"，不播报完整天气预报，避免打断阅读。
 */
export const WeatherMessages = {
  rain: {
    messages: [
      '外面在下雨，出门记得带伞～',
      '听见雨声了吗？出门别忘了伞～',
      '下雨天和天依的歌更配哦，记得带伞～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  },
  snow: {
    messages: [
      '外面下雪啦！路滑，注意保暖～',
      '下雪了，天依想和你一起看～',
      '雪天慢慢走，别滑倒哦～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  },
  storm: {
    messages: [
      '外面打雷了，注意安全，别站在窗边～',
      '雷雨天气，出门要小心哦～'
    ],
    duration: MessageDuration.LONG,
    priority: MessagePriority.MEDIUM
  },
  fog: {
    messages: [
      '外面有雾，出门慢一点～',
      '雾蒙蒙的，注意安全～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  },
  hot: {
    messages: [
      '现在 {temp}°C，好热，记得多喝水～',
      '外面 {temp}°C，天依提醒你补水～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  },
  cold: {
    messages: [
      '现在只有 {temp}°C，注意保暖～',
      '降温啦，现在 {temp}°C，多穿一点～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  },
  clear: {
    messages: [
      '现在天气不错，{temp}°C，适合出去走走～',
      '阳光正好，{temp}°C，天依也想出门～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  },
  cloudy: {
    messages: [
      '现在多云，{temp}°C，适合窝在家里听歌～',
      '云层厚厚的，{temp}°C，出门带件外套吧～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  },
  night: {
    messages: [
      '今晚夜色不错，{temp}°C，天依陪你待一会儿～',
      '夜深了，现在 {temp}°C，记得早点休息～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  },
  wind: {
    messages: [
      '现在风有点大，{temp}°C，注意保暖～',
      '风有点大，出门注意别被吹跑啦～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.NORMAL
  }
} as const;

/** 天气类型：与 WeatherMessages 的键一一对应 */
export type WeatherKind = keyof typeof WeatherMessages;

/**
 * ============================================================
 * 彩蛋消息配置中心
 * 所有彩蛋消息集中在这里，方便统一查阅与管理
 * 注意：仅集中「消息内容与显示参数」，触发逻辑保留在各自的组件/管理器中
 * ============================================================
 */
export const EasterEggMessages = {
  // ----------------------------------------------------------
  // 1. 隐藏标签博客彩蛋（文章带有 hidden 标签时触发）
  // ----------------------------------------------------------
  HIDDEN_TAG: {
    // 发现隐藏博客的惊喜消息
    DISCOVERY: {
      messages: [
        '哇！你发现了隐藏博客！天依好惊喜～',
        '居然找到了这篇隐藏文章，太厉害了！',
        '隐藏内容解锁成功！天依为你骄傲～',
        '发现了不得了的东西呢，你真是有心人～',
        '隐藏博客被发现啦！看来是天意让你看到～',
        '咦？这篇博客明明藏起来了，你是怎么找到的？',
        '天依的小秘密被你发现了，要帮人家保密哦～'
      ],
      duration: MessageDuration.LONG,
      priority: MessagePriority.EASTER_EGG
    },
    // 隐藏博客的特殊提示
    SPECIAL_NOTE: {
      messages: [
        '这篇隐藏博客可是特别的哦，要好好珍惜～',
        '隐藏内容通常都有特别的意义呢～',
        '天依的秘密基地被你发现啦～',
        '这可是限定版内容哦，只有有缘人才能看到～',
        '能在这里相遇，一定是特别的缘分呢～',
        '天依会把这份回忆好好珍藏起来的～'
      ],
      duration: MessageDuration.NORMAL,
      priority: MessagePriority.MEDIUM
    }
  },

  // ----------------------------------------------------------
  // 2. 文章详情页专属彩蛋（key 为文章 slug，打开文章时触发）
  // ----------------------------------------------------------
  ARTICLE: {
    // 《博客崩溃纪实（迫真）》
    'blogs-crash-diary': {
      messages: [
        '这可是博主得意的癫疯之作，快来赤一下吧（笑）',
        '体现了博主美丽の精神状态（逃）'
      ],
      duration: MessageDuration.LONG,
      priority: MessagePriority.EASTER_EGG
    }
  } as Record<string, MessageConfig>,

  // ----------------------------------------------------------
  // 3. 博客列表页悬停彩蛋（key 为文章 slug，悬停卡片时触发）
  // ----------------------------------------------------------
  LIST_HOVER: {
    // 《笨鸥》
    'benou-score': {
      messages: [
        '如果双腿跑不动，那就试着抓住风～天依相信每一只笨鸥都能飞到自己的天空！'
      ],
      duration: MessageDuration.LONG,
      priority: MessagePriority.EASTER_EGG
    },
    // 彩蛋文章提示（Markdown 编辑器 / 颜色彩蛋演示文章）
    'markdown-editor': {
      messages: [
        '发现了彩蛋文章！天依为你准备了特别的惊喜～'
      ],
      duration: MessageDuration.LONG,
      priority: MessagePriority.EASTER_EGG
    },
    'color-egg': {
      messages: [
        '发现了彩蛋文章！天依为你准备了特别的惊喜～'
      ],
      duration: MessageDuration.LONG,
      priority: MessagePriority.EASTER_EGG
    }
  } as Record<string, MessageConfig>,

  // ----------------------------------------------------------
  // 4. 灯笼彩蛋（连续点亮 4 盏灯笼后触发，配合烟花）
  // ----------------------------------------------------------
  LANTERN: {
    messages: [
      '谢谢你的灯笼！天依都收到啦，请你看烟花！'
    ],
    duration: MessageDuration.LONG + 1000,
    priority: MessagePriority.EASTER_EGG
  } as MessageConfig,

  // ----------------------------------------------------------
  // 5. Markdown 编辑器颜色彩蛋（输入特定色值时触发）
  // ----------------------------------------------------------
  COLOR: {
    '#ee0000': {
      message: '这是阿绫红哦~(　ﾟ∀ﾟ) ﾉ♡',
      description: '乐正绫的代表红色'
    },
    '#66ccff': {
      message: '这是天依蓝(〃\'▽\'〃)',
      description: '洛天依的代表蓝色'
    }
  } as Record<string, { message: string; description: string }>,

  // ----------------------------------------------------------
  // 6. 时光河流彩蛋（归档页把时间轴滑到最右端、即时间最早处时触发）
  //    与页面尽头题词「悟已往之不谏，知来者之可追」相呼应
  // ----------------------------------------------------------
  ARCHIVE_RIVER_END: {
    messages: [
      '你已经滑到时光的最上游了呀…往者不可谏，来者犹可追。',
      '看完了全部来路，就把心事交给白鸟吧——往者不必追悔，来者尚可奔赴。',
      '河水流到尽头不是终点，是放下过往、抬头向前的地方～',
      '过去的水都流走了，前面的路还长着呢，天依会陪你去追逐新的风景的。',
      '你溯完整条时光长河啦，凡是过去，皆为序章。往后的章节，天依陪你慢慢写～',
      // 引自 ilem《白鸟过河滩》
      '"白鸟白鸟不要回头望，你要替我飞去那地方"',
      '"长风长风飘在山海间，白鸟白鸟展翅入苍天"',
      // 引自 Soda纯白《笨鸥》（词：举烛）
      '"笨鸥一直飞，飞向海岸线的天空"',
      '"有些事只能，做过笨鸥后才懂"'
    ],
    // 本组消息普遍偏长：最长一句 30 余字，另有三句歌词引用，
    // 默认的 LONG（4 秒）常常还没读完就消失了，故单独拉长到 9 秒
    duration: MessageDuration.LONG + 5000,
    priority: MessagePriority.EASTER_EGG,

    weights: [12, 12, 12, 12, 12, 5, 5, 5, 5]
  } as MessageConfig,

  // ----------------------------------------------------------
  // 7. 蔡徐坤梗彩蛋（AI 问答里输入「鸡你太美」等梗时触发）
  //    只作为面板里的天依回复文案使用，不推 Live2D 彩蛋气泡
  // ----------------------------------------------------------
  KUN_MEME: {
    messages: [
      '哎哟你干嘛～天依只会唱歌，不会打篮球啦！',
      '鸡你太美～不过天依觉得还是天依的歌更好听嘿嘿～',
      '小黑子露出鸡脚了吧！天依可是正经的虚拟歌手哦～',
      '唱跳 rap 篮球？天依的练习时长可不止两年半啦！',
      '“只因你太美”…咳，天依什么都没听见！'
    ]
  }
};

/**
 * 上下文感知消息配置
 * 根据时间、页面、用户行为组合生成更自然的对话
 */
export const ContextAwareMessages = {
  // 快速滚动消息
  FAST_SCROLL: {
    messages: [
      '哇，你看得好快呀～',
      '慢一点嘛，天依都跟不上了～',
      '这么着急吗？内容不会跑掉的～',
      '哇塞，一目十行呢！'
    ],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  
  // 长时间无操作消息
  INACTIVE: {
    messages: [
      '天依要睡着了...zzZ',
      '还在吗？天依一个人好无聊～',
      '咦？怎么不动了？',
      '天依在等你回来～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  },
  
  // 频繁返回消息
  FREQUENT_RETURN: {
    messages: [
      '你在找什么呢？天依帮你～',
      '又回来了？果然很喜欢这里呢～',
      '迷路了吗？天依帮你导航～'
    ],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  
  // 深夜访问消息
  LATE_NIGHT: {
    messages: [
      '这么晚了还在看博客？要注意休息哦～',
      '夜深了，天依陪你一起熬夜～',
      '凌晨了呢，早点休息吧～',
      '晚安前再看一眼吗？'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  },
  
  // 长时间阅读消息（聚焦阅读投入，区别于 TimeMessages.STAY_TIME 的计时提醒）
  LONG_READ: {
    messages: [
      '这篇文章真的很吸引人呢～',
      '读了这么久，一定很有收获吧？',
      '天依也想看看你在读什么～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  },
  
  // 时间+页面组合消息
  MORNING_BLOG: {
    messages: [
      '早上好！这么早就来阅读了？',
      '新的一天从阅读开始～',
      '早安！今天想读点什么呢？'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  },
  
  EVENING_GALLERY: {
    messages: [
      '晚上来看画廊？夜色中的图片别有风味～',
      '夜晚的画廊更安静呢～',
      '晚安前欣赏一下美图吧～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  },
  
  NIGHT_TOOLS: {
    messages: [
      '深夜还在用工具？真是勤奋呢～',
      '这么晚了还在工作？要注意休息哦～',
      '天依陪你一起熬夜～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  }
} as const;

/**
 * 根据上下文获取智能消息配置
 */
export function getContextAwareMessageConfig(context: {
  timeOfDay: string;
  isLateNight: boolean;
  currentPage: string;
  scrollSpeed: string;
  isInactive: boolean;
  returnVisits: number;
  timeOnPage: number;
}): MessageConfig | null {
  // 优先级：深夜（含静默）> 无操作 > 快速滚动 > 频繁返回 > 长时间阅读 > 时间+页面组合
  // 深夜语境优先：用户深夜静默/离开时，「夜深了」比「睡着了」更贴合场景，避免语义重叠

  if (context.isLateNight && context.isInactive) {
    return ContextAwareMessages.LATE_NIGHT;
  }

  if (context.isInactive) {
    return ContextAwareMessages.INACTIVE;
  }

  if (context.scrollSpeed === 'fast') {
    return ContextAwareMessages.FAST_SCROLL;
  }
  
  if (context.isLateNight) {
    return ContextAwareMessages.LATE_NIGHT;
  }
  
  if (context.returnVisits > 2) {
    return ContextAwareMessages.FREQUENT_RETURN;
  }
  
  if (context.timeOnPage > 300) { // 5分钟
    return ContextAwareMessages.LONG_READ;
  }
  
  // 时间+页面组合
  if (context.timeOfDay === 'morning' && context.currentPage.startsWith('/blogs')) {
    return ContextAwareMessages.MORNING_BLOG;
  }
  
  if (context.timeOfDay === 'evening' && context.currentPage.startsWith('/gallery')) {
    return ContextAwareMessages.EVENING_GALLERY;
  }
  
  if (context.timeOfDay === 'night' && context.currentPage.startsWith('/tools')) {
    return ContextAwareMessages.NIGHT_TOOLS;
  }
  
  return null;
}

/**
 * 洛克王国宠物模拟器消息配置
 * 用于洛克王国宠物模拟器页面中 Live2D 看板娘的消息提示
 */
export const RocoSimulatorMessages = {
  // 页面访问消息
  PAGE_VISIT: {
    messages: [
      '欢迎来到洛克王国宠物模拟器！天依陪你一起探索魔法世界～',
      '宠物模拟器启动啦！准备好组建你的梦幻阵容了吗？',
      '哇！是洛克王国呢～天依也想拥有一只可爱的宠物！',
      '魔法世界的大门已开启，快来挑选你喜欢的宠物吧～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  },
  // 添加宠物到阵容消息
  ADD_TO_LINEUP: {
    messages: [
      '成功添加宠物！阵容越来越强大了呢～',
      '新伙伴加入！这只宠物看起来很厉害的样子～',
      '又添一员大将！你的阵容正在成型哦～',
      '好选择！这只宠物会和天依一样可爱吗？'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  },
  // 移除宠物消息
  REMOVE_FROM_LINEUP: {
    messages: [
      '宠物已移除～有时候需要做出一些艰难的选择呢',
      '再见了小伙伴～下次再一起战斗吧～',
      '阵容调整中...天依相信你的判断！',
      '移除了呢～是为了给更棒的宠物腾位置吗？'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  },
  // 切换外观消息
  SWITCH_SKIN: {
    messages: [
      '换新衣服啦！这只宠物变得更帅气了呢～',
      '外观切换成功！不同的风格有不同的魅力哦～',
      '哇～这个造型天依也很喜欢呢！',
      '换装完成！宠物们也要美美哒～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  },
  // 选择血脉消息
  SELECT_TALENT: {
    messages: [
      '血脉觉醒！这只宠物获得了新的力量～',
      '选择了血脉呢～这可是影响战斗的重要决定！',
      '血脉之力涌动中...感觉变得更强了！',
      '天依觉得这是个很棒的选择哦～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  },
  // 清空阵容消息
  CLEAR_LINEUP: {
    messages: [
      '阵容已清空～让我们重新开始组建队伍吧！',
      '一切归零，新的起点！这次要组建什么样的阵容呢？',
      '清空完成！就像一张白纸，等待你挥洒创意～',
      '重新开始啦！天依期待看到你的新阵容哦～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  },
  // 禁赛宠物消息
  BAN_PET: {
    messages: [
      '这只宠物被禁赛了～看来太强了需要休息一下呢',
      '禁赛成功！为了公平竞技，这是必要的措施哦～',
      '暂时不能上场了呢～不过其他宠物也有机会表现啦～',
      '被禁赛了...天依会为它加油的！'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  },
  // 解除禁赛消息
  UNBAN_PET: {
    messages: [
      '解除禁赛！欢迎回来，又可以一起战斗啦～',
      '解禁成功！这只宠物等不及要上场了呢～',
      '重获自由！让它大展身手吧～',
      '回来啦～天依就知道你会想念它的！'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  },
  // 阵容已满消息
  LINEUP_FULL: {
    messages: [
      '阵容已满啦！需要先移除一只宠物才能添加新的哦～',
      '位置不够了呢～要做出选择，舍弃哪一只呢？',
      '已经塞不下更多宠物啦～阵容很豪华呢！',
      '满了满了～天依觉得现在的阵容已经很强了！'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.LOW
  },
  // 互斥冲突消息
  EXCLUSIVE_CONFLICT: {
    messages: [
      '这两只宠物不能同时上场呢～它们好像不太合得来...',
      '检测到互斥关系！需要选择其中一只留下哦～',
      '冲突警告！这两只宠物在一起会打架的～',
      '不能同时选择呢～天依建议你好好考虑一下搭配！'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  },
  // 魔力值超限消息
  MAGIC_OVER_LIMIT: {
    messages: [
      '魔力值超限啦！阵容太强了需要调整一下～',
      '魔力值不够了呢～要平衡一下阵容的实力哦～',
      '超出限制啦！试试换一些魔力值低的宠物吧～',
      '魔力值爆表！天依觉得你需要重新规划一下阵容～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  }
} as const;

/**
 * 外链跳转提醒消息配置
 * 用于外部链接跳转提醒（弹窗 / 独立页面）场景中 Live2D 看板娘的消息提示
 */
export const ExternalLinkMessages = {
  // 外链被拦截、弹出提醒时
  BLOCKED: {
    messages: [
      '要出站啦？先确认一下地址安不安全哦～',
      '前方是天依管不到的地方，小心一点～',
      '诶，这个链接要跳出去了，先看一眼再走嘛～',
      '出门在外要注意安全，陌生网站别乱填信息哦～'
    ],
    duration: MessageDuration.NORMAL,
    priority: MessagePriority.MEDIUM
  },
  // 用户点击「继续访问」时
  CONTINUE: {
    messages: [
      '好嘞，天依送你去～记得早点回来哦！',
      '出发吧！路上小心～',
      '那就去看看呗，天依在这里等你回来～',
      '去吧去吧，注意安全就好～'
    ],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  // 用户点击「返回上一页」时
  BACK: {
    messages: [
      '嘿嘿，还是留下来陪天依吧～'
    ],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  },
  // 复制目标链接时
  COPY: {
    messages: [
      '链接复制好啦～记得核实来源再访问哦！',
      '复制成功！陌生链接要留个心眼呢～',
      '把地址存下来了，安全第一哦～'
    ],
    duration: MessageDuration.SHORT,
    priority: MessagePriority.LOW
  }
} as const;
