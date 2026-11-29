import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, test } from "node:test";
import { promisify } from "node:util";
import { Camera } from "../src/camera.js";
import { get, set } from "../src/lib.js";
import { computeScanSlice, Scanner } from "../src/scanner.js";

const execFileAsync = promisify(execFile);
const REPO_ROOT = new URL("..", import.meta.url).pathname;

describe("computeScanSlice & Scanner", () => {
  test("computeScanSlice returns null for uninitialized zero dimensions", () => {
    assert.equal(
      computeScanSlice({
        videoWidth: 0,
        videoHeight: 1080,
        canvasWidth: 400,
        canvasHeight: 800,
      }),
      null,
    );
    assert.equal(
      computeScanSlice({
        videoWidth: 1920,
        videoHeight: 1080,
        canvasWidth: 0,
        canvasHeight: 800,
      }),
      null,
    );
  });

  test("cover-crops wider video (1920x1080) onto portrait canvas (400x800) in vertical and horizontal modes", () => {
    // scale = 800 / 1080; drawWidth = 1920 * scale = 1422.222...; offsetX = (drawWidth - 400) / 2
    const scale = 800 / 1080;
    const expectedOffsetX = (1920 * scale - 400) / 2;

    const vSlice = computeScanSlice({
      videoWidth: 1920,
      videoHeight: 1080,
      canvasWidth: 400,
      canvasHeight: 800,
      direction: "vertical",
      scanPosition: 100,
    });
    assert.ok(Math.abs(vSlice.sx - (expectedOffsetX + 100) / scale) < 1e-6);
    assert.equal(vSlice.sy, 0);
    assert.ok(Math.abs(vSlice.sWidth - 1 / scale) < 1e-6);
    assert.ok(Math.abs(vSlice.sHeight - 1080) < 1e-6);
    assert.equal(vSlice.dx, 100);
    assert.equal(vSlice.dy, 0);
    assert.equal(vSlice.dWidth, 1);
    assert.equal(vSlice.dHeight, 800);
    assert.equal(vSlice.lineStyle.left, "100px");

    const hSlice = computeScanSlice({
      videoWidth: 1920,
      videoHeight: 1080,
      canvasWidth: 400,
      canvasHeight: 800,
      direction: "horizontal",
      scanPosition: 50,
    });
    assert.ok(Math.abs(hSlice.sx - expectedOffsetX / scale) < 1e-6);
    assert.ok(Math.abs(hSlice.sy - 50 / scale) < 1e-6);
    assert.ok(Math.abs(hSlice.sWidth - 400 / scale) < 1e-6);
    assert.ok(Math.abs(hSlice.sHeight - 1 / scale) < 1e-6);
    assert.equal(hSlice.dx, 0);
    assert.equal(hSlice.dy, 50);
    assert.equal(hSlice.dWidth, 400);
    assert.equal(hSlice.dHeight, 1);
    assert.equal(hSlice.lineStyle.top, "50px");
  });

  test("cover-crops taller video (1080x1920) onto landscape canvas (800x400) without vertical distortion", () => {
    const scale = 800 / 1080;
    const expectedOffsetY = (1920 * scale - 400) / 2;

    const vSlice = computeScanSlice({
      videoWidth: 1080,
      videoHeight: 1920,
      canvasWidth: 800,
      canvasHeight: 400,
      direction: "vertical",
      scanPosition: 20,
    });
    assert.ok(Math.abs(vSlice.sx - 20 / scale) < 1e-6);
    assert.ok(Math.abs(vSlice.sy - expectedOffsetY / scale) < 1e-6);
    assert.ok(Math.abs(vSlice.sHeight - 400 / scale) < 1e-6);
    assert.ok(vSlice.sy > 0);
    assert.ok(vSlice.sy + vSlice.sHeight <= 1920 + 1e-6);
  });

  test("Scanner advances slice-by-slice, stops at canvas limit, skips paused/zero frames, and resets cleanly", () => {
    const drawCalls = [];
    const clearCalls = [];
    const video = {
      videoWidth: 0,
      videoHeight: 0,
      paused: false,
      ended: false,
      played: false,
      play() {
        this.played = true;
      },
    };
    const canvas = {
      width: 4,
      height: 3,
      getContext() {
        return {
          drawImage(...args) {
            drawCalls.push(args);
          },
          clearRect(...args) {
            clearCalls.push(args);
          },
        };
      },
    };
    const line = { style: {} };
    const scanner = new Scanner(video, canvas, line);

    scanner.start("vertical", { width: 4, height: 3 });
    assert.equal(video.played, true);
    assert.equal(scanner.isScanning, true);

    // Zero video dimensions must not draw NaN slices or advance scanPosition
    scanner.scan();
    assert.equal(drawCalls.length, 0);
    assert.equal(scanner.scanPosition, 0);

    // Provide real video dimensions and scan to completion
    video.videoWidth = 8;
    video.videoHeight = 6;
    while (scanner.isScanning) {
      scanner.scan();
    }
    assert.equal(drawCalls.length, 4);
    assert.equal(scanner.scanPosition, 4);
    assert.equal(scanner.isScanning, false);
    assert.equal(line.style.left, "3px");

    // Switching direction resets scanPosition and clears canvas
    scanner.setDirection("horizontal");
    assert.equal(scanner.scanPosition, 0);
    assert.ok(clearCalls.length >= 2);

    // Paused video does not advance
    scanner.start("horizontal", { width: 4, height: 2 });
    video.paused = true;
    scanner.scan();
    assert.equal(scanner.scanPosition, 0);

    video.paused = false;
    scanner.scan();
    scanner.scan();
    assert.equal(scanner.isScanning, false);
    assert.equal(line.style.top, "1px");
  });
});

describe("Camera", () => {
  test("populateCameraList filters videoinput devices and selects front camera on mobile", async () => {
    const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const prevDocument = Object.getOwnPropertyDescriptor(globalThis, "document");

    const options = [];
    const cameraSelect = {
      value: "",
      get length() {
        return options.length;
      },
      appendChild(opt) {
        options.push(opt);
      },
    };
    const tracks = [{ stopped: false, stop() { this.stopped = true; } }];
    let requestedConstraints = null;

    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        userAgent: "Mozilla/5.0 (Linux; Android 14)",
        mediaDevices: {
          async enumerateDevices() {
            return [
              { kind: "audioinput", deviceId: "mic-1", label: "Mic" },
              { kind: "videoinput", deviceId: "cam-back", label: "" },
              { kind: "videoinput", deviceId: "cam-front", label: "Front Camera" },
            ];
          },
          async getUserMedia(constraints) {
            requestedConstraints = constraints;
            return { getTracks: () => tracks };
          },
        },
      },
    });
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: {
        createElement(tag) {
          assert.equal(tag, "option");
          return { value: "", text: "" };
        },
      },
    });

    try {
      const video = { srcObject: null };
      const camera = new Camera(video, cameraSelect);
      await camera.populateCameraList();

      assert.equal(options.length, 2);
      assert.deepEqual(options[0], { value: "cam-back", text: "Camera 1" });
      assert.deepEqual(options[1], { value: "cam-front", text: "Front Camera" });
      assert.equal(cameraSelect.value, "cam-front");

      await camera.start("cam-front");
      assert.deepEqual(requestedConstraints.video.deviceId, { exact: "cam-front" });
      assert.ok(video.srcObject);

      camera.stop();
      assert.equal(tracks[0].stopped, true);
      assert.equal(video.srcObject, null);
      assert.equal(camera.stream, null);
    } finally {
      if (prevNavigator) Object.defineProperty(globalThis, "navigator", prevNavigator);
      else delete globalThis.navigator;
      if (prevDocument) Object.defineProperty(globalThis, "document", prevDocument);
      else delete globalThis.document;
    }
  });
});

describe("src/lib.js IndexedDB keyval helpers", () => {
  test("set and get round-trip values through indexedDB keyval-store", async () => {
    const prevIDB = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
    const stores = new Map();

    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      value: {
        open(name) {
          const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null };
          queueMicrotask(() => {
            const db = {
              createObjectStore(storeName) {
                if (!stores.has(storeName)) stores.set(storeName, new Map());
              },
              transaction(storeName) {
                return {
                  objectStore(n) {
                    const map = stores.get(n ?? storeName);
                    return {
                      get(k) {
                        const r = { result: undefined, onsuccess: null, onerror: null };
                        queueMicrotask(() => {
                          r.result = map.get(k);
                          r.onsuccess?.();
                        });
                        return r;
                      },
                      put(v, k) {
                        const r = { result: k, onsuccess: null, onerror: null };
                        queueMicrotask(() => {
                          map.set(k, v);
                          r.onsuccess?.();
                        });
                        return r;
                      },
                    };
                  },
                };
              },
            };
            req.result = db;
            if (!stores.has("keyval")) req.onupgradeneeded?.();
            req.onsuccess?.();
          });
          return req;
        },
      },
    });

    try {
      assert.equal(await get("missing"), undefined);
      await set("dirHandle", { name: "Pictures" });
      assert.deepEqual(await get("dirHandle"), { name: "Pictures" });
    } finally {
      if (prevIDB) Object.defineProperty(globalThis, "indexedDB", prevIDB);
      else delete globalThis.indexedDB;
    }
  });
});

describe("production Vite + PWA build output", () => {
  test("emits index.html, valid manifest.webmanifest, service worker, and bundled assets", async () => {
    const distDir = join(REPO_ROOT, "dist");
    const manifestPath = join(distDir, "manifest.webmanifest");
    const needsBuild = await access(manifestPath).then(() => false, () => true);
    if (needsBuild) {
      await execFileAsync("npm", ["run", "build"], { cwd: REPO_ROOT });
    }

    const html = await readFile(join(distDir, "index.html"), "utf8");
    assert.match(html, /Warp Scan/);
    assert.match(html, /registerSW\.js/);

    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    assert.equal(manifest.name, "WarpScan");
    assert.equal(manifest.display, "standalone");
    assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);

    await access(join(distDir, "sw.js"));
    const assets = await readdir(join(distDir, "assets"));
    assert.ok(assets.some((f) => f.endsWith(".js")));
    assert.ok(assets.some((f) => f.endsWith(".css")));
  });
});
