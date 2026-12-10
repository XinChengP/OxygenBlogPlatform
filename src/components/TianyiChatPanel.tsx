'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { FileText, House, Loader2, Music2, Send, StickyNote, Wrench, X, type LucideIcon } from 'lucide-react';

import live2dMessageManager from '@/utils/live2dMessageManager';
import { getAssetPath } from '@/utils/assetUtils';
import { EasterEggMessages } from '@/setting/live2dMessages';

interface ChatSource {
  title: string;
  /** 站内路径（/blogs/slug/、/moments/、/tools/ 等） */
  url: string;
  /** 来源类型：blog | moment | changelog | site */
  type?: string;
}

interface ChatMessage {
  /** 自增稳定 id：列表渲染 key（项目规范禁止用 index 作 key） */
  id: number;
  role: 'user' | 'tianyi';
  text: string;
  sources?: ChatSource[];
}

/** 预设问题 chips：面板还没提问时展示，点一下直接发送（降低「不知道问什么」的门槛） */
const PRESET_QUESTIONS = ['有哪些洛天依相关的文章？', '博客有哪些小工具？', '最近更新了什么？'];

/**
 * 蔡徐坤梗彩蛋
 *
 * 关键词都按「去空白 + 去标点/符号 + 小写」后的形式书写，
 * 这样「鸡 你 太 美」「你干嘛～哎哟」「只因你太美」等写法都能命中。
 */
const KUN_MEME_KEYWORDS = [
  '鸡你太美',
  '雞你太美',
  '只因你太美',
  '厉不厉害你鸡哥',
  '你鸡哥',
  '鸡哥',
  '你干嘛哎哟',
  '哎哟你干嘛',
  '小黑子',
  '露出鸡脚',
  '唱跳rap篮球',
  '练习时长两年半',
  '中分头背带裤',
  '蔡徐坤',
  '坤坤',
  'ikun',
  'i坤',
];

/** 彩蛋音效（public/Soundeffects/Jinitaimei.wav） */
const KUN_MEME_SOUND = '/Soundeffects/Jinitaimei.wav';

/** 去除空白、标点与符号，统一大小写后再做关键词匹配 */
function normalizeForMemeMatch(text: string): string {
  return text.toLowerCase().replace(/[\s\p{P}\p{S}\u200b-\u200f\ufeff]/gu, '');
}

/** 判断输入是否包含蔡徐坤梗 */
function isKunMeme(text: string): boolean {
  const normalized = normalizeForMemeMatch(text);
  return KUN_MEME_KEYWORDS.some((keyword) => normalized.includes(keyword));
}

/** 来源类型的图标与标签 */
const SOURCE_TYPE_META: Record<string, { icon: LucideIcon; label: string }> = {
  blog: { icon: FileText, label: '文章' },
  moment: { icon: StickyNote, label: '动态' },
  changelog: { icon: Wrench, label: '更新日志' },
  site: { icon: House, label: '站点' },
};

interface TianyiChatPanelProps {
  onClose: () => void;
}

/**
 * 判断一条来源是否渲染成跳转链接。
 *
 * 站点说明（type=site）不渲染：这类资料是页面与功能的文字描述，链接指向的只是泛页面
 * （/、/archive/、/tools/xxx/），跳过去看不到对应内容；条目标题直接当链接文字还很生硬，
 * 彩蛋类条目的标题更会直接剧透彩蛋名字。文章/动态/更新日志仍照常给链接。
 */
function isLinkableSource(source: ChatSource | undefined): source is ChatSource {
  return !!source && source.type !== 'site';
}

/**
 * 回答里是否存在会真正渲染成链接的内联编号。
 *
 * 站点说明的【编号】会被吞掉，只有文章/动态/日志的编号才渲染成链接；
 * 来源卡只在没有任何可渲染的内联链接时才出现，避免同一来源出现两遍。
 */
function hasRenderableCitation(text: string, sources: ChatSource[] | undefined): boolean {
  if (!sources || sources.length === 0) return false;
  const marks = text.match(/【\d+】/g);
  if (!marks) return false;
  return marks.some((mark) => isLinkableSource(sources[Number(mark.slice(1, -1)) - 1]));
}

/**
 * 把天依回答里的【编号】引用渲染成可点击的内联文章链接。
 *
 * 服务端提示词强制模型只能用【编号】引用文章（编号之外的标题一律视为幻觉），
 * 编号 → 来源的映射由返回的 sources 决定，前端不信任回答文本里的任何标题。
 */
function renderAnswerWithSources(
  text: string,
  sources: ChatSource[] | undefined,
  onSourceClick: () => void
) {
  if (!sources || sources.length === 0) return text;

  const parts = text.split(/(【\d+】)/g);
  return parts.map((part, index) => {
    const match = /^【(\d+)】$/.exec(part);
    if (match) {
      const source = sources[Number(match[1]) - 1];
      if (isLinkableSource(source)) {
        return (
          <Link
            key={index}
            href={source.url}
            onClick={onSourceClick}
            className="text-primary hover:underline mx-0.5"
            title={source.title}
          >
            {source.title}
          </Link>
        );
      }
      // 站点说明的编号直接吞掉：既不留生硬的【1】，也不渲染链接
      if (source) return null;
      // 渲染防御：编号超出 sources 范围（模型偶发写错序号）时输出纯文本，不渲染链接
    }
    return <React.Fragment key={index}>{part}</React.Fragment>;
  });
}

/**
 * 天依 AI 导览面板（挂在 Live2D 看板娘上方）
 *
 * 数据来源：同源 /api/interactions/chat（Workers AI + Vectorize RAG）。
 * 回答同时在 Live2D 气泡里推送前 60 字，完整内容与文章卡在面板内展示。
 * 限流（单人 8 问/小时、全站 200 问/天）由服务端控制，这里只做友好文案。
 */
export default function TianyiChatPanel({ onClose }: TianyiChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 0,
      role: 'tianyi',
      text: '你好呀awa，我是天依！博客里写了什么、文章在哪，直接问我就好～',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  // 消息自增 id 发号器（ref 不触发重渲染）
  const nextId = useRef(1);
  // 彩蛋音效元素：懒创建，重复触发时从头播放
  const kunAudioRef = useRef<HTMLAudioElement | null>(null);

  /** 播放蔡徐坤梗彩蛋音效（不影响 AI 请求链路） */
  const playKunMemeSound = useCallback(() => {
    try {
      let audio = kunAudioRef.current;
      if (!audio) {
        audio = new Audio(getAssetPath(KUN_MEME_SOUND));
        audio.preload = 'auto';
        audio.volume = 0.9;
        kunAudioRef.current = audio;
      }
      // 连续触发时从头播放，而不是排队等待上一次播完
      audio.currentTime = 0;
      void audio.play().catch(() => {
        // 浏览器拦截或解码失败时静默处理，不影响聊天
      });
    } catch {
      // 创建 Audio 失败时忽略
    }
  }, []);

  // 卸载时释放彩蛋音效
  useEffect(() => {
    return () => {
      const audio = kunAudioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        kunAudioRef.current = null;
      }
    };
  }, []);

  // 新消息自动滚到底部
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  /** 发送指定问题（输入框与预设问题 chips 共用同一条链路） */
  const ask = useCallback(async (question: string) => {
    if (!question) return;

    // 蔡徐坤梗彩蛋：本地播放音效并直接用彩蛋文案回复，不调用 AI、不消耗额度
    // （放在 loading / 去重判断之前，AI 正在思考时也能触发）
    if (isKunMeme(question)) {
      playKunMemeSound();

      // 只把彩蛋文案作为面板里的天依回复，不再额外推 Live2D 彩蛋气泡
      const { messages: memeReplies } = EasterEggMessages.KUN_MEME;
      const reply = memeReplies[Math.floor(Math.random() * memeReplies.length)];

      setInput('');
      setMessages((prev) => [
        ...prev,
        { id: nextId.current++, role: 'user', text: question },
        { id: nextId.current++, role: 'tianyi', text: reply, sources: [] },
      ]);
      return;
    }

    if (loading) return;
    // 重复提问去重：同一条问题在当前会话里已问过时不再发请求，
    // 天依提示一句即可（避免重复占位与重复计费）
    const asked = messages.some((m) => m.role === 'user' && m.text === question);
    if (asked) {
      setMessages((prev) => [
        ...prev,
        {
          id: nextId.current++,
          role: 'tianyi',
          text: '这个问题刚刚问过啦～往上翻翻看回答 owo',
          sources: [],
        },
      ]);
      return;
    }
    setInput('');
    setMessages((prev) => [...prev, { id: nextId.current++, role: 'user', text: question }]);
    setLoading(true);

    try {
      const response = await fetch('/api/interactions/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
        // 关闭思考模式后生成明显变快，20 秒足够；异常时也能更快给读者反馈
        signal: AbortSignal.timeout(20_000),
      });
      const data = (await response.json().catch(() => ({}))) as {
        answer?: string;
        sources?: ChatSource[];
        /** 服务端错误码：rate_limited=个人问太快 / daily_limit_reached=全站今日额度用完 */
        error?: string;
        /** 服务端错误文案（400 等场景直接展示给读者） */
        message?: string;
      };

      let answer: string;
      let success = false;
      if (response.ok) {
        answer = data.answer || '天依走神了，再问一次好不好？';
        success = true;
      } else if (response.status === 400) {
        // 参数类错误（问题太短、请求体异常）：服务端 message 是给读者看的友好文案
        answer = data.message || '这个问题天依没听懂，换个说法再试试？';
      } else if (response.status === 429) {
        // 区分两类限流：全站今日额度耗尽（不是读者的错）与个人问得太快
        answer = data.error === 'daily_limit_reached'
          ? '今天大家问得太热情啦，问答额度用完咯，明天再来找我了～'
          : '问得有点太快啦，休息一下再问我 qwq';
      } else if (response.status === 503) {
        answer = '天依的大脑还没配置好，等歆橙修一修～';
      } else {
        answer = '网络好像不太顺畅，稍后再试试？';
      }

      // 失败时把问题回填到输入框（仅当用户没输入新内容），方便直接重试
      if (!success) setInput((cur) => cur || question);
      setMessages((prev) => [
        ...prev,
        { id: nextId.current++, role: 'tianyi', text: answer, sources: data.sources },
      ]);
      // 成功的回答同步推进 Live2D 气泡：气泡只显示前 60 字，完整内容看面板；
      // 错误提示只在面板内展示，不推气泡（避免同一句话出现两遍）
      if (success) {
        // 气泡只显示前 60 字，完整内容看面板。
        // 站点说明的【编号】在面板里不渲染链接，气泡里同样去掉，避免留下孤零零的【1】；
        // 截断可能把【N】切成残缺形态（如「【1」），与后端一致先剥掉尾部残缺引用再补省略号
        const bubbleText = answer.replace(/【(\d+)】/g, (mark, digits) =>
          isLinkableSource(data.sources?.[Number(digits) - 1]) ? mark : ''
        );
        const bubble = bubbleText.slice(0, 60).replace(/【\d*$/, '');
        live2dMessageManager.showMessage(
          `${bubble}${bubbleText.length > 60 ? '…' : ''}`,
          6000,
          4
        );
      }
    } catch {
      // 网络异常同样回填问题，让读者能直接重试
      setInput((cur) => cur || question);
      setMessages((prev) => [
        ...prev,
        { id: nextId.current++, role: 'tianyi', text: '网络好像断断了，稍后再问我一次？' },
      ]);
    } finally {
      setLoading(false);
    }
  }, [loading, messages, playKunMemeSound]);

  /** 输入框发送：取当前输入内容交给 ask */
  const send = useCallback(() => {
    void ask(input.trim());
  }, [ask, input]);

  const handleKeyDown = (event: React.KeyboardEvent) => {
    // 中文输入法组合中的回车不发送
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  };

  return (
    <div
      className="absolute bottom-[calc(100%+12px)] right-0 w-[320px] max-w-[86vw] z-[10003]
                 flex flex-col rounded-2xl border border-border/50 bg-card/95 backdrop-blur-md shadow-2xl"
      style={{ maxHeight: 'min(480px, 70vh)' }}
      role="dialog"
      aria-label="问天依"
    >
      {/* 头部 */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-border/40">
        <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
          <Music2 className="h-3.5 w-3.5 text-primary" strokeWidth={1.8} aria-hidden="true" />
          问天依
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭问答面板"
          className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 消息列表 */}
      <div ref={listRef} className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2.5 text-xs leading-relaxed">
        {messages.map((message) => (
          <div
            key={message.id}
            className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-xl px-2.5 py-1.5 whitespace-pre-wrap break-words ${
                message.role === 'user'
                  ? 'bg-primary/15 text-foreground rounded-br-sm'
                  : 'bg-muted/70 text-foreground rounded-bl-sm'
              }`}
            >
              {message.role === 'tianyi'
                ? renderAnswerWithSources(message.text, message.sources, onClose)
                : message.text}
              {/*
                来源卡：仅在回答没有可渲染的【编号】内联链接时出现，避免同一来源出现两遍。
                站点说明（type=site）不参与：它们指向泛页面，条目标题当链接文字既生硬又会剧透彩蛋。
                类型图标区分文章/动态/日志；按 url 去重防重复。
              */}
              {message.role === 'tianyi' &&
                message.sources &&
                message.sources.length > 0 &&
                !hasRenderableCitation(message.text, message.sources) &&
                (() => {
                  const seen = new Set<string>();
                  const uniqueSources = message.sources.filter((source) => {
                    if (!isLinkableSource(source) || seen.has(source.url)) return false;
                    seen.add(source.url);
                    return true;
                  });
                  if (uniqueSources.length === 0) return null;
                  return (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {uniqueSources.map((source) => {
                        const typeMeta = SOURCE_TYPE_META[source.type ?? 'blog'] ?? SOURCE_TYPE_META.blog;
                        const TypeIcon = typeMeta.icon;
                        return (
                          <Link
                            key={source.url}
                            href={source.url}
                            onClick={onClose}
                            className="inline-flex items-center gap-0.5 rounded-full border border-primary/30 bg-primary/10
                                       px-2 py-0.5 text-[10px] text-primary hover:bg-primary/20 transition-colors"
                          >
                            <TypeIcon className="h-3 w-3 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                            {source.title}
                          </Link>
                        );
                      })}
                    </div>
                  );
                })()}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="rounded-xl bg-muted/70 px-2.5 py-1.5 text-muted-foreground flex items-center gap-1.5">
              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
              天依思考中…
            </div>
          </div>
        )}
      </div>

      {/* 预设问题：仅在还没提过问时展示，提问后自动收起 */}
      {messages.length === 1 && (
        <div className="flex flex-wrap gap-1 px-2.5 pb-1.5">
          {PRESET_QUESTIONS.map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={loading}
              onClick={() => void ask(preset)}
              className="rounded-full border border-primary/30 bg-primary/5 px-2 py-0.5 text-[10px]
                         text-primary hover:bg-primary/15 transition-colors disabled:opacity-40"
            >
              {preset}
            </button>
          ))}
        </div>
      )}

      {/* 输入行 */}
      <div className="flex items-center gap-1.5 px-2.5 py-2 border-t border-border/40">
        <input
          type="text"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="问问天依：有没有讲 XX 的文章？"
          maxLength={200}
          className="flex-1 min-w-0 rounded-lg border border-border/50 bg-background/70 px-2.5 py-1.5 text-xs
                     text-foreground placeholder:text-muted-foreground/60
                     focus:outline-none focus:ring-1 focus:ring-primary/40"
          aria-label="向天依提问"
        />
        <button
          type="button"
          onClick={() => void send()}
          disabled={loading || !input.trim()}
          aria-label="发送"
          className="flex-shrink-0 p-1.5 rounded-lg bg-primary text-primary-foreground
                     transition-colors hover:bg-primary/90 disabled:opacity-40"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
