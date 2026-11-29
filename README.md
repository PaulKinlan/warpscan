# WarpScan

A client-side time-warp scanline camera Progressive Web App (PWA) built with Vite. It captures a live camera feed and sweeps a 1-pixel scanline across the viewport, freezing each slice onto a canvas to create time-warp photo effects.

- **Live site:** [http://warpscan.app/](http://warpscan.app/)

## Features

- **Live camera selection:** Lists available `videoinput` devices via `navigator.mediaDevices.enumerateDevices()` and prefers the front-facing camera on mobile devices.
- **Vertical & horizontal scans:** Sweeps left-to-right (`vertical`) or top-to-bottom (`horizontal`), cover-cropping the video stream to match the canvas aspect ratio without distortion (`computeScanSlice`).
- **Start, stop, and save:** Freeze a complete scan and save it as a PNG.
- **Directory persistence:** Uses the File System Access API (`window.showDirectoryPicker()`) stored in IndexedDB (`keyval-store`) to write timestamped `warp-scan-<timestamp>.png` files directly, with an automatic `<a download="warp-scan.png">` fallback.
- **Offline PWA:** Configured with `vite-plugin-pwa` and `src/sw.js`.

## Requirements

- Node.js `>=22`
- npm

## Quick Start

```sh
npm install
npm run dev
```

### Scripts

- `npm run dev` — Start the Vite development server
- `npm run build` — Build the production bundle into `dist/`
- `npm run preview` — Preview the production build locally
- `npm run check` — Syntax-check `src/*.js`, `vite.config.js`, and `tests/*.test.mjs` with `node --check`
- `npm test` — Run the unit test suite (`node --test tests/*.test.mjs`)

## Project Layout

- `index.html` — Viewport canvas, scanline overlay, and camera/direction controls
- `src/app.js` — UI state machine, scan loop, and PNG saving
- `src/camera.js` — `Camera` wrapper around `navigator.mediaDevices`
- `src/scanner.js` — `Scanner` class and `computeScanSlice` cover-crop math
- `src/lib.js` — Minimal IndexedDB key-value helper (`get`, `set`) for saving the chosen directory handle
- `src/sw.js`, `vite.config.js` — Service worker and `VitePWA` manifest/Workbox configuration
- `.github/workflows/vite-gh-pages.yml` — Runs `npm run check && npm test`, builds `dist/`, and deploys to GitHub Pages on pushes to `main`

## License

`ISC` (see `package.json`).
