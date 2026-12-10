import { Frown, Laugh, Meh, Smile, type LucideIcon } from 'lucide-react';
import type { StudyMood } from '@/types/studyLog';

/** 学习心情的统一图标与文案，前台与后台共用一份，避免两处映射漂移 */
export const STUDY_MOOD_META: Record<StudyMood, { icon: LucideIcon; label: string }> = {
  great: { icon: Laugh, label: '超有状态' },
  good: { icon: Smile, label: '状态不错' },
  normal: { icon: Meh, label: '一般般' },
  hard: { icon: Frown, label: '有点吃力' },
};
