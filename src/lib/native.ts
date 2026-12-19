// Telefon (Capacitor) imkoniyatlari: GPS, Telegram uslubidagi yangilanish, orqaga tugmasi
import { IS_NATIVE } from './discover.ts';
import type { AppRelease } from '../../shared/types.ts';
import { registerPlugin } from '@capacitor/core';
let bg: any = null;
const BG = () => (bg ??= registerPlugin<any>('BackgroundGeolocation'));
export const openLocationSettings = () => (IS_NATIVE ? BG().openSettings() : Promise.resolve());

export function cmpVer(a: string, b: string) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

export async function nativeInit() {
  if (!IS_NATIVE) return;
  try { const { CapacitorUpdater } = await import('@capgo/capacitor-updater'); await CapacitorUpdater.notifyAppReady(); } catch { /* */ }
  try {
    const { App } = await import('@capacitor/app');
    App.addListener('backButton', ({ canGoBack }) => {
      if (document.querySelector('dialog[open]')) { (document.querySelector('dialog[open]') as HTMLDialogElement).close(); return; }
      if (canGoBack && location.hash.split('/').length > 2) history.back(); else App.minimizeApp();
    });
  } catch { /* */ }
}

export async function applyUpdate(r: AppRelease, base: string, onProgress?: (p: number) => void): Promise<void> {
  if (!IS_NATIVE) { location.reload(); return; }
  if (r.bundleUrl) {
    const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
    const h = await CapacitorUpdater.addListener('download', (e: { percent: number }) => onProgress?.(e.percent));
    try {
      const b = await CapacitorUpdater.download({ url: base + r.bundleUrl, version: r.version });
      await CapacitorUpdater.set(b);
    } finally { h.remove(); }
    return;
  }
  if (r.apkUrl) window.open(r.apkUrl.startsWith('http') ? r.apkUrl : base + r.apkUrl, '_system');
}

/** Ekranni yoqiq ushlab turish. Eski APK'da bu imkon yo'q — false qaytadi. */
let awake: any = null;
export async function keepAwake(on: boolean): Promise<boolean> {
  if (!IS_NATIVE) return false;
  try { awake ??= registerPlugin<any>('KeepAwake'); await awake.set({ on }); return true; } catch { return false; }
}

export type GpsError = string;
export function watchGps(cb: (p: { lat: number; lng: number; acc?: number; speed?: number; ts: number }) => void, onErr: (e: GpsError) => void, fine = false): () => void {
  let stop = () => {};
  const msg = (code?: number | string) => code === 1 || code === 'OS-PLUG-GLOC-0003' ? 'Joylashuvga ruxsat berilmadi. Sozlamalardan ruxsat bering.' : code === 2 ? 'GPS o‘chiq. Telefonda joylashuvni yoqing.' : 'GPS signal yo‘q';
  if (IS_NATIVE) {
    // Fon rejimida ham ishlaydi (doimiy bildirishnoma bilan) — ilova yopiq bo'lsa ham joylashuv yuboriladi
    let id: string | null = null; let dead = false;
    BG().addWatcher(fine ? { requestPermissions: false, stale: false, distanceFilter: 0 } : { backgroundTitle: 'NOVOY dastavka', backgroundMessage: 'Joylashuvingiz novvoyxonaga yuborilmoqda', requestPermissions: true, stale: false, distanceFilter: 25 }, (loc: any, err: any) => {
      if (err) return onErr(err.code === 'NOT_AUTHORIZED' ? msg(1) : msg(2));
      if (loc) cb({ lat: loc.latitude, lng: loc.longitude, acc: loc.accuracy, speed: loc.speed ?? undefined, ts: loc.time ?? Date.now() });
    }).then((w: string) => { id = w; if (dead) BG().removeWatcher({ id: w }); }).catch(() => onErr('Qurilmada GPS yo‘q'));
    stop = () => { dead = true; if (id) BG().removeWatcher({ id }); };
  } else if ('geolocation' in navigator) {
    const id = navigator.geolocation.watchPosition(
      pos => cb({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy, speed: pos.coords.speed ?? undefined, ts: pos.timestamp }),
      e => onErr(msg(e.code)), { enableHighAccuracy: true, maximumAge: fine ? 0 : 5000, timeout: 20_000 });
    stop = () => navigator.geolocation.clearWatch(id);
  } else onErr('Qurilmada GPS yo‘q');
  return () => stop();
}

export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Ovozli yo'l-yo'riq (o'zbek ovozi bo'lmasa turk/rus) */
export function speak(text: string) {
  if (localStorage.getItem('novoy.voice') === 'off' || !('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  const v = speechSynthesis.getVoices();
  u.voice = v.find(x => x.lang.startsWith('uz')) ?? v.find(x => x.lang.startsWith('tr')) ?? v.find(x => x.lang.startsWith('ru')) ?? null;
  u.lang = u.voice?.lang ?? 'uz-UZ';
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}

export function downloadFile(name: string, data: BlobPart, type: string) {
  const blob = new Blob([data], { type });
  const file = new File([blob], name, { type });
  if (IS_NATIVE && (navigator as any).canShare?.({ files: [file] })) { (navigator as any).share({ files: [file], title: name }).catch(() => {}); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
