'use client';

/**
 * Live2D 天气联动
 *
 * 数据链路：
 * 1. ipwho.is 按访客 IP 拿到城市级经纬度
 * 2. Open-Meteo 用经纬度取当前温度/天气码/风速/昼夜
 * 3. 成功结果缓存 30 分钟
 *
 * IP 定位失败时直接放弃本次天气：不回退默认城市，
 * 也不触发任何天气消息，避免用错误地点的天气打扰访客。
 *
 * 隐私边界：不上传、不落盘访客 IP；只缓存城市名、温度和天气码。
 * 移动端不加载看板娘，因此也不会发起这里的请求。
 */

import { useEffect, useState } from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  Moon,
  Snowflake,
  Sun,
  ThermometerSnowflake,
  ThermometerSun,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import type { WeatherKind } from '@/setting/live2dMessages';

export interface Live2DWeather {
  /** 城市名（来自 IP 定位，可能是英文） */
  city: string;
  /** 摄氏温度 */
  temperature: number;
  /** WMO 天气码 */
  weatherCode: number;
  /** 10 米风速 km/h */
  windSpeed: number;
  /** 当前是否白天 */
  isDay: boolean;
  /** 归一化后的天气类型，对应 WeatherMessages 的键 */
  kind: WeatherKind;
  /** 对应的 Lucide 天气图标 */
  icon: LucideIcon;
  /** 抓取时间戳 */
  fetchedAt: number;
}

const CACHE_KEY = 'live2d-weather:v1';
const CACHE_TTL_MS = 30 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6000;

const WEATHER_ICONS: Record<WeatherKind, LucideIcon> = {
  rain: CloudRain,
  snow: Snowflake,
  storm: CloudLightning,
  fog: CloudFog,
  hot: ThermometerSun,
  cold: ThermometerSnowflake,
  clear: Sun,
  cloudy: Cloud,
  night: Moon,
  wind: Wind,
};

function isMobileDevice(): boolean {
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent
  );
}

/** WMO 天气码 + 温度/风速归一到有限的几种文案类型 */
function pickWeatherKind(
  code: number,
  temperature: number,
  isDay: boolean,
  windSpeed: number
): WeatherKind {
  if (code >= 95 && code <= 99) return 'storm';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if (code === 45 || code === 48) return 'fog';
  if (temperature >= 30) return 'hot';
  if (temperature <= 5) return 'cold';
  if (windSpeed >= 30) return 'wind';
  if (!isDay) return 'night';
  if (code <= 1) return 'clear';
  return 'cloudy';
}

function readCache(): Live2DWeather | null {
  if (typeof window === 'undefined') return null;

  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;

    const data = JSON.parse(raw) as Partial<Live2DWeather> | null;
    if (
      !data ||
      typeof data.fetchedAt !== 'number' ||
      Date.now() - data.fetchedAt > CACHE_TTL_MS ||
      typeof data.temperature !== 'number' ||
      typeof data.weatherCode !== 'number' ||
      typeof data.kind !== 'string' ||
      !(data.kind in WEATHER_ICONS)
    ) {
      return null;
    }

    return {
      city: typeof data.city === 'string' && data.city ? data.city : '本地',
      temperature: data.temperature,
      weatherCode: data.weatherCode,
      windSpeed: typeof data.windSpeed === 'number' ? data.windSpeed : 0,
      isDay: Boolean(data.isDay),
      kind: data.kind as WeatherKind,
      icon: WEATHER_ICONS[data.kind as WeatherKind],
      fetchedAt: data.fetchedAt,
    };
  } catch {
    return null;
  }
}

function writeCache(data: Live2DWeather): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch {
    // 隐私模式下存储不可用：本次仍展示，刷新后重新请求
  }
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

interface IpWhoResponse {
  success?: boolean;
  latitude?: number;
  longitude?: number;
  city?: string;
}

interface OpenMeteoResponse {
  current?: {
    temperature_2m?: number;
    weather_code?: number;
    wind_speed_10m?: number;
    is_day?: number;
  };
}

async function fetchWeather(): Promise<Live2DWeather> {
  // IP 定位失败就不发天气：没有可信坐标时宁可不播报，也不回退默认城市
  let location: { latitude: number; longitude: number; city: string } | null =
    null;

  try {
    const ipInfo = await fetchJson<IpWhoResponse>('https://ipwho.is/');
    if (
      ipInfo.success !== false &&
      typeof ipInfo.latitude === 'number' &&
      Number.isFinite(ipInfo.latitude) &&
      typeof ipInfo.longitude === 'number' &&
      Number.isFinite(ipInfo.longitude)
    ) {
      location = {
        latitude: ipInfo.latitude,
        longitude: ipInfo.longitude,
        city: ipInfo.city?.trim() || '本地',
      };
    }
  } catch {
    // 交给下面的统一失败处理
  }

  if (!location) {
    throw new Error('ip_location_failed');
  }

  const url =
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${location.latitude.toFixed(4)}` +
    `&longitude=${location.longitude.toFixed(4)}` +
    '&current=temperature_2m,weather_code,wind_speed_10m,is_day' +
    '&timezone=auto';

  const payload = await fetchJson<OpenMeteoResponse>(url);
  const current = payload.current;
  const temperature = Number(current?.temperature_2m);
  const weatherCode = Number(current?.weather_code);

  if (!Number.isFinite(temperature) || !Number.isFinite(weatherCode)) {
    throw new Error('invalid_weather_payload');
  }

  const windSpeed = Number(current?.wind_speed_10m);
  const safeWind = Number.isFinite(windSpeed) ? windSpeed : 0;
  const isDay = current?.is_day === 1;
  const kind = pickWeatherKind(weatherCode, temperature, isDay, safeWind);

  const data: Live2DWeather = {
    city: location.city,
    temperature,
    weatherCode,
    windSpeed: safeWind,
    isDay,
    kind,
    icon: WEATHER_ICONS[kind],
    fetchedAt: Date.now(),
  };

  writeCache(data);
  return data;
}

let inflight: Promise<Live2DWeather | null> | null = null;

export async function loadAmbientWeather(
  force = false
): Promise<Live2DWeather | null> {
  if (typeof window === 'undefined') return null;

  if (!force) {
    const cached = readCache();
    if (cached) return cached;
  }

  if (inflight) return inflight;

  inflight = (async () => {
    try {
      return await fetchWeather();
    } catch {
      // IP 定位或天气接口失败：本次直接放弃，不用旧数据补位
      return null;
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}

/**
 * 挂载时取一次天气，之后每 30 分钟静默刷新。
 * enabled 为 false（隐藏/移动端）时不发起任何请求。
 */
export function useAmbientWeather(enabled: boolean): Live2DWeather | null {
  const [weather, setWeather] = useState<Live2DWeather | null>(null);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || isMobileDevice()) {
      return;
    }

    let alive = true;

    const load = (force = false) => {
      void loadAmbientWeather(force).then((data) => {
        if (alive && data) {
          setWeather(data);
        }
      });
    };

    load();
    const timer = window.setInterval(() => load(true), CACHE_TTL_MS);

    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [enabled]);

  return weather;
}
