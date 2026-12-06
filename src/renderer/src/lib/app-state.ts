import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_SETTINGS, createInitialState } from "@domain/index";
import type {
  Settings,
  StatsSummary,
  TimerSnapshot,
} from "@domain/index";
import type { Bootstrap, PomobarApi, Route } from "@shared/ipc";

export type AppStatus = "loading" | "ready" | "error";

export interface AppStore {
  status: AppStatus;
  error: string | null;
  boot: Bootstrap | null;
  snapshot: TimerSnapshot;
  settings: Settings;
  stats: StatsSummary;
  miniVisible: boolean;
  route: Route;
}

export function initialRoute(): Route {
  const shot = new URLSearchParams(window.location.search).get("shot");
  if (shot === "stats") return "stats";
  if (shot === "settings") return "settings";
  return "timer";
}

export function isMiniView(): boolean {
  return (
    window.location.hash === "#/mini" ||
    new URLSearchParams(window.location.search).get("shot") === "mini"
  );
}

const emptyStats: StatsSummary = {
  todaySessions: 0,
  todayMinutes: 0,
  last7Days: [],
  streakDays: 0,
  totalSessions: 0,
  totalMinutes: 0,
};

function initialStore(): AppStore {
  return {
    status: "loading",
    error: null,
    boot: null,
    snapshot: createInitialState(),
    settings: DEFAULT_SETTINGS,
    stats: emptyStats,
    miniVisible: false,
    route: "timer",
  };
}

export interface AppActions {
  toggle: () => void;
  start: () => void;
  pause: () => void;
  skip: () => void;
  reset: () => void;
  setRoute: (route: Route) => void;
  refreshStats: () => void;
}

export function useAppState(): {
  state: AppStore;
  api: PomobarApi | null;
  actions: AppActions;
  reload: () => void;
} {
  const [state, setState] = useState<AppStore>(initialStore);
  const [attempt, setAttempt] = useState(0);
  const completedRef = useRef(0);

  const refreshStats = useCallback(() => {
    const api = window.pomobar;
    if (api === undefined) return;
    void api
      .stats()
      .then((stats) => setState((prev) => ({ ...prev, stats })))
      .catch((error: unknown) => {
        console.error("[pomobar] stats refresh failed", error);
      });
  }, []);

  useEffect(() => {
    const api = window.pomobar;
    if (api === undefined) {
      setState((prev) => ({
        ...prev,
        status: "error",
        error: "The Pomobar bridge is not available.",
      }));
      return;
    }

    let cancelled = false;
    const unsubscribers: Array<() => void> = [];

    setState((prev) => ({ ...prev, status: "loading", error: null }));

    void api
      .bootstrap()
      .then((boot) => {
        if (cancelled) return;
        completedRef.current = boot.snapshot.completedFocus;

        setState({
          status: "ready",
          error: null,
          boot,
          snapshot: boot.snapshot,
          settings: boot.settings,
          stats: boot.stats,
          miniVisible: false,
          route: initialRoute(),
        });

        unsubscribers.push(
          api.on.timerState((snapshot) => {
            setState((prev) => ({ ...prev, snapshot }));
            if (snapshot.completedFocus !== completedRef.current) {
              completedRef.current = snapshot.completedFocus;
              refreshStats();
            }
          }),
          api.on.settings((settings) => {
            setState((prev) => ({ ...prev, settings }));
          }),
          api.on.navigate((route) => {
            setState((prev) => ({ ...prev, route }));
          }),
          api.on.miniVisibility((miniVisible) => {
            setState((prev) => ({ ...prev, miniVisible }));
          }),
          api.on.stats((stats) => {
            setState((prev) => ({ ...prev, stats }));
          }),
        );
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.error("[pomobar] bootstrap failed", error);
        setState((prev) => ({
          ...prev,
          status: "error",
          error: "Pomobar could not load its timer state.",
        }));
      });

    return () => {
      cancelled = true;
      for (const unsubscribe of unsubscribers) unsubscribe();
    };
  }, [attempt, refreshStats]);

  const runTimer = useCallback(
    (command: (api: PomobarApi) => Promise<TimerSnapshot>) => {
      const api = window.pomobar;
      if (api === undefined) return;
      void command(api)
        .then((snapshot) => {
          setState((prev) => ({ ...prev, snapshot }));
        })
        .catch((error: unknown) => {
          console.error("[pomobar] timer command failed", error);
        });
    },
    [],
  );

  const actions: AppActions = {
    toggle: () => runTimer((api) => api.timer.toggle()),
    start: () => runTimer((api) => api.timer.start()),
    pause: () => runTimer((api) => api.timer.pause()),
    skip: () => runTimer((api) => api.timer.skip()),
    reset: () => runTimer((api) => api.timer.reset()),
    setRoute: (route) => setState((prev) => ({ ...prev, route })),
    refreshStats,
  };

  const reload = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  return {
    state,
    api: typeof window !== "undefined" && window.pomobar !== undefined
      ? window.pomobar
      : null,
    actions,
    reload,
  };
}
