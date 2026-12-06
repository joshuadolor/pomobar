import { createRoot } from "react-dom/client";
import { App } from "./App";
import { isMiniView } from "./lib/app-state";
import "./styles.css";

async function start(): Promise<void> {
  document.documentElement.dataset["view"] = isMiniView() ? "mini" : "app";

  if (import.meta.env.DEV && window.pomobar === undefined) {
    // Screenshot/dev support only: a fake bridge for a plain browser.
    const { createMockApi } = await import("./lib/mock-bridge");
    window.pomobar = createMockApi();
    window.pomobarMock = true;
  }

  const rootElement = document.getElementById("root");
  if (rootElement === null) return;
  createRoot(rootElement).render(<App />);
}

void start();
