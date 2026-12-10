import { getLunar } from 'chinese-lunar-calendar';

/**
 * 检查当前日期是否在农历腊八到元宵节期间
 * 腊八：农历腊月初八（“过了腊八就是年”）
 * 元宵节：农历正月十五
 * @returns 是否在显示期间
 */
export function isLanternDisplayPeriod(): boolean {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentDay = now.getDate();

  // 转换为农历日期
  const lunarDate = getLunar(currentYear, currentMonth, currentDay);
  const lunarMonth = lunarDate.lunarMonth;
  const lunarDay = lunarDate.lunarDate;

  // 检查是否在农历腊月初八到正月十五期间
  if (lunarMonth === 12 && lunarDay >= 8) {
    // 腊月初八到除夕
    return true;
  } else if (lunarMonth === 1 && lunarDay <= 15) {
    // 正月初一到十五
    return true;
  }

  return false;
}

/**
 * 获取灯笼文案
 * 正月初一（春节）起显示“新春快乐”，此前（腊八到除夕）显示“年味渐浓”
 * @returns 灯笼上的文字
 */
export function getLanternText(): string {
  const now = new Date();
  const lunarDate = getLunar(now.getFullYear(), now.getMonth() + 1, now.getDate());

  return lunarDate.lunarMonth === 1 ? '新春快乐' : '年味渐浓';
}
