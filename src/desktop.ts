import { invoke as tauriInvoke, isTauri } from "@tauri-apps/api/core";
import { listen as tauriListen } from "@tauri-apps/api/event";
interface DesktopBridge {
  invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
  onJob(callback: (payload: unknown) => void): () => void;
}
declare global {
  interface Window {
    youglishDesktop?: DesktopBridge;
  }
}
export const isDesktop = () => Boolean(window.youglishDesktop) || isTauri();
export function invoke<T = unknown>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  return window.youglishDesktop
    ? window.youglishDesktop.invoke<T>(command, args)
    : tauriInvoke<T>(command, args);
}
export function listen<T>(
  event: string,
  callback: (event: { payload: T }) => void,
): Promise<() => void> {
  if (!window.youglishDesktop) return tauriListen<T>(event, callback);
  if (event !== "job")
    return Promise.reject(new Error("Unsupported desktop event"));
  return Promise.resolve(
    window.youglishDesktop.onJob((payload) =>
      callback({ payload: payload as T }),
    ),
  );
}
