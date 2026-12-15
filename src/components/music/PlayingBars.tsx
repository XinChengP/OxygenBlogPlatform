'use client';

/**
 * 播放中的跳动音条
 *
 * 音乐馆的歌单卡片、在线列表与历史列表共用，
 * 避免每处各写一份 keyframes 结构与动画时长。
 */
const PlayingBars = ({ className = '' }: { className?: string }) => (
  <span
    className={`flex h-4 items-end justify-center gap-0.5 ${className}`}
    aria-hidden="true"
  >
    <span
      className="w-0.5 animate-[music-bar_0.6s_ease-in-out_infinite] bg-primary motion-reduce:animate-none"
      style={{ height: '60%' }}
    />
    <span
      className="w-0.5 animate-[music-bar_0.8s_ease-in-out_infinite] bg-primary motion-reduce:animate-none"
      style={{ height: '100%' }}
    />
    <span
      className="w-0.5 animate-[music-bar_0.7s_ease-in-out_infinite] bg-primary motion-reduce:animate-none"
      style={{ height: '40%' }}
    />
  </span>
);

export default PlayingBars;
