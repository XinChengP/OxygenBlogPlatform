'use client';

import { useEffect, useRef, useState } from 'react';
import { Clock, ExternalLink, Play, Tv, User } from 'lucide-react';

export interface BilibiliVideoMeta {
  title: string;
  up: string;
  duration: number;
}

interface BilibiliIframeProps {
  src: string;
  className?: string;
  allowFullScreen?: boolean;
  meta?: BilibiliVideoMeta;
}

/** 秒 → m:ss */
function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** 从播放器地址解析 bvid/cid，用于生成「在B站打开」链接。 */
function parseVideoParams(src: string): { bvid: string; cid: string } {
  try {
    const url = new URL(src.startsWith('//') ? `https:${src}` : src);
    return {
      bvid: url.searchParams.get('bvid') ?? '',
      cid: url.searchParams.get('cid') ?? '',
    };
  } catch {
    return { bvid: '', cid: '' };
  }
}

/** B 站小电视图标（内联 SVG，跟随 currentColor，不用外部图片/emoji）。 */
function BilibiliMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M17.813 4.653h.854c1.51.054 2.769.578 3.773 1.574 1.004.995 1.524 2.249 1.56 3.76v7.36c-.036 1.51-.556 2.769-1.56 3.773s-2.262 1.524-3.773 1.56H5.333c-1.51-.036-2.769-.556-3.773-1.56S.036 18.858 0 17.347v-7.36c.036-1.511.556-2.765 1.56-3.76 1.004-.996 2.262-1.52 3.773-1.574h.774l-1.174-1.12a1.234 1.234 0 0 1-.373-.906c0-.356.124-.658.373-.907l.027-.027c.267-.249.573-.373.92-.373.347 0 .653.124.92.373L9.653 4.44c.071.071.134.142.187.213h4.267a.836.836 0 0 1 .16-.213l2.853-2.747c.267-.249.573-.373.92-.373.347 0 .662.151.929.4.267.249.391.551.391.907 0 .355-.124.657-.373.906zM5.333 7.24c-.746.018-1.373.276-1.88.773-.506.498-.769 1.13-.786 1.894v7.52c.017.764.28 1.395.786 1.893.507.498 1.134.756 1.88.773h13.334c.746-.017 1.373-.275 1.88-.773.506-.498.769-1.129.786-1.893v-7.52c-.017-.765-.28-1.396-.786-1.894-.507-.497-1.134-.755-1.88-.773zM8 11.107c.373 0 .684.124.933.373.25.249.383.569.4.96v1.173c-.017.391-.15.711-.4.96-.249.25-.56.374-.933.374s-.684-.125-.933-.374c-.25-.249-.383-.569-.4-.96V12.44c0-.373.129-.689.386-.947.258-.257.574-.386.947-.386zm8 0c.373 0 .684.124.933.373.25.249.383.569.4.96v1.173c-.017.391-.15.711-.4.96-.249.25-.56.374-.933.374s-.684-.125-.933-.374c-.25-.249-.383-.569-.4-.96V12.44c.017-.391.15-.711.4-.96.249-.249.56-.373.933-.373Z" />
    </svg>
  );
}

/**
 * B站视频嵌入组件
 *
 * 与 B 站官方嵌入代码保持一致：不设置 sandbox，避免移动端浏览器
 * 对受限 iframe 的额外拦截；先显示封面，点击后再插入 iframe，
 * 绕开移动端自动加载/自动播放失败的问题。
 */
export default function BilibiliIframe({
  src,
  className = '',
  allowFullScreen = true,
  meta,
}: BilibiliIframeProps) {
  const [hasError, setHasError] = useState(false);
  const [isActivated, setIsActivated] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const loadedOnce = useRef(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { bvid, cid } = parseVideoParams(src);
  const bilibiliLink = bvid
    ? `https://www.bilibili.com/video/${bvid}${cid ? `?cid=${cid}` : ''}`
    : src;

  // iframe 加载定时器：跨域 iframe 的 onError 基本不会触发，
  // 用超时兜底，避免移动网络下一直停在加载态。
  useEffect(() => {
    if (!isActivated || loadedOnce.current || hasError) return;
    setIsLoading(true);
    timeoutRef.current = setTimeout(() => {
      if (!loadedOnce.current) {
        setHasError(true);
        setIsLoading(false);
      }
    }, 12000);
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [isActivated, hasError]);

  const handleLoad = () => {
    loadedOnce.current = true;
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setIsLoading(false);
  };

  if (hasError) {
    return (
      <div className={`my-8 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-card ${className}`}>
        <div className="flex min-h-64 flex-col items-center justify-center gap-4 p-8 text-center md:min-h-96">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <Tv className="h-7 w-7" strokeWidth={1.5} aria-hidden="true" />
          </span>
          <div className="space-y-1.5">
            <h3 className="font-heading text-lg font-semibold text-foreground">视频暂时无法加载</h3>
            <p className="text-sm text-muted-foreground">网络波动或 B 站限制了这个嵌入，去 B 站看更稳</p>
          </div>
          <a
            href={bilibiliLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary"
          >
            在 B 站打开
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`group relative my-8 overflow-hidden rounded-xl border border-border bg-card shadow-card transition-all duration-300 hover:border-primary/40 hover:shadow-card-hover ${className}`}
    >
      {!isActivated ? (
        <button
          type="button"
          onClick={() => setIsActivated(true)}
          className="group/cover relative block w-full overflow-hidden text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
          aria-label="播放B站视频"
        >
          <span className="relative flex min-h-36 w-full items-center gap-4 overflow-hidden bg-muted/40 p-5 sm:min-h-40 sm:gap-5 sm:p-6">
            {/* B 站小电视标识 + 播放键角标 */}
            <span className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[#fb7299] text-white transition-transform duration-200 group-hover:scale-105 sm:h-20 sm:w-20">
              <BilibiliMark className="h-9 w-9 sm:h-11 sm:w-11" />
              <span className="absolute -bottom-2 -right-2 flex h-8 w-8 items-center justify-center rounded-full border-2 border-card bg-[#fb7299] text-white">
                <Play className="h-4 w-4 translate-x-px fill-current" aria-hidden="true" />
              </span>
            </span>

            {meta ? (
              <span className="min-w-0 flex-1 space-y-1.5">
                <span className="line-clamp-2 font-heading text-base font-semibold leading-snug text-foreground sm:text-lg">
                  {meta.title}
                </span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <User className="h-3.5 w-3.5" aria-hidden="true" />
                    {meta.up}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {formatDuration(meta.duration)}
                  </span>
                </span>
                <span className="block pt-0.5 text-xs font-medium text-primary-strong">
                  点击播放 B 站视频 →
                </span>
              </span>
            ) : (
              <span className="flex-1 text-sm font-medium text-muted-foreground">
                点击播放 B 站视频
              </span>
            )}
          </span>
        </button>
      ) : (
        <>
          {isLoading && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-card text-muted-foreground">
              <span className="h-8 w-8 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
              <span className="text-sm">视频加载中…</span>
            </div>
          )}

          <div className="relative aspect-video w-full bg-black">
            <iframe
              src={src}
              allow={allowFullScreen ? 'fullscreen; picture-in-picture' : undefined}
              allowFullScreen={allowFullScreen}
              className="absolute inset-0 h-full w-full border-0"
              onLoad={handleLoad}
              loading="eager"
              title="B站视频"
              referrerPolicy="no-referrer"
            />
          </div>
        </>
      )}
    </div>
  );
}
