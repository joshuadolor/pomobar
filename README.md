# Pomobar

A macOS menu-bar Pomodoro timer with YouTube focus music. Pick a video, and Pomobar loops it while you focus, then pauses it on your breaks. The timer lives in the menu bar, the panel drops down from the tray icon, and everything stays on your Mac: no account, no sync, no analytics. MIT licensed.

## Screenshot

![Pomobar timer running in dark mode](docs/screenshots/timer.png)

| Light | Statistics |
| --- | --- |
| ![Timer in light mode](docs/screenshots/timer-light.png) | ![Statistics view](docs/screenshots/stats.png) |
| **Settings** | **Mini timer** |
| ![Settings view](docs/screenshots/settings.png) | ![Mini timer window](docs/screenshots/mini.png) |

The optional video panel plays the real YouTube page inline (shown here in a taller window so the whole column fits):

![Timer with the YouTube video panel shown](docs/screenshots/timer-video.png)

## Install (macOS)

1. Open the [latest release](https://github.com/joshuadolor/pomobar/releases/latest).
2. Download `Pomobar-0.2.0-arm64.dmg` for Apple Silicon or `Pomobar-0.2.0-x64.dmg` for Intel, then open the disk image.
3. Drag **Pomobar** into **Applications**.

The app is **ad-hoc signed, not notarized**. There is no Apple Developer certificate behind this build, so macOS Gatekeeper will block the first launch and keep warning on later launches until you clear the quarantine flag. To allow it:

- On macOS 15 Sequoia or later: try to open it once, then go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway**; or
- On macOS 13–14: right-click (or Control-click) **Pomobar** in Applications, choose **Open**, then confirm **Open**; or
- In any version, run `xattr -cr /Applications/Pomobar.app` once in Terminal to clear the quarantine flag.

Ad-hoc signing is what lets Apple Silicon run the app at all; notarization (the part that removes the Gatekeeper warnings) needs a paid Apple Developer account, which this project does not have. Expect Gatekeeper to warn on every fresh download until the app is notarized.

Pomobar requires **macOS 13 Ventura or later**, the minimum for Electron 45.

## Use it

Pomobar runs as a menu-bar app. The countdown appears next to the tray icon (you can turn that off in Settings), and a click on the icon opens the panel. Right-click the tray icon for the menu: start/pause, skip, reset, statistics, settings, the mini timer, and quit.

A cycle is four focus sessions separated by short breaks, followed by a long break. The defaults are 25-minute focus, 5-minute short break, 15-minute long break, and long break every 4 focus sessions; all of them are adjustable. Auto-start of breaks and of the next focus session are separate toggles. A notification marks each transition, and completing a focus session records it for the statistics view.

| Key | Action |
| --- | --- |
| `Space` | Start or pause |
| `S` | Skip the current session |
| `R` | Reset (asks for confirmation) |
| `Esc` | Hide the panel |
| `⌥⌘P` | Show or hide the panel (global, works from any app) |

The mini timer is a small always-on-top window with the countdown and start/pause, useful when the main panel is closed.

## Focus music

Paste any YouTube link (a standard `watch?v=`, a `shorts/` URL or a `youtu.be/` short link) into Settings → Music. Pomobar extracts the video id, shows the title, and loops the video while a focus session runs. Playback pauses on breaks and resumes with the next focus session.

- Playback uses a built-in YouTube browser view: Pomobar opens the real YouTube watch page in the main process, so it works with any public video and is not affected by embed restrictions.
- It needs an internet connection.
- The video panel can be hidden from the Focus music header; audio keeps playing while it is collapsed.
- Some videos require sign-in. Show the panel and sign in once — the session is stored in a dedicated YouTube profile and survives restarts.
- Pomobar does not download video or extract audio.

## Do Not Disturb (optional)

Pomobar can run a macOS Shortcut when a focus session starts and again when it ends. The Shortcut must **toggle** a Focus / Do Not Disturb mode, because Pomobar calls it on both transitions:

1. Open **Shortcuts.app** and create a new shortcut that toggles Do Not Disturb (for example with the **Set Focus** action, set to toggle).
2. Name it something like `Pomobar DND`.
3. In Pomobar, open **Settings → macOS** and enter that name.

Because the Shortcut is a toggle, turning Do Not Disturb on or off manually can leave it out of sync until the next focus transition. The **Test** button in Settings flips it on and then off again, so you can verify the setup.

## Data & privacy

Everything is local, under `~/Library/Application Support/Pomobar/`:

- `settings.json` — durations, music link, toggles.
- `timer-state.json` — the current timer state, used to survive restarts.
- `sessions.jsonl` — one line per completed session, used for statistics.

There are no accounts and no analytics. The only network traffic is the YouTube watch page itself, its thumbnail, and the oEmbed title lookup for the pasted video. The browser view has its own local profile for that YouTube session; nothing is sent anywhere else.

## Build from source

Requires Node 22.12 or newer and npm.

```bash
npm ci
npm run dev        # electron-vite dev server with hot reload
npm test           # vitest
npm run typecheck  # tsc for the node and web projects
npm run build      # electron-vite build into out/
npm run dist:mac   # unsigned DMG (and zip) into release/
```

`npm run dist:mac:arm64` and `npm run dist:mac:x64` build a single architecture. DMGs must be built on macOS; the Build macOS workflow does this in CI. Windows (NSIS) and Linux (AppImage) targets are configured but untested.

## Architecture

```
src/
  domain/       pure timer, settings, statistics and YouTube-URL rules
  application/  use cases and ports (timer service, stats service)
  adapters/     file-backed settings, state, session log, clock
  main/         Electron drivers: tray, windows, IPC, shortcuts, DND, music
  preload/      context-isolated bridge exposed to the renderer
  renderer/     React UI: timer, stats, settings, mini timer
  shared/       IPC channel names and app constants
```

The dependency rule points inward: `domain` knows nothing, `application` depends on `domain` through ports, `adapters` implement those ports, and Electron/React code is at the edge. The main process owns the timer, persists it, and owns the YouTube browser view; the renderer only renders state and reports where the video panel lives.

## Troubleshooting

- **Timer looks wrong after sleep.** The main process reconciles on `powerMonitor` resume and advances to the scheduled boundary, so a timer that should have ended while the Mac slept completes on wake.
- **Music does not start.** Check the link and the network. Pomobar now plays the real YouTube page in a built-in browser view, so embed restrictions no longer apply; if the page needs a sign-in or shows a bot check, open the video panel and complete it once. The **Open in YouTube** fallback is always available in the music card.
- **No notifications.** macOS Focus / Do Not Disturb, or Pomobar's notification permission in System Settings, may be suppressing them.
- **Pomobar does not start at login after moving it.** macOS registers login items by bundle path. Turn "Launch at login" off and on again in Settings after moving Pomobar to `/Applications`.

## License

[MIT](LICENSE) © 2026 Joshua
