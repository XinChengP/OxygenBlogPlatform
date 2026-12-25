'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Sparkles, Play, Pause, RefreshCw, Disc3, ArrowRight, Cloud, HardDriveDownload } from 'lucide-react';
import { useMusicEngine } from '@/hooks/useMusicEngine';
import type { ProcessedAudioItem } from '@/types/music';
import { fireworksEngine } from '@/utils/fireworksEngine';
import { getAssetPath } from '@/utils/assetUtils';

/**
 * 今日歌签卡片（网易云在线曲库版）
 *
 * 设计说明：
 * 1. 曲库优先使用音乐引擎拉取的网易云在线歌单，并优先抽取歌手标注含「洛天依」的曲目；
 *    在线歌单请求超时/失败时自动降级为本地 10 首保底曲库，保证歌签永远可抽。
 * 2. 文案采用「经典曲专属签语 + 通用签语池（20 条）」双层映射：
 *    抽中经典曲有专属梗，抽中其余几百首也有量身定制的签语、宜忌，组合足够丰富。
 * 3. localStorage 直接保存抽中结果的完整快照（歌名、歌手、封面、签运、文案），
 *    刷新页面还原的是同一首歌与同一句话，不会因在线列表顺序变化而漂移。
 * 4. 抽中大吉联动 fireworksEngine.start（烟花 + 看板娘气泡 + 减少动画降级），
 *    大吉烟花每天最多燃放一次，避免「随缘再抽」刷烟花。
 */

interface SongBlessing {
  verse: string;
  suitable: string;
  avoid: string;
}

/** 经典曲目的专属签语表：抽中同名曲目时优先命中 */
const CLASSIC_BLESSINGS: Record<string, SongBlessing> = {
  一半一半: { verse: '凡事不必求全，一半热烈一半留白，今天刚刚好。', suitable: '留有余地、慢慢来', avoid: '强求完美、钻牛角尖' },
  三月雨: { verse: '细雨润物从不喧哗，你悄悄攒下的功夫，都会变成春天的芽。', suitable: '静心积累、读书写码', avoid: '浮躁催促、自我怀疑' },
  夏虫: { verse: '蝉鸣一夏也尽兴，把眼前这件小事响亮地做完吧。', suitable: '专注当下、立刻动手', avoid: '拖延到明天、空想内耗' },
  天星问: { verse: '抬头自有星河作序，你困惑的问题正在慢慢发亮。', suitable: '追问原理、动手验证', avoid: '人云亦云、妄自菲薄' },
  流光: { verse: '光会落在愿意抬头的人肩上，今天做第一个点亮自己的人。', suitable: '主动尝试、分享作品', avoid: '躲在角落、精神内耗' },
  啥啊: { verse: '遇到离谱事先别皱眉，笑一声，没什么过不去的坎。', suitable: '幽默化解、轻松一笑', avoid: '较真生气、死磕坏情绪' },
  异样的风暴中心: { verse: '风浪越大，越要守住自己心里那一小块安静的地方。', suitable: '稳住节奏、按时吃饭', avoid: '被人带跑、熬夜硬撑' },
  歌行四方: { verse: '背起热爱去远方吧，今天的路会比昨天更宽一点。', suitable: '出门走走、换个思路', avoid: '久坐不动、把自己关起来' },
  蝴蝶: { verse: '轻轻扇动一下翅膀，微小的努力也会掀起远方的回响。', suitable: '种下期待、完成一个小目标', avoid: '轻言放弃、小看自己' },
  白石溪: { verse: '流水映着白石，清清爽爽，适合把一团乱麻的事理出个头绪。', suitable: '整理桌面、梳理计划', avoid: '一团乱麻、拖着不归档' },
};

/** 通用签语池：20 条不同意境的签文，与几百首曲库组合出丰富变化 */
const GENERIC_BLESSINGS: SongBlessing[] = [
  { verse: '风从洛水那边吹来，今天适合把想做的事开个头，不必急着做完。', suitable: '写下第一行计划、迈出第一步', avoid: '等所有条件都完美才动手' },
  { verse: '今天你的节奏比昨天更稳，慢一点没有关系，别乱了拍子。', suitable: '按自己的步调推进', avoid: '跟别人盲目比进度' },
  { verse: '路过花开就停下来看一眼吧，灵感常常藏在不经意的一眼里。', suitable: '记录闪现的小点子', avoid: '埋头赶路忽略身边风景' },
  { verse: '心里有旋律的时候，再普通的日常也会发光。', suitable: '把喜欢的事再坚持十分钟', avoid: '敷衍自己真正在意的东西' },
  { verse: '之前卡住你的那个问题，换个角度再看一眼，答案就在背面。', suitable: '换个思路复盘旧问题', avoid: '用同一招硬撞南墙' },
  { verse: '今天适合被温柔包围：好好吃饭，好好睡觉，再好好唱一首歌。', suitable: '早睡半小时、犒劳自己', avoid: '拿咖啡硬顶疲惫' },
  { verse: '云散开的时候星星一直在那里，你攒的运气也一样没有丢。', suitable: '相信自己手里的底牌', avoid: '因一时失利否定全部' },
  { verse: '说话温柔一点，世界回给你的回声也会温柔一点。', suitable: '夸一夸身边的人、友善评论', avoid: '带着火气发消息' },
  { verse: '清清爽爽断舍离，删掉多余的东西，重要的部分自然会浮出来。', suitable: '清理收藏夹与桌面', avoid: '什么都舍不得丢' },
  { verse: '小小的勇气像火星，今天别小看任何一次举手发问。', suitable: '大胆提问、说出想法', avoid: '把疑问憋在心里过夜' },
  { verse: '宜藏锋守拙，今天把功夫下在看不见的地方，日后自然有回响。', suitable: '打基础、补底层知识', avoid: '急着向人证明自己' },
  { verse: '阳光落在键盘上会暖一点，今天写下的东西会比往常更顺手。', suitable: '写代码、码字、做创作', avoid: '久坐不动忘了喝水' },
  { verse: '别让杂音盖过主旋律，屏蔽掉不重要的消息，专心做好一件事。', suitable: '关掉通知专注一小时', avoid: '一边做事一边刷手机' },
  { verse: '今天是个适合分享的日子，把喜欢的好东西递给旁边的人吧。', suitable: '安利一首喜欢的歌', avoid: '独吞快乐不说出来' },
  { verse: '偶尔走一段弯路，也能看到直路上没有的晚霞。', suitable: '尝试陌生的路线与方法', avoid: '因绕远路而懊恼' },
  { verse: '山长水阔不必急着到，先把脚下这一小段路走漂亮。', suitable: '完成眼前最小的一步', avoid: '被远大的目标压垮' },
  { verse: '月色落在水面上很安静，今晚适合放下屏幕，给自己的心放个假。', suitable: '散步、听纯音乐放松', avoid: '报复性熬夜刷屏' },
  { verse: '你认真对待过的细节，今天会以好运的形式悄悄回来找你。', suitable: '检查细节、收尾打磨', avoid: '差不多就行了的心态' },
  { verse: '去跟老朋友打个招呼吧，有些旋律隔多久听都依然合拍。', suitable: '联系许久未见的朋友', avoid: '把自己闷在孤岛里' },
  { verse: '哪怕今天只有一点点微光，也足够照亮手边这一页。', suitable: '读完十页书、背十个词', avoid: '觉得太少而不愿开始' },
];

type FortuneLevel = '大吉' | '中吉' | '小吉';

interface FortuneSnapshot {
  songName: string;
  artist: string;
  cover: string;
  level: FortuneLevel;
  verse: string;
  suitable: string;
  avoid: string;
  isExtra: boolean;
  /** 抽取时所用的曲库来源，刷新还原时保持标签一致 */
  source: 'online' | 'local';
}

interface StoredRecord {
  /** 本地日期 YYYY-MM-DD，跨天自动失效重算 */
  date: string;
  /** 当天主签结果快照（可能为空表示还没抽过主签） */
  main: FortuneSnapshot | null;
  /** 当前展示的快照（可能是主签，也可能是最近一次随缘签） */
  current: FortuneSnapshot | null;
  /** 当天累计随缘加抽次数 */
  extraCount: number;
  /** 当天大吉烟花是否已经燃放过（每天最多一次） */
  fireworksDone: boolean;
}

const STORAGE_KEY = 'luotianyi_daily_song_fortune_v2';

/** 取本地时区 YYYY-MM-DD，避免 toISOString 按 UTC 偏移导致跨零点日期差一天 */
function getLocalDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** FNV-1a 字符串哈希，纯整数运算稳定 */
function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** 根据曲池与种子生成一签快照 */
function buildFortuneFromSeed(
  seed: number,
  isExtra: boolean,
  pool: ProcessedAudioItem[],
  source: 'online' | 'local',
): FortuneSnapshot {
  const track = pool[seed % pool.length];
  const roll = (seed >>> 8) % 5;
  const level: FortuneLevel = roll === 0 ? '大吉' : roll <= 2 ? '中吉' : '小吉';

  // 经典曲专属签语优先（支持「流光 (Light Me Up)」与「流光」这类带副标题的差异）
  const classicKey = Object.keys(CLASSIC_BLESSINGS).find(
    (key) => track.name === key || track.name.includes(key),
  );
  const blessing = classicKey
    ? CLASSIC_BLESSINGS[classicKey]
    : GENERIC_BLESSINGS[(seed >>> 12) % GENERIC_BLESSINGS.length];

  return {
    songName: track.name,
    artist: track.artist || '洛天依',
    cover: track.cover || '',
    level,
    verse: blessing.verse,
    suitable: blessing.suitable,
    avoid: blessing.avoid,
    isExtra,
    source,
  };
}

function loadRecord(): StoredRecord | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredRecord;
    if (parsed.date !== getLocalDateKey()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveRecord(record: StoredRecord): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // 隐私模式或配额满时静默降级为内存展示，不影响听歌
  }
}

export default function DailySongCard() {
  const engine = useMusicEngine();
  const { onlineSongs, onlineStatus, localSongs, localStatus } = engine;
  const [fortune, setFortune] = useState<FortuneSnapshot | null>(null);
  const [mounted, setMounted] = useState(false);
  const [poolSource, setPoolSource] = useState<'online' | 'local' | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // 挂载后还原今日已抽快照
  useEffect(() => {
    const saved = loadRecord();
    if (saved) {
      setFortune(saved.current);
      if (saved.current) setPoolSource(saved.current.source ?? 'online');
    }
    setMounted(true);
  }, []);

  /**
   * 获取当前可用曲池：
   * - 在线歌单就绪且有曲目时，优先用歌手含「洛天依」的曲目（至少 20 首才筛，否则全池）
   * - 在线歌单不可用时降级本地 10 首保底
   */
  const resolvePool = useCallback((): { pool: ProcessedAudioItem[]; source: 'online' | 'local' } => {
    if (onlineStatus === 'ready' && onlineSongs.length > 0) {
      const tianyiOnly = onlineSongs.filter((s) => (s.artist || '').includes('洛天依'));
      return { pool: tianyiOnly.length >= 20 ? tianyiOnly : onlineSongs, source: 'online' };
    }
    return { pool: localSongs, source: 'local' };
  }, [onlineSongs, onlineStatus, localSongs]);

  /** 启封主签：若在线歌单还在加载，稍候它完成后再抽；超时则直接用本地保底 */
  const handleDrawMain = useCallback(async () => {
    if (isPreparing) return;
    const today = getLocalDateKey();
    const prev = loadRecord();

    // 主签按日期固定：若今天已经抽过主签，恢复主签而非重新生成
    if (prev?.main) {
      setFortune(prev.main);
      setPoolSource('online');
      return;
    }

    let chosenPool = resolvePool();
    if (chosenPool.pool.length === 0 || (onlineStatus === 'loading' && chosenPool.source === 'local')) {
      setIsPreparing(true);
      // 给在线曲库最多 8 秒就绪时间，超时用本地保底
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        const latest = resolvePool();
        if (latest.pool.length > 0 && latest.source === 'online') {
          chosenPool = latest;
          break;
        }
        // localSongs 至少可用时不再空等
        if (resolvePool().pool.length > 0 && Date.now() - (deadline - 8000) > 3000) {
          chosenPool = resolvePool();
          break;
        }
      }
      setIsPreparing(false);
    }

    chosenPool = resolvePool().pool.length > 0 ? chosenPool : resolvePool();
    if (chosenPool.pool.length === 0) {
      setNotice('曲库还在准备中，请稍等两秒再点一次～');
      return;
    }

    const snapshot = buildFortuneFromSeed(hashString(`${today}::main`), false, chosenPool.pool, chosenPool.source);
    const shouldFirework = snapshot.level === '大吉' && !prev?.fireworksDone;
    saveRecord({
      date: today,
      main: snapshot,
      current: snapshot,
      extraCount: prev?.extraCount ?? 0,
      fireworksDone: prev?.fireworksDone || shouldFirework,
    });
    setPoolSource(chosenPool.source);
    setFortune(snapshot);
    setNotice(null);
    if (shouldFirework) {
      fireworksEngine.start('大吉大利！今天抽到了上上签，天依把好运分你一半～', 6000);
    }
  }, [isPreparing, onlineStatus, resolvePool]);

  /** 随缘再抽：使用当前可用曲池（优先网易云） */
  const handleDrawExtra = useCallback(() => {
    const currentPool = resolvePool();
    if (currentPool.pool.length === 0) {
      setNotice('曲库还在加载中，请稍后再试～');
      return;
    }
    const today = getLocalDateKey();
    const prev = loadRecord();
    const nextExtraCount = (prev?.extraCount ?? 0) + 1;
    const snapshot = buildFortuneFromSeed(
      hashString(`${today}::extra::${nextExtraCount}`),
      true,
      currentPool.pool,
      currentPool.source,
    );
    const shouldFirework = snapshot.level === '大吉' && !prev?.fireworksDone;
    saveRecord({
      date: today,
      main: prev?.main ?? (snapshot.isExtra ? null : snapshot),
      current: snapshot,
      extraCount: nextExtraCount,
      fireworksDone: Boolean(prev?.fireworksDone) || shouldFirework,
    });
    setPoolSource(currentPool.source);
    setFortune(snapshot);
    setNotice(currentPool.source === 'local' ? '当前使用本地曲库抽取' : null);
    if (shouldFirework) {
      fireworksEngine.start('哇，加抽也抽到了大吉！这份好运可是限量的哦～', 6000);
    }
  }, [resolvePool]);

  /** 恢复展示今日主签（加抽后想切回主签时可用） */
  const handleShowMain = useCallback(() => {
    const saved = loadRecord();
    if (saved?.main) {
      setFortune(saved.main);
      setNotice(null);
    }
  }, []);

  /** 播放或暂停当前签文歌曲 */
  const handleTogglePlay = useCallback(() => {
    if (!fortune) return;
    // 优先在网易云在线曲库中按歌名匹配，匹配不到再回退本地曲库
    const onlineTrack = onlineSongs.find((s) => s.name === fortune.songName);
    if (onlineTrack) {
      if (engine.currentSong?.name === onlineTrack.name && engine.isPlaying) {
        engine.toggle();
      } else {
        engine.playSong(onlineTrack, 'online');
      }
      setNotice(null);
      return;
    }
    const localTrack = localSongs.find((s) => s.name === fortune.songName);
    if (localTrack) {
      if (engine.currentSong?.name === localTrack.name && engine.isPlaying) {
        engine.toggle();
      } else {
        engine.playSong(localTrack, 'local');
      }
      setNotice(null);
      return;
    }
    if (onlineStatus === 'loading') {
      setNotice('网易云曲库还在同步中，等歌单加载好就能播放啦～');
    } else {
      setNotice('这首歌暂时不在当前曲库里，点「随缘再抽一签」换一首试试');
    }
  }, [engine, fortune, onlineSongs, localSongs, onlineStatus]);

  const isCurrentPlaying = Boolean(
    fortune && engine.currentSong?.name === fortune.songName && engine.isPlaying,
  );

  // 未启封态：SSR 与客户端首帧一致
  if (!fortune) {
    return (
      <div className="glass-card-strong mx-auto w-full max-w-3xl rounded-2xl border p-8 text-center sm:p-12">
        <div className="mx-auto mb-6 flex h-24 w-24 items-center justify-center rounded-full border border-primary/30 bg-primary/10">
          <Disc3 className="h-12 w-12 text-primary-strong" aria-hidden="true" />
        </div>
        <p className="text-xs tracking-[0.3em] text-muted-foreground">LUO TIANYI · DAILY VERSE</p>
        <h2 className="font-heading mt-3 text-2xl font-bold text-foreground">今天的歌签还没有启封</h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
          签池来自网易云在线曲库中的天依曲目，每天启封一支专属签：签文、今日宜忌与今日宜听的歌一次配齐。
        </p>
        <div className="mt-4 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          {onlineStatus === 'ready' ? (
            <>
              <Cloud className="h-3.5 w-3.5 text-primary-strong" />
              在线曲库已就绪 · 共 {onlineSongs.length} 首候选
            </>
          ) : onlineStatus === 'failed' ? (
            <>
              <HardDriveDownload className="h-3.5 w-3.5 text-amber-500" />
              在线曲库暂未连上，将用本地精选保底
            </>
          ) : (
            <>
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
              正在同步网易云曲库…
            </>
          )}
        </div>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleDrawMain}
            disabled={!mounted || isPreparing || (onlineStatus === 'loading' && localStatus === 'loading')}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#8fdcff] via-[#66ccff] to-[#3fb0ea] px-7 py-2.5 text-sm font-semibold text-[#0b2b3c] shadow-[0_10px_24px_-12px_rgba(51,170,221,0.9)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {isPreparing ? '曲库同步中…' : '启封今日歌签'}
          </button>
          <Link
            href="/music/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border px-5 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary-strong"
          >
            先去音乐馆逛逛
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        {onlineStatus === 'failed' && (
          <button
            type="button"
            onClick={() => engine.reloadOnline()}
            className="mt-4 text-xs font-medium text-primary-strong hover:underline"
          >
            点击重试同步网易云曲库
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="glass-card-strong overflow-hidden rounded-2xl border">
        {/* 顶部签头 */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-gradient-to-r from-primary/10 via-transparent to-[#5fd6cb]/10 px-6 py-4 sm:px-8">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium tracking-wider text-muted-foreground">
            <span>今日歌签 · {getLocalDateKey()}</span>
            {fortune.isExtra && (
              <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] text-primary-strong">随缘签</span>
            )}
            <span className="rounded-full bg-muted/60 px-2 py-0.5 text-[11px] font-normal text-muted-foreground">
              {poolSource === 'online' ? '网易云曲库' : '本地曲库'}
            </span>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
              fortune.level === '大吉'
                ? 'bg-gradient-to-r from-[#8fdcff] via-[#66ccff] to-[#7be6d8] text-[#0b2b3c] shadow-sm'
                : 'border border-primary/25 bg-primary/10 text-primary-strong'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {fortune.level}
          </span>
        </div>

        <div className="p-6 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
            {/* 歌曲封面 */}
            <div className="relative mx-auto w-40 shrink-0 sm:mx-0 sm:w-44">
              <div className="relative aspect-square overflow-hidden rounded-xl border border-primary/20 bg-primary/5 shadow-card">
                <div className="absolute inset-0 flex items-center justify-center bg-primary/5">
                  <Disc3 className="h-14 w-14 text-primary/50" aria-hidden="true" />
                </div>
                {fortune.cover ? (
                  <img
                    src={getAssetPath(fortune.cover)}
                    alt={`${fortune.songName} 封面`}
                    className="absolute inset-0 h-full w-full object-cover"
                    onError={(e) => {
                      // 在线封面加载失败时隐藏破图，露出底层唱片图标
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : null}
              </div>
              {isCurrentPlaying && (
                <span className="absolute -bottom-2 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-[#13354d]/85 px-2.5 py-0.5 text-[11px] font-medium text-white shadow-sm">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#66ccff]" />
                  正在播放
                </span>
              )}
            </div>

            {/* 签文区 */}
            <div className="min-w-0 flex-1 text-center sm:text-left">
              <p className="text-xs font-medium tracking-widest text-muted-foreground">今日宜听</p>
              <h3 className="font-heading mt-1 text-2xl font-bold text-primary-strong sm:text-3xl">
                {fortune.songName}
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">{fortune.artist}</p>
              <p className="mt-4 font-heading text-base leading-loose text-foreground/90 sm:text-lg">
                「{fortune.verse}」
              </p>

              {/* 宜 / 忌标签 */}
              <div className="mt-4 flex flex-wrap justify-center gap-2.5 sm:justify-start">
                <span className="rounded-lg border border-[#5fd6cb]/35 bg-[#5fd6cb]/10 px-3 py-1 text-xs text-foreground/85">
                  <strong className="mr-1.5 font-semibold text-[#1f8a80] dark:text-[#6fe3d8]">宜</strong>
                  {fortune.suitable}
                </span>
                <span className="rounded-lg border border-border bg-muted/50 px-3 py-1 text-xs text-foreground/85">
                  <strong className="mr-1.5 font-semibold text-muted-foreground">忌</strong>
                  {fortune.avoid}
                </span>
              </div>
            </div>
          </div>

          {/* 操作按钮行 */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border/50 pt-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#8fdcff] via-[#66ccff] to-[#3fb0ea] px-6 py-2.5 text-sm font-semibold text-[#0b2b3c] shadow-[0_10px_24px_-12px_rgba(51,170,221,0.9)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
              >
                {isCurrentPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" fill="currentColor" />}
                {isCurrentPlaying ? '暂停这首歌' : '播放这首歌'}
              </button>

              <button
                type="button"
                onClick={handleDrawExtra}
                className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm font-medium text-primary-strong transition-colors hover:border-primary/50 hover:bg-primary/10"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                随缘再抽一签
              </button>

              {fortune.isExtra && (
                <button
                  type="button"
                  onClick={handleShowMain}
                  className="rounded-xl px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-primary-strong"
                >
                  回到今日主签
                </button>
              )}
            </div>

            <Link
              href="/music/"
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-primary-strong"
            >
              去音乐馆听更多
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {notice && (
            <p className="mt-3 text-xs text-muted-foreground" role="status">
              {notice}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
