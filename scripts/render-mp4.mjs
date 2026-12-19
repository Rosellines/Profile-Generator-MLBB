#!/usr/bin/env node
/* Render a file made by "Generate HTML" into an MP4.
 *
 * Why this is exact: the HTML is loaded in real Chromium (the same engine as
 * the live preview). For every frame the script pauses ALL CSS animations at
 * time t (Web Animations API: document.getAnimations()), moves the virtual
 * pointer along a smooth path (same code path as real mouse hover), takes a
 * screenshot, and pipes it into ffmpeg (H.264, yuv420p). Because time is
 * driven by the script, the result does not depend on machine speed.
 *
 * Requirements (not part of the app, only for this script):
 *   npm i -D playwright && npx playwright install chromium
 *   ffmpeg on PATH
 *
 * Usage:
 *   node scripts/render-mp4.mjs card.html -o card.mp4 --seconds 8 --fps 30 --width 1080
 *
 * Options:
 *   -o, --out        output file (default: <input>.mp4)
 *   --seconds N      duration, 1-60 (default 8)
 *   --fps N          frames per second, 10-60 (default 30)
 *   --width N        output width in px, 320-2160 (default 1080)
 *   --pad N          px of backdrop around the card so tilt is not clipped (default 48)
 *   --tilt MODE      orbit (default: virtual mouse orbits the card) | none
 *   --chrome PATH    use a specific Chromium/Chrome binary (or env CHROME_PATH)
 */
import { spawn } from "node:child_process";
import { resolve, basename, extname, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";

function parseArgs(argv) {
  const opts = { seconds: 8, fps: 30, width: 1080, pad: 48, tilt: "orbit", out: "", chrome: process.env.CHROME_PATH || "", input: "" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === "-o" || a === "--out") opts.out = next();
    else if (a === "--seconds") opts.seconds = Number(next());
    else if (a === "--fps") opts.fps = Number(next());
    else if (a === "--width") opts.width = Number(next());
    else if (a === "--pad") opts.pad = Number(next());
    else if (a === "--tilt") opts.tilt = next();
    else if (a === "--chrome") opts.chrome = next();
    else if (a === "-h" || a === "--help") opts.help = true;
    else if (!a.startsWith("-") && !opts.input) opts.input = a;
    else throw new Error(`Unknown option: ${a}`);
  }
  return opts;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

async function loadPlaywright() {
  for (const name of ["playwright", "playwright-core"]) {
    try { return await import(name); } catch { /* try next */ }
  }
  throw new Error("Playwright tidak ditemukan. Jalankan: npm i -D playwright && npx playwright install chromium");
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.input) {
    console.log("Usage: node scripts/render-mp4.mjs card.html [-o card.mp4] [--seconds 8] [--fps 30] [--width 1080] [--pad 48] [--tilt orbit|none] [--chrome PATH]");
    process.exit(opts.help ? 0 : 1);
  }
  opts.seconds = clamp(opts.seconds || 8, 1, 60);
  opts.fps = clamp(Math.round(opts.fps || 30), 10, 60);
  opts.width = clamp(Math.round(opts.width || 1080), 320, 2160);
  opts.pad = clamp(Math.round(Number.isFinite(opts.pad) ? opts.pad : 48), 0, 200);
  if (!["orbit", "none"].includes(opts.tilt)) throw new Error("--tilt harus orbit atau none");

  const input = resolve(opts.input);
  if (!existsSync(input)) throw new Error(`File tidak ada: ${input}`);
  const out = resolve(opts.out || join(dirname(input), `${basename(input, extname(input))}.mp4`));

  const pw = await loadPlaywright();
  const chromium = (pw.chromium || pw.default?.chromium);
  const browser = await chromium.launch(opts.chrome ? { executablePath: opts.chrome } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 1400 }, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(input).href, { waitUntil: "load" });
    await page.evaluate(() => document.fonts?.ready);

    const hasHooks = await page.evaluate(() => typeof window.__seek === "function" && typeof window.__setPointer === "function");
    if (!hasHooks) throw new Error("File ini bukan hasil 'Generate HTML' (hook __seek tidak ada).");

    // Measure the untilted card, then size the viewport to card + padding.
    const box = await page.evaluate(() => {
      document.body.style.padding = "0";
      window.__layout?.();
      const r = document.getElementById("card").getBoundingClientRect();
      return { w: r.width, h: r.height };
    });
    const vw = Math.ceil(box.w) + opts.pad * 2;
    const vh = Math.ceil(box.h) + opts.pad * 2;
    const scale = opts.width / vw;
    await page.close();

    const page2 = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: scale });
    await page2.goto(pathToFileURL(input).href, { waitUntil: "load" });
    await page2.evaluate(() => {
      document.body.style.padding = "0";
      document.body.style.minHeight = "100vh";
      window.__layout?.();
      window.__record();
    });

    const total = Math.round(opts.seconds * opts.fps);
    const ff = spawn("ffmpeg", [
      "-y", "-loglevel", "error",
      "-f", "image2pipe", "-framerate", String(opts.fps), "-i", "-",
      "-vf", `scale=${opts.width}:-2:flags=lanczos,format=yuv420p`,
      "-c:v", "libx264", "-preset", "slow", "-crf", "16",
      "-movflags", "+faststart", out
    ], { stdio: ["pipe", "inherit", "inherit"] });
    const ffDone = new Promise((res, rej) => {
      ff.on("error", (e) => rej(new Error(e.code === "ENOENT" ? "ffmpeg tidak ditemukan di PATH." : e.message)));
      ff.on("close", (code) => (code === 0 ? res() : rej(new Error(`ffmpeg exit ${code}`))));
    });

    for (let i = 0; i < total; i++) {
      const t = i / opts.fps;
      const phase = (t / opts.seconds) * Math.PI * 2;
      // Smooth Lissajous path; ends where it starts so the tilt loops.
      const px = opts.tilt === "orbit" ? 0.5 + 0.42 * Math.sin(phase) : null;
      const py = opts.tilt === "orbit" ? 0.5 + 0.36 * Math.sin(phase * 2 + Math.PI / 2) : null;
      await page2.evaluate(([ms, x, y]) => {
        if (x === null) window.__resetPointer(); else window.__setPointer(x, y);
        window.__seek(ms);
        return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }, [t * 1000, px, py]);
      const png = await page2.screenshot({ type: "png" });
      if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once("drain", r));
      if (i % 30 === 0) process.stdout.write(`\rframe ${i + 1}/${total}`);
    }
    ff.stdin.end();
    await ffDone;
    process.stdout.write(`\rframe ${total}/${total}\nDone: ${out}\n`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(`\nError: ${error.message}`);
  process.exit(1);
});
