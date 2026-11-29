'use client';

/**
 * 猜歌键盘快捷键
 *
 * 猜歌的核心动作是「听 → 选」，全程用鼠标会在播放键和选项之间来回移动，
 * 打断听歌的节奏；这里把桌面端最顺手的几个键位统一收口到一处：
 * - 空格：播放 / 重播；已揭晓时进入下一题
 * - 1-4 或 A-D：选择对应选项
 * - 回车：已揭晓后进入下一题
 * - Esc：退出本局（由调用方弹确认）
 *
 * 说明：答题面板没有输入框，但仍显式跳过 input/textarea 等元素，
 * 避免以后在页面里加入备注框时把输入吃掉。
 */

import { useEffect, useRef } from 'react';

export interface GuessShortcutHandlers {
  /** 是否处于答题阶段；菜单和结算页不响应 */
  enabled: boolean;
  /** 当前题目的选项数量 */
  optionCount: number;
  /** 是否已经揭晓答案 */
  hasSelected: boolean;
  /** 当前是否允许播放（音频题、且没有在刷新曲库） */
  canPlay: boolean;
  onPlay: () => void;
  onSelect: (optionIndex: number) => void;
  onNext: () => void;
  onExit: () => void;
}

/** 数字键与字母键到选项下标的映射 */
const OPTION_KEY_MAP: Record<string, number> = {
  Digit1: 0,
  Digit2: 1,
  Digit3: 2,
  Digit4: 3,
  Numpad1: 0,
  Numpad2: 1,
  Numpad3: 2,
  Numpad4: 3,
  KeyA: 0,
  KeyB: 1,
  KeyC: 2,
  KeyD: 3,
};

/** 这些元素获得焦点时不接管按键，避免影响未来可能加入的输入控件 */
function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function useGuessShortcuts(handlers: GuessShortcutHandlers): void {
  // 用 ref 保存最新的处理函数，键盘监听只依赖 enabled，
  // 避免每个题目状态变化都重新挂载 window 监听
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!handlers.enabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const current = handlersRef.current;

      // 长按重复触发、浏览器/系统组合键都不接管
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (isEditableTarget(event.target)) return;

      if (event.code === 'Escape') {
        event.preventDefault();
        current.onExit();
        return;
      }

      if (event.code === 'Space') {
        // 空格默认会滚动页面或激活当前聚焦按钮，这里统一拦下
        event.preventDefault();
        if (current.hasSelected) {
          current.onNext();
        } else if (current.canPlay) {
          current.onPlay();
        }
        return;
      }

      if (event.code === 'Enter' || event.code === 'NumpadEnter') {
        if (current.hasSelected) {
          event.preventDefault();
          current.onNext();
        }
        return;
      }

      if (current.hasSelected) return;

      const optionIndex = OPTION_KEY_MAP[event.code];
      if (typeof optionIndex === 'number' && optionIndex < current.optionCount) {
        event.preventDefault();
        current.onSelect(optionIndex);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handlers.enabled]);
}
