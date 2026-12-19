# V4.0.1 UI/UX Hardening Notes

This build keeps the V4.0.1 security boundary and fixes the reviewed UI/UX issues before the next version bump.

- Custom hero artwork is cleared when changing hero, randomizing, or applying a built-in preset, preventing stale artwork from leaking into a new selection.
- Saved/exported presets include local media when storage allows it; quota fallback strips only media and reports that state in the UI.
- Holographic strength is part of the config and engine settings persist immediately on change.
- PNG Ultra, WebP, WebM, and GIF exports share a busy guard so duplicate/concurrent export clicks are blocked; animation duration/FPS are clamped consistently.
- Image uploads validate image MIME type, file size, and decoded dimensions before cropping.
- The diagonal Glow beam now targets the actual effect layer via a pseudo-element instead of an impossible nested selector.
- Tablet topbar wrapping and mobile identity truncation were hardened to avoid common overflow cases.
- Preset/crop modals now expose dialog semantics, support Escape, keep keyboard focus inside the dialog, and restore focus after close.
- Reduced-motion rules now cover the engine effects and transition animations.
- The Node static server remains localhost-by-default, uses an explicit public surface, rejects symlink escapes, and does not expose arbitrary working-directory files.

No package dependencies were added.

# Audit & Asset Optimization (v4.0.2)

- Local assets: 21.2 MB -> 3.1 MB. Rank icons (1.3-1.5 MB PNG, ~900x1000) -> 480px-tall WebP (~45 KB). Achievement icons -> 128px WebP (~8 KB). Footer banners -> 640px WebP. 187 avatar frames -> WebP.
- Remote skin splash art (2-3 MB PNG from raw.githubusercontent.com) now goes through an image resizer (wsrv.nl, 960px WebP) with automatic fallback to the original URL.
- `scripts/sync-assets.mjs` downloads resized WebP instead of full PNGs.
- Bug fix: `assets/rank/Legends.png` was referenced with a capital L but the file is `legends.png` (404 on Linux/Vercel).
- Removed junk: `node` (accidentally committed process list), unused `mlbb-flex-story.png` (2.1 MB) and `border-frame.png`.
- CSP (vercel.json + server.mjs) allows `https://wsrv.nl`; service worker cache bumped and also caches resized art.
- index.html: description/theme-color meta, preconnect hints, explicit width/height + lazy/async decoding on images (less layout shift).
- Added `.gitignore`.

# v4.1 - Generate HTML + MP4 renderer

- New `html-generator.js` (button "Generate HTML") and `scripts/render-mp4.mjs`.
- Verified in headless Chromium: transform and 6 running animations are identical to the live card at the same time; flat-card pixel comparison after 1px alignment: 1.5% pixels differ (WebP re-encode of the splash art). Hover math checked (pointer at 85%/20% -> tilt 5.6deg/4.8deg).
- Embedded images >~300 KB are re-encoded to WebP (max 1280px) and repeated backgrounds are stored once (CSS variable): 10.5 MB -> ~560 KB.

## Known issues found in the audit (not changed)
- `.rank-label` has `text-shadow:0 0 12px currentColor,0 0 px currentColor` (invalid `0 0 px`), so the whole declaration is dropped.
- `.holo-overlay` uses `translateX(var(--anim-shift))` but no code ever sets `--anim-shift`; the holographic layer is static. `.holo-on::before{opacity:.18}` is overridden by the sweep animation (dead rule).
- Export WebM/GIF only wobble a static PNG snapshot (sin() translate/scale); they do not record the real effects. Use the HTML + MP4 route for real motion.
- Live tilt ignores `prefers-reduced-motion` (CSS animations stop, JS tilt does not); `pointerleave` does not reset `--cursor-x/y`.
- Width media queries re-flow the card in the live app, so the preview differs between desktop and phone windows.

# v4.2 - UI/UX audit fixes

- **Engine**: removed the Card Rarity and Flex Score cards (panel + the overlay on the card + `getFlexScore`/`cardRarity` + config fields). Skin DNA stays.
- **Rarity**: the live catalog only ships `Basic`/`Rare` placeholders, so the dropdown showed wrong tiers. Now defaults to "Tanpa label" (chip hidden) unless the skin has a real tier; the Rarity Color picker auto-follows the chosen tier (it was silently overridden by the engine before); the tier is a bordered chip on the card.
- **Region flag**: emoji flags (blank "ID/US" letters on Windows) replaced by 38 local SVGs in `assets/flags/` (flag-icons, MIT). Select labels are plain text.
- **Glow (real bug)**: in Glow mode the root card also gets class `effect-glow`, so the glow-layer CSS (opacity, blend, position:absolute) was applied to the whole card. Selectors are now scoped to the child layer. The diagonal beam is a real element (`.glow-beam`), so it is exported. "None" is now really off (was 12% glow), added Intensity slider, Holographic moved next to Effects and now actually animates, particles are 3 drifting layers.
- **GIF (real bug)**: the bundled GIF encoder wrote streams no decoder could read (LZW code-size bump one step late). Rewritten and covered by a decoder round-trip test. Palette is median-cut instead of a 3-bit histogram. GIF and WebM now capture the real effect frames (loop is seamless), not a wobbling still. Refuses to export when no effect is active.
- Sidebar tabs: 5 tabs no longer clip "Engine". Preview is sticky on desktop so it stays visible while scrolling long panels.
- Service worker cache bumped to v4-3.

## Still open (found in audit, not changed)
- "MAIN HERO" label overlaps the "No. 1 <hero>" line under the artwork.
- On phones the preview sits below the whole control panel.
- Live tilt ignores `prefers-reduced-motion`.
