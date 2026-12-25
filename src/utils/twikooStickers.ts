/**
 * Twikoo 原生表情面板扩展：按子分类把图床表情包并入原生 OwO 表情弹窗
 *
 * 分组规则：
 * - 按图床数据自带的 subCategory（二级子分类，如「流光」「辟浪」「Zi系列」等）拆分，
 *   每个子分类在 Twikoo 原生表情弹窗底部生成一个独立的 tab 分组，不再混成一个大分组；
 * - 少数直接放在表情包根目录、没有 subCategory 的图片统一归入「日常精选」分组并排在最后；
 * - 各分组按包含表情数量从多到少排列，常用大系列在前；tab 栏支持横向滑动（CSS 配合）。
 *
 * 实现方式（完全在内存中合并，不重新拉取默认表情库）：
 * 从 Twikoo 已实例化的 OwO 对象上取构造器（vm.owo.constructor），用「原生分组 + 各子分类分组」
 * 合并后的 odata 新建一个 OwO 实例替换原实例。各子分类项 text 留空，使原生点击分支插入图片
 * Markdown 并通过原生 InputEvent 同步输入框、自动收起弹窗。
 */

import type { RefObject } from 'react';

interface OwoGroupItem {
  text: string;
  icon: string;
}

interface OwoGroup {
  type: 'image';
  container: OwoGroupItem[];
}

interface OwoInstanceLike {
  odata?: Record<string, OwoGroup>;
  container: HTMLElement;
  area?: HTMLTextAreaElement;
  target?: HTMLTextAreaElement;
}

interface TwikooFormVm {
  owo?: OwoInstanceLike | null;
  $children?: TwikooFormVm[];
  __tianyiStickerVersion?: number;
}

/** 当前注入结构的版本号：用于在热更新/代码升级后识别并替换旧版单大分组 */
const STICKER_VERSION = 2;
/** 根目录无二级子分类的兜底分组名称 */
const DEFAULT_SUB_GROUP = '日常精选';

/** 模块级缓存：子分类分组数据全站只生成一次 */
let tianyiGroupsPromise: Promise<Record<string, OwoGroup>> | null = null;

/** 拉取图床表情包并按二级子分类拆分为多个 OwO 分组 */
function getTianyiGroups(): Promise<Record<string, OwoGroup>> {
  if (tianyiGroupsPromise) return tianyiGroupsPromise;

  const pending: Promise<Record<string, OwoGroup>> = import('@/utils/galleryShared')
    .then(({ fetchRemoteImagesWithFallback }) => fetchRemoteImagesWithFallback())
    .then((images) => {
      const stickers = images.filter((img) => img.category === '表情包' && img.src);
      if (stickers.length === 0) {
        throw new Error('图床表情包分类为空');
      }

      // 优先取官方映射的 subCategory；无映射时从路径倒数第二级目录推断（如「流光」子文件夹）
      const grouped = new Map<string, typeof stickers>();
      for (const item of stickers) {
        const parts = item.src.split('/');
        const folderName = parts.length >= 2 ? decodeURIComponent(parts[parts.length - 2]) : '';
        const isRootFolder = folderName === 'emoticon' || folderName === '表情包' || !folderName;
        const subName = item.subCategory?.trim() || (isRootFolder ? DEFAULT_SUB_GROUP : folderName);

        const list = grouped.get(subName);
        if (list) list.push(item);
        else grouped.set(subName, [item]);
      }

      // 子分类按数量从多到少排序，兜底分组「日常精选」固定放最后
      const sortedEntries = Array.from(grouped.entries()).sort(([nameA, listA], [nameB, listB]) => {
        if (nameA === DEFAULT_SUB_GROUP) return 1;
        if (nameB === DEFAULT_SUB_GROUP) return -1;
        return listB.length - listA.length;
      });

      const result: Record<string, OwoGroup> = {};
      for (const [subName, list] of sortedEntries) {
        // 子分类内部按地址排序保持每张表情位置稳定
        list.sort((a, b) => a.src.localeCompare(b.src));
        result[subName] = {
          type: 'image',
          container: list.map((img) => {
            // 面板网格默认渲染轻量静态缩略图，悬停时再切到动态缩略图（thumbnailAnimated），
            // 避免 166 张 GIF 同时在面板里播放导致页面卡顿；插入评论使用原 GIF（img.src）
            const staticThumb = img.thumbnail || img.src;
            const animThumb = img.thumbnailAnimated || img.src;
            return {
              text: '',
              icon: `<img src="${staticThumb}" data-static-src="${staticThumb}" data-anim-src="${animThumb}" data-gif-src="${img.src}" alt="${img.alt || subName}">`,
            };
          }),
        };
      }
      return result;
    })
    .catch((err: unknown) => {
      tianyiGroupsPromise = null;
      throw err;
    });

  tianyiGroupsPromise = pending;
  return pending;
}

/** 递归遍历 Vue 2 组件树，收集所有拥有 OwO 实例的评论表单组件 */
function collectFormInstances(root: unknown, out: TwikooFormVm[]): void {
  if (!root || typeof root !== 'object') return;
  const vm = root as TwikooFormVm;
  if (vm.owo && vm.owo.container) {
    out.push(vm);
  }
  if (Array.isArray(vm.$children)) {
    for (const child of vm.$children) collectFormInstances(child, out);
  }
}

/** 从容器 DOM 找到内部任意 Vue 组件实例作为遍历起点 */
function getAnyVmInside(wrapper: HTMLElement): unknown {
  const candidates = [wrapper, ...Array.from(wrapper.querySelectorAll('*'))];
  for (const el of candidates) {
    const vm = (el as HTMLElement & { __vue__?: unknown }).__vue__;
    if (vm) return vm;
  }
  return null;
}

/** 给单个评论表单实例合并各子分类分组（支持从旧版单大分组原地升级） */
async function mergeIntoForm(vm: TwikooFormVm): Promise<void> {
  if (vm.__tianyiStickerVersion === STICKER_VERSION) return;

  try {
    const groups = await getTianyiGroups();
    const owo = vm.owo;
    if (!owo || !owo.container) return;

    const logoEl = owo.container.querySelector('.OwO-logo');
    const logoHtml = logoEl ? logoEl.innerHTML : '';
    const area = owo.area || owo.target;
    if (!area) return;
    const position = owo.container.classList.contains('OwO-up') ? 'up' : 'down';

    // 剔除旧版「天依表情」单大分组（若存在），保留原生分组与其它子分类分组
    const currentOdata: Record<string, OwoGroup> = { ...(owo.odata || {}) };
    delete currentOdata['天依表情'];

    const OwoCtor = owo.constructor as unknown as new (opts: Record<string, unknown>) => OwoInstanceLike;
    const nextOwo = new OwoCtor({
      logo: logoHtml,
      container: owo.container,
      target: area,
      position,
      maxHeight: '250px',
      odata: { ...currentOdata, ...groups },
    });
    vm.owo = nextOwo;
    vm.__tianyiStickerVersion = STICKER_VERSION;

    // OwO 构造函数内部通过 setTimeout 异步执行 init，等它渲染完面板 DOM 后再挂互动监听
    window.setTimeout(() => {
      if (!owo.container.isConnected) return;
      bindStickerInteractions(owo.container, area);
    }, 50);
  } catch {
    // 合并失败保持原样，后续监听扫描可再次尝试
  }
}

/**
 * 给重建后的 OwO 容器绑定动图预览与原 GIF 插入交互
 *
 * 说明：
 * - 悬停（或触屏按下）天依表情时加载动态缩略图 thumbnailAnimated，移开恢复静态缩略图，兼顾流畅与动效；
 * - 点击天依表情时在捕获阶段拦截并阻止 OwO 默认插入逻辑（默认逻辑会插缩略图静态图），
 *   改为写入原 GIF 文件地址的 Markdown，发出去在评论区就是真正跳动的 GIF。
 */
function bindStickerInteractions(container: HTMLElement, area: HTMLTextAreaElement): void {
  const getActiveLi = (target: EventTarget | null): HTMLLIElement | null => {
    if (!(target instanceof Element)) return null;
    const li = target.closest('li.OwO-item');
    if (!li || !container.contains(li)) return null;
    return li.querySelector('img[data-anim-src]') ? (li as HTMLLIElement) : null;
  };

  // 悬停进入 / 触屏按下：切换为动态缩略图，立即播放动图
  const showAnimated = (target: EventTarget | null) => {
    const li = getActiveLi(target);
    if (!li) return;
    const img = li.querySelector('img') as HTMLImageElement | null;
    const animSrc = img?.getAttribute('data-anim-src');
    if (img && animSrc && img.getAttribute('src') !== animSrc) {
      img.setAttribute('src', animSrc);
    }
  };

  // 鼠标移出当前 li：恢复静态缩略图停止解码（relatedTarget 仍在同一 li 内则忽略）
  container.addEventListener('mouseover', (e) => showAnimated(e.target));
  container.addEventListener('touchstart', (e) => showAnimated(e.target), { passive: true });
  container.addEventListener('mouseout', (e) => {
    const li = getActiveLi(e.target);
    if (!li) return;
    const related = e.relatedTarget;
    if (related instanceof Node && li.contains(related)) return;
    const img = li.querySelector('img') as HTMLImageElement | null;
    const staticSrc = img?.getAttribute('data-static-src');
    if (img && staticSrc) img.setAttribute('src', staticSrc);
  });

  // 点击拦截（捕获阶段）：只处理带 data-anim-src 的天依表情项，原生其它分组不拦截
  container.addEventListener(
    'click',
    (e) => {
      const li = getActiveLi(e.target);
      if (!li) return;
      const img = li.querySelector('img') as HTMLImageElement | null;
      if (!img) return;

      // 直接读取固定在 data-gif-src 上的原 GIF 地址，不受悬停时临时切换 src 的影响
      const gifUrl = img.getAttribute('data-gif-src');
      if (!gifUrl) return;

      e.preventDefault();
      e.stopPropagation();

      const gifMarkdown = `![天依表情](${gifUrl})`;
      const start = area.selectionStart ?? area.value.length;
      const end = area.selectionEnd ?? area.value.length;
      const nextValue = `${area.value.slice(0, start)}${gifMarkdown}${area.value.slice(end)}`;

      area.value = nextValue;
      area.dispatchEvent(new InputEvent('input', { bubbles: true }));
      area.focus();
      try {
        const pos = (start + gifMarkdown.length).valueOf();
        area.setSelectionRange(pos, pos);
      } catch {
        // 移动端部分输入法不支持光标定位时忽略
      }

      // 与原生行为一致：选完表情后自动收起弹窗
      container.classList.remove('OwO-open');
    },
    true,
  );
}

/**
 * 启动 Twikoo 原生表情面板的天依子分类注入监听
 */
export function startTwikooStickerInjection(
  wrapperRef: RefObject<HTMLDivElement | null>,
): () => void {
  let disposed = false;
  let timer: number | null = null;
  let running = false;

  const scan = () => {
    if (disposed || running) return;
    const wrapper = wrapperRef.current;
    if (!wrapper || !wrapper.querySelector('.OwO')) return;

    running = true;
    const startVm = getAnyVmInside(wrapper);
    const forms: TwikooFormVm[] = [];
    collectFormInstances(startVm, forms);

    if (forms.length === 0 && startVm) {
      const rootVm = (startVm as { $root?: unknown }).$root;
      collectFormInstances(rootVm, forms);
    }

    Promise.allSettled(forms.map((vm) => mergeIntoForm(vm))).finally(() => {
      running = false;
    });
  };

  const observer = new MutationObserver(() => scan());
  const wrapper = wrapperRef.current;
  if (wrapper) {
    observer.observe(wrapper, { childList: true, subtree: true });
  }

  let ticks = 0;
  timer = window.setInterval(() => {
    ticks += 1;
    if (ticks > 45 && timer) {
      window.clearInterval(timer);
      timer = null;
      return;
    }
    scan();
  }, 2000);

  return () => {
    disposed = true;
    observer.disconnect();
    if (timer) window.clearInterval(timer);
  };
}
