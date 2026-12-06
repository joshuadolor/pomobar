import { useMemo, useState } from "react";
import { parseYouTubeInput } from "@domain/index";
import type { PlayerStatus } from "@shared/ipc";
import { useAppState, isMiniView } from "./lib/app-state";
import type { PlayerErrorInfo } from "./lib/player";
import { useYouTubePlayer } from "./lib/use-youtube-player";
import { buildEmbedSrc, shouldActivatePlayer } from "./lib/view";
import { TimerView } from "./views/TimerView";
import { StatsView } from "./views/StatsView";
import { SettingsView } from "./views/SettingsView";
import { MiniView } from "./views/MiniView";

export function App() {
  const { state, api, actions, reload } = useAppState();
  const mini = isMiniView();

  const link = useMemo(
    () => parseYouTubeInput(state.settings.youtubeUrl),
    [state.settings.youtubeUrl],
  );

  const [playerStatus, setPlayerStatus] = useState<PlayerStatus>("idle");
  const [playerError, setPlayerError] = useState<PlayerErrorInfo | null>(null);

  const intent =
    state.snapshot.phase === "focus" &&
    state.snapshot.mode === "running" &&
    link !== null;

  const { mode: playerMode } = useYouTubePlayer({
    videoId: link?.videoId ?? null,
    startSeconds: link?.startSeconds ?? 0,
    intent,
    active: shouldActivatePlayer(mini, state.status),
    onStatus: setPlayerStatus,
    onError: setPlayerError,
  });

  if (mini) {
    if (api === null) return <MiniShell />;
    return <MiniView api={api} snapshot={state.snapshot} onToggle={actions.toggle} />;
  }

  if (state.status === "error" || api === null) {
    return <ErrorView message={state.error} onRetry={reload} />;
  }

  if (state.status === "loading" || state.boot === null) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2">
        <span className="wordmark">Pomobar</span>
        <span className="text-[11px] text-faint">Loading timer…</span>
      </div>
    );
  }

  return (
    <div className="relative h-full">
      {state.route === "timer" ? (
        <TimerView
          api={api}
          snapshot={state.snapshot}
          settings={state.settings}
          stats={state.stats}
          miniVisible={state.miniVisible}
          version={state.boot.version}
          link={link}
          playerStatus={playerStatus}
          playerError={playerError}
          onToggle={actions.toggle}
          onSkip={actions.skip}
          onReset={actions.reset}
          onNavigate={actions.setRoute}
        />
      ) : state.route === "stats" ? (
        <StatsView
          api={api}
          stats={state.stats}
          onBack={() => actions.setRoute("timer")}
        />
      ) : (
        <SettingsView
          api={api}
          settings={state.settings}
          isMac={state.boot.isMac}
          version={state.boot.version}
          onBack={() => actions.setRoute("timer")}
        />
      )}
      {/*
        The player lives above the router on purpose: navigating to Statistics
        or Settings unmounts the view, and an iframe mounted inside it would
        stop focus music mid-session. Mounting both player paths here keeps
        playback alive for the whole window, not just the timer route.
      */}
      {playerMode === "direct" && intent && link !== null ? (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            left: 0,
            bottom: 0,
            width: 1,
            height: 1,
            overflow: "hidden",
            opacity: 0,
            pointerEvents: "none",
          }}
        >
          <iframe
            key={link.videoId}
            title="Focus music"
            src={buildEmbedSrc(link, { autoplay: true, direct: true })}
            allow="autoplay; encrypted-media"
            referrerPolicy="no-referrer"
            tabIndex={-1}
            style={{ width: 1, height: 1, border: 0 }}
          />
        </div>
      ) : null}
      {/* Hidden but never display:none: the IFrame API needs a live container. */}
      <div
        aria-hidden="true"
        style={{
          position: "fixed",
          left: 0,
          bottom: 0,
          width: 1,
          height: 1,
          overflow: "hidden",
          opacity: 0,
          pointerEvents: "none",
        }}
      >
        <div id="yt-player" />
      </div>
    </div>
  );
}

function MiniShell() {
  return (
    <div className="drag flex h-full w-full items-center justify-center rounded-[14px] border border-line bg-elevated">
      <span className="text-[11px] text-muted">Loading…</span>
    </div>
  );
}

function ErrorView({
  message,
  onRetry,
}: {
  message: string | null;
  onRetry: () => void;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center">
      <span className="wordmark">Pomobar</span>
      <p className="text-[12px] leading-relaxed text-muted">
        {message ?? "Pomobar could not load its timer state."}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="h-8 rounded-[10px] border border-line-strong bg-elevated px-3 text-[11px] font-medium text-ink transition-colors duration-200 hover:bg-input"
      >
        Try again
      </button>
    </div>
  );
}
