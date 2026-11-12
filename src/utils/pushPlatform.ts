// src/utils/pushPlatform.ts
// Pure utility functions for mobile/desktop platform detection, PWA display mode, OEM detection, and Web Push feasibility

import type { PushPlatform } from '@/types/notification';

/**
 * Detects operating platform based on user agent string
 */
export function detectPushPlatform(userAgent?: string): PushPlatform {
  const ua = (userAgent || (typeof navigator !== 'undefined' ? navigator.userAgent : '')).toLowerCase();

  if (/android/.test(ua)) {
    return 'android';
  }
  if (/iphone|ipad|ipod/.test(ua)) {
    return 'ios';
  }
  if (/windows|macintosh|linux/.test(ua)) {
    return 'desktop';
  }
  return 'unknown';
}

/**
 * Checks if device is iOS (iPhone/iPad/iPod)
 */
export function isIosDevice(userAgent?: string): boolean {
  return detectPushPlatform(userAgent) === 'ios';
}

/**
 * Checks if PWA is currently running in standalone display mode (installed to Home Screen / WebAPK)
 */
export function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;

  const isStandaloneMatch = window.matchMedia?.('(display-mode: standalone)').matches;
  // iOS Safari standalone flag
  const isIosStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  return Boolean(isStandaloneMatch || isIosStandalone);
}

/**
 * Detects Android device OEM manufacturer from User Agent string to provide targeted Heads-Up instructions
 */
export function detectAndroidOem(
  userAgent?: string
): 'samsung' | 'xiaomi' | 'oppo' | 'vivo' | 'other' {
  const ua = (userAgent || (typeof navigator !== 'undefined' ? navigator.userAgent : '')).toLowerCase();

  if (/samsung|sm-|gt-/.test(ua)) {
    return 'samsung';
  }
  if (/xiaomi|redmi|poco|miui|hyperos/.test(ua)) {
    return 'xiaomi';
  }
  if (/oppo|realme|coloros/.test(ua)) {
    return 'oppo';
  }
  if (/vivo|iqoo|funtouch/.test(ua)) {
    return 'vivo';
  }
  return 'other';
}

/**
 * Checks whether Web Push is theoretically usable on this client.
 * On iOS, Apple strictly requires the PWA to be installed to Home Screen (standalone) before Web Push can be used.
 */
export function canUseWebPush(userAgent?: string): boolean {
  if (typeof window === 'undefined') return false;

  const isIos = isIosDevice(userAgent);
  if (isIos) {
    // iOS requires standalone display mode
    return isStandaloneDisplay();
  }

  // Android & Desktop support push in both standalone and browser tab mode
  return 'serviceWorker' in navigator && 'PushManager' in window;
}
