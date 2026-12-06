import type { PomobarApi } from "@shared/ipc";

declare global {
  interface Window {
    pomobar: PomobarApi;
    pomobarPlatform: string;
  }
}

export {};
