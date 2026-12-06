import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { PomobarApi } from "@shared/ipc";
import "./styles.css";

function formatRemaining(ms: number): string {
  const totalSeconds = Math.ceil(Math.max(0, ms) / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${pad(minutes)}:${pad(seconds)}`;
}

function Placeholder() {
  const [remaining, setRemaining] = useState<string>("--:--");
  const [phase, setPhase] = useState<string>("loading");
  const [error, setError] = useState<boolean>(false);

  useEffect(() => {
    const api: PomobarApi | undefined = window.pomobar;
    if (api === undefined) {
      setPhase("browser preview");
      return;
    }

    let cancelled = false;
    void api
      .bootstrap()
      .then((boot) => {
        if (cancelled) return;
        setPhase(boot.snapshot.phase);
        setRemaining(formatRemaining(boot.snapshot.remainingMs));
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });

    const unsubscribe = api.on.timerState((snapshot) => {
      setPhase(snapshot.phase);
      setRemaining(formatRemaining(snapshot.remainingMs));
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-neutral-950 p-6 text-neutral-100">
      <h1 className="text-lg font-semibold tracking-tight">Pomobar</h1>
      <p className="font-mono text-4xl tabular-nums">{remaining}</p>
      <p className="text-xs uppercase tracking-widest text-neutral-500">
        {error ? "bridge error" : phase}
      </p>
    </main>
  );
}

const rootElement = document.getElementById("root");
if (rootElement !== null) {
  createRoot(rootElement).render(<Placeholder />);
}
