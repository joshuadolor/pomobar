import {
  DEFAULT_SETTINGS,
  createInitialState,
  parseYouTubeInput,
  pause,
  reset,
  sanitizeSettings,
  skip,
  start,
  tick,
  toDurations,
  toggle,
} from "@domain/index";
import type {
  CompletedSession,
  Durations,
  Settings,
  TimerSnapshot,
  YouTubeLink,
} from "@domain/index";
import type {
  ClockPort,
  DndPort,
  NotificationPort,
  PlayerPort,
  SessionLog,
  SettingsStore,
  TimerStateStore,
} from "./ports";

export interface TimerServiceDeps {
  clock: ClockPort;
  stateStore: TimerStateStore;
  settingsStore: SettingsStore;
  sessions: SessionLog;
  notifier: NotificationPort;
  player: PlayerPort;
  dnd: DndPort;
  onChange?: (state: TimerSnapshot) => void;
  onCompleted?: (session: CompletedSession, next: TimerSnapshot) => void;
  log?: (message: string) => void;
}

const FOCUS_COMPLETE_TITLE = "Focus session complete";
const BREAK_COMPLETE_TITLE = "Break finished";
const BREAK_COMPLETE_BODY = "Ready for the next focus session.";

export class TimerService {
  private readonly deps: TimerServiceDeps;
  private state: TimerSnapshot;
  private settings: Settings = DEFAULT_SETTINGS;
  private durations: Durations = toDurations(DEFAULT_SETTINGS);
  private dndActive = false;

  constructor(deps: TimerServiceDeps) {
    this.deps = deps;
    this.state = createInitialState(this.durations);
  }

  async hydrate(): Promise<void> {
    const settings = await this.loadSettings();
    this.settings = settings;
    this.durations = toDurations(settings);

    let snapshot: TimerSnapshot | null = null;
    try {
      snapshot = await this.deps.stateStore.load();
    } catch (error) {
      this.log(`state load failed: ${String(error)}`);
      snapshot = null;
    }

    if (snapshot === null) {
      this.state = createInitialState(this.durations);
    } else {
      const now = this.deps.clock.now();
      const expired =
        snapshot.mode === "running" &&
        snapshot.endsAt !== null &&
        now >= snapshot.endsAt;

      if (expired) {
        // Complete at the scheduled boundary, never auto-starting on restore.
        const result = tick(snapshot, snapshot.endsAt ?? now, this.durations, {
          autoStartBreaks: false,
          autoStartFocus: false,
        });
        this.state = result.state;

        if (result.completed !== null) {
          await this.recordCompletion(result.completed, result.state);
        } else if (snapshot.phase !== "focus") {
          this.notifyBreakFinished();
        }
        await this.persist();
      } else {
        // Keep the persisted phase as-is, even if the settings durations now
        // differ. A running/paused phase must not change retroactively.
        this.state = snapshot;
      }
    }

    this.emit();
    this.resumePlaybackForCurrentPhase();
  }

  snapshot(): TimerSnapshot {
    return this.state;
  }

  currentSettings(): Settings {
    return this.settings;
  }

  async updateSettings(next: Settings): Promise<void> {
    const sanitized = sanitizeSettings(next);
    const previousUrl = this.settings.youtubeUrl;
    const previousFocusMs = this.durations.focusMs;

    await this.deps.settingsStore.save(sanitized);

    this.settings = sanitized;
    this.durations = toDurations(sanitized);

    let stateChanged = false;

    if (
      (this.state.mode === "idle" || this.state.mode === "paused") &&
      this.state.phase === "focus" &&
      this.durations.focusMs !== previousFocusMs
    ) {
      if (this.state.mode === "idle") {
        this.state = { ...this.state, remainingMs: this.durations.focusMs };
      } else {
        this.state = {
          ...this.state,
          remainingMs: Math.min(this.state.remainingMs, this.durations.focusMs),
        };
      }
      stateChanged = true;
    }

    if (sanitized.youtubeUrl !== previousUrl && this.state.mode === "running") {
      if (this.state.phase === "focus") {
        this.run(() => this.deps.player.stop(), "player.stop");
        const link = this.link();
        if (link !== null) {
          this.run(() => this.deps.player.play(link), "player.play");
        }
      }
      // A running break only records the new setting, no playback changes.
    }

    if (stateChanged) await this.persist();
    this.emit();
  }

  async start(): Promise<void> {
    this.state = start(this.state, this.deps.clock.now(), this.durations);
    this.applySideEffects(this.state);
    await this.commit();
  }

  async pause(): Promise<void> {
    this.state = pause(this.state, this.deps.clock.now());
    this.applySideEffects(this.state);
    await this.commit();
  }

  async toggle(): Promise<void> {
    this.state = toggle(this.state, this.deps.clock.now(), this.durations);
    this.applySideEffects(this.state);
    await this.commit();
  }

  async skip(): Promise<void> {
    this.state = skip(this.state, this.deps.clock.now(), this.durations, {
      autoStartBreaks: this.settings.autoStartBreaks,
      autoStartFocus: this.settings.autoStartFocus,
    });
    this.applySideEffects(this.state);
    await this.commit();
  }

  async reset(): Promise<void> {
    this.state = reset(this.state, this.durations);
    this.applySideEffects(this.state, { reset: true });
    await this.commit();
  }

  async tick(): Promise<void> {
    const previousPhase = this.state.phase;
    const result = tick(this.state, this.deps.clock.now(), this.durations, {
      autoStartBreaks: this.settings.autoStartBreaks,
      autoStartFocus: this.settings.autoStartFocus,
    });

    this.state = result.state;

    if (!result.changed) return;

    if (result.completed !== null) {
      await this.recordCompletion(result.completed, result.state);
    } else if (previousPhase !== "focus") {
      this.notifyBreakFinished();
    }

    await this.persist();
    this.applySideEffects(result.state);
    this.emit();

    if (result.completed !== null) {
      this.deps.onCompleted?.(result.completed, result.state);
    }
  }

  private async loadSettings(): Promise<Settings> {
    try {
      return sanitizeSettings(await this.deps.settingsStore.load());
    } catch (error) {
      this.log(`settings load failed: ${String(error)}`);
      return DEFAULT_SETTINGS;
    }
  }

  /** Records, notifies and reports a completed session. */
  private async recordCompletion(
    session: CompletedSession,
    next: TimerSnapshot,
  ): Promise<void> {
    try {
      await this.deps.sessions.append(session);
    } catch (error) {
      this.log(`session append failed: ${String(error)}`);
    }

    if (session.phase === "focus") {
      const minutes = Math.max(1, Math.round(session.actualMs / 60_000));
      const breakName = next.phase === "longBreak" ? "long break" : "short break";
      this.notifier({
        title: FOCUS_COMPLETE_TITLE,
        body: `${minutes} min of focus. Time for a ${breakName}.`,
      });
    } else {
      this.notifyBreakFinished();
    }
  }

  private notifyBreakFinished(): void {
    this.notifier({
      title: BREAK_COMPLETE_TITLE,
      body: BREAK_COMPLETE_BODY,
    });
  }

  private notifier(input: { title: string; body: string }): void {
    try {
      this.deps.notifier.notify(input);
    } catch (error) {
      this.log(`notify failed: ${String(error)}`);
    }
  }

  private link(): YouTubeLink | null {
    return parseYouTubeInput(this.settings.youtubeUrl);
  }

  /** Best-effort side effects for the resulting state. Never rejects. */
  private applySideEffects(
    state: TimerSnapshot,
    options: { reset?: boolean } = {},
  ): void {
    if (state.mode === "running" && state.phase === "focus") {
      this.syncDnd(true);
      const link = this.link();
      if (link !== null) {
        this.run(() => this.deps.player.play(link), "player.play");
      }
      return;
    }

    this.syncDnd(false);
    if (options.reset === true) {
      this.run(() => this.deps.player.stop(), "player.stop");
    } else {
      this.run(() => this.deps.player.pause(), "player.pause");
    }
  }

  /**
   * Runs the DND toggle only when its tracked state actually changes. The
   * underlying Shortcut is a toggle, so calling it blindly would switch off a
   * Do Not Disturb the user enabled themselves.
   */
  private syncDnd(active: boolean): void {
    if (active === this.dndActive) return;
    this.dndActive = active;
    this.run(
      () => (active ? this.deps.dnd.enable() : this.deps.dnd.disable()),
      active ? "dnd.enable" : "dnd.disable",
    );
  }

  private resumePlaybackForCurrentPhase(): void {
    if (this.state.mode !== "running") return;

    if (this.state.phase === "focus") {
      this.syncDnd(true);
      const link = this.link();
      if (link !== null) {
        this.run(() => this.deps.player.play(link), "player.play");
      }
    } else {
      // A restored running break has no tracked DND state to undo: the app may
      // have just started, and disabling here would toggle off the user's own
      // Do Not Disturb. Only a running focus enables DND.
      this.run(() => this.deps.player.pause(), "player.pause");
    }
  }

  /** Stops playback and only clears a DND this service enabled itself. */
  shutdown(): void {
    this.run(() => this.deps.player.stop(), "player.stop");
    this.syncDnd(false);
  }

  private run(effect: () => Promise<void> | void, label: string): void {
    try {
      Promise.resolve(effect()).catch((error: unknown) => {
        this.log(`${label} failed: ${String(error)}`);
      });
    } catch (error) {
      this.log(`${label} failed: ${String(error)}`);
    }
  }

  private async persist(): Promise<void> {
    try {
      await this.deps.stateStore.save(this.state);
    } catch (error) {
      this.log(`state save failed: ${String(error)}`);
    }
  }

  private async commit(): Promise<void> {
    await this.persist();
    this.emit();
  }

  private emit(): void {
    this.deps.onChange?.(this.state);
  }

  private log(message: string): void {
    this.deps.log?.(message);
  }
}
