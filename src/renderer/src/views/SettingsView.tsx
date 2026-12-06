import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Settings } from "@domain/index";
import type { PomobarApi } from "@shared/ipc";
import { ChevronLeftIcon } from "../components/icons";
import { Stepper, Toggle } from "../components/controls";
import {
  INVALID_LINK_MESSAGE,
  validateLinkInput,
  type NumericSettingField,
} from "../lib/view";

interface SettingsViewProps {
  api: PomobarApi;
  settings: Settings;
  isMac: boolean;
  version: string;
  onBack: () => void;
}

interface RowProps {
  label: string;
  description?: string;
  children: ReactNode;
  align?: "center" | "start";
}

function Row({ label, description, children, align = "center" }: RowProps) {
  return (
    <div
      className={`flex gap-3 border-b border-line px-4 py-3 last:border-b-0 ${
        align === "center" ? "items-center justify-between" : "flex-col items-stretch"
      }`}
    >
      <div className="min-w-0">
        <div className="text-[12px] text-ink">{label}</div>
        {description !== undefined ? (
          <p className="mt-0.5 text-[11px] leading-snug text-muted">{description}</p>
        ) : null}
      </div>
      <div className={align === "center" ? "shrink-0" : ""}>{children}</div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-4">
      <h2 className="mb-1.5 px-1 text-[10px] font-medium tracking-[0.12em] text-faint uppercase">
        {title}
      </h2>
      <div className="overflow-hidden rounded-[14px] border border-line bg-elevated">
        {children}
      </div>
    </section>
  );
}

export function SettingsView({
  api,
  settings,
  isMac,
  version,
  onBack,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<Settings>(settings);
  const pending = useRef<Partial<Settings> | null>(null);
  const debounce = useRef<number | undefined>(undefined);
  const hideSaved = useRef<number | undefined>(undefined);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (pending.current === null) setDraft(settings);
  }, [settings]);

  const flush = useCallback(() => {
    const send = pending.current;
    pending.current = null;
    if (send === null) return;
    void api.settings
      .update(send)
      .then(() => {
        setSaved(true);
        if (hideSaved.current !== undefined) window.clearTimeout(hideSaved.current);
        hideSaved.current = window.setTimeout(() => setSaved(false), 1200);
      })
      .catch((error: unknown) => {
        console.error("[pomobar] saving settings failed", error);
      });
  }, [api]);

  const update = useCallback(
    (patch: Partial<Settings>) => {
      setDraft((prev) => ({ ...prev, ...patch }));
      pending.current = { ...(pending.current ?? {}), ...patch };
      if (debounce.current !== undefined) window.clearTimeout(debounce.current);
      debounce.current = window.setTimeout(flush, 350);
    },
    [flush],
  );

  useEffect(
    () => () => {
      if (debounce.current !== undefined) window.clearTimeout(debounce.current);
      if (hideSaved.current !== undefined) window.clearTimeout(hideSaved.current);
      const send = pending.current;
      pending.current = null;
      if (send !== null) {
        void api.settings.update(send).catch(() => undefined);
      }
    },
    [api],
  );

  const numberField = (field: NumericSettingField) => (next: number) => {
    update({ [field]: next } as Partial<Settings>);
  };

  const [linkText, setLinkText] = useState(settings.youtubeUrl);
  const [linkError, setLinkError] = useState<string | null>(null);
  const linkFocused = useRef(false);

  useEffect(() => {
    if (!linkFocused.current) setLinkText(settings.youtubeUrl);
  }, [settings.youtubeUrl]);

  const changeLink = (value: string): void => {
    setLinkText(value);
    if (value.trim() === "") {
      setLinkError(null);
      update({ youtubeUrl: "" });
      return;
    }
    const result = validateLinkInput(value);
    if (!result.ok) {
      setLinkError(result.message);
      return;
    }
    setLinkError(null);
    update({ youtubeUrl: result.link.url });
  };

  const [dndState, setDndState] = useState<"idle" | "running" | "ok" | "fail">(
    "idle",
  );

  const testDnd = (): void => {
    setDndState("running");
    void api.dnd
      .test()
      .then((ok) => setDndState(ok ? "ok" : "fail"))
      .catch(() => setDndState("fail"));
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="drag flex h-12 shrink-0 items-center justify-between pr-5 pl-[64px]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to timer"
            className="no-drag flex h-8 w-8 items-center justify-center rounded-[8px] text-muted transition-colors duration-200 hover:bg-elevated hover:text-ink"
          >
            <ChevronLeftIcon />
          </button>
          <h1 className="text-[13px] font-semibold tracking-[-0.01em]">Settings</h1>
        </div>
        <span
          aria-live="polite"
          className={`text-[11px] text-success transition-opacity duration-200 ${
            saved ? "opacity-100" : "opacity-0"
          }`}
        >
          {saved ? "Saved" : ""}
        </span>
      </header>

      <div className="scroll-area min-h-0 flex-1 overflow-y-auto px-5 pb-6">
        <Card title="Timer">
          <Row label="Focus">
            <Stepper
              field="focusMinutes"
              value={draft.focusMinutes}
              label="Focus minutes"
              onChange={numberField("focusMinutes")}
            />
          </Row>
          <Row label="Short break">
            <Stepper
              field="shortBreakMinutes"
              value={draft.shortBreakMinutes}
              label="Short break minutes"
              onChange={numberField("shortBreakMinutes")}
            />
          </Row>
          <Row label="Long break">
            <Stepper
              field="longBreakMinutes"
              value={draft.longBreakMinutes}
              label="Long break minutes"
              onChange={numberField("longBreakMinutes")}
            />
          </Row>
          <Row label="Long break every" description="Completed focus sessions">
            <Stepper
              field="longBreakEvery"
              value={draft.longBreakEvery}
              label="Long break every"
              onChange={numberField("longBreakEvery")}
            />
          </Row>
          <Row label="Auto-start breaks" description="Begin a break when focus ends">
            <Toggle
              checked={draft.autoStartBreaks}
              label="Auto-start breaks"
              onChange={(next) => update({ autoStartBreaks: next })}
            />
          </Row>
          <Row label="Auto-start focus sessions" description="Begin focus when a break ends">
            <Toggle
              checked={draft.autoStartFocus}
              label="Auto-start focus sessions"
              onChange={(next) => update({ autoStartFocus: next })}
            />
          </Row>
        </Card>

        <Card title="Music">
          <Row
            label="YouTube link"
            description="Plays during focus sessions."
            align="start"
          >
            <input
              type="text"
              value={linkText}
              aria-label="YouTube link"
              aria-invalid={linkError !== null}
              placeholder="https://youtube.com/watch?v=…"
              onFocus={() => {
                linkFocused.current = true;
              }}
              onBlur={() => {
                linkFocused.current = false;
                setLinkText(settings.youtubeUrl);
              }}
              onChange={(event) => changeLink(event.target.value)}
              className={`mt-2 h-8 w-full rounded-[10px] border bg-input px-2.5 text-[12px] text-ink placeholder:text-faint ${
                linkError !== null ? "border-danger" : "border-line"
              }`}
            />
            {linkError !== null ? (
              <p role="alert" className="mt-1.5 text-[11px] text-danger">
                {linkError === INVALID_LINK_MESSAGE
                  ? linkError
                  : "That doesn't look like a YouTube link."}
              </p>
            ) : null}
          </Row>
          <Row label="Play sound on session end">
            <Toggle
              checked={draft.soundEnabled}
              label="Play sound on session end"
              onChange={(next) => update({ soundEnabled: next })}
            />
          </Row>
        </Card>

        {isMac ? (
          <Card title="macOS">
            <Row label="Show countdown in menu bar">
              <Toggle
                checked={draft.showTrayTime}
                label="Show countdown in menu bar"
                onChange={(next) => update({ showTrayTime: next })}
              />
            </Row>
            <Row label="Launch at login">
              <Toggle
                checked={draft.launchAtLogin}
                label="Launch at login"
                onChange={(next) => update({ launchAtLogin: next })}
              />
            </Row>
            <Row
              label="Do Not Disturb Shortcut"
              description="Name of a macOS Shortcut that toggles Do Not Disturb. Pomobar runs it when focus starts and ends."
              align="start"
            >
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="text"
                  value={draft.dndShortcutName}
                  aria-label="Do Not Disturb Shortcut"
                  placeholder="Focus Mode"
                  onChange={(event) =>
                    update({ dndShortcutName: event.target.value })
                  }
                  className="h-8 min-w-0 flex-1 rounded-[10px] border border-line bg-input px-2.5 text-[12px] text-ink placeholder:text-faint"
                />
                <button
                  type="button"
                  disabled={draft.dndShortcutName.trim() === "" || dndState === "running"}
                  onClick={testDnd}
                  className="h-8 shrink-0 rounded-[10px] border border-line-strong bg-elevated px-3 text-[11px] font-medium text-ink transition-colors duration-200 hover:bg-input disabled:opacity-40"
                >
                  {dndState === "running" ? "Testing…" : "Test"}
                </button>
              </div>
              <p aria-live="polite" className="mt-1.5 text-[10px] text-faint">
                {dndState === "ok"
                  ? "Shortcut ran successfully."
                  : dndState === "fail"
                    ? "Shortcut could not be run."
                    : ""}
              </p>
            </Row>
          </Card>
        ) : null}

        <footer className="mt-5 flex items-center justify-between pb-2">
          <button
            type="button"
            onClick={() => api.window.quit()}
            className="text-[12px] text-muted underline-offset-2 transition-colors duration-200 hover:text-danger hover:underline"
          >
            Quit Pomobar
          </button>
          <span className="text-[10px] text-faint">v{version}</span>
        </footer>
      </div>
    </div>
  );
}
