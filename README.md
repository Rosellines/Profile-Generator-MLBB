# MLBB Flex Profile Studio - Redesign

Based on the supplied v21 build. Existing functionality is retained; this revision only adds the requested profile-card redesign.

## Changes
- Rank moved to the upper-right with larger local rank artwork and editable rank points.
- Rank points render as `⭐ <points>` with a subtle glow.
- Avatar, IGN, Player ID, server, gender, region, and bio are grouped in the upper-left.
- Gender dropdown with blue Male / pink Female icon.
- Region/Country dropdown with country flag icon.
- Rank panel beside the hero artwork with animated soft aura.
- Global Ranking label and `No. 1 <selected hero>` are driven by the selected hero.
- Statistics cards now use a premium gradient border.
- Existing hero/skin catalog, crop, effects, 3D tilt, light sweep, thickness, save/load, and PNG export are preserved.

## Generate HTML + MP4 (v4.1)

- **Generate HTML** (top bar): builds one standalone `.html` that embeds the live card DOM, the full `style.css`, every image as a data URL and the same pointer-tilt/hover logic. Same animations: auto look-sway, light sweep, shine, glow drift + diagonal beam, scan, particles, holographic, rank aura. Copy the code or download the file; it works offline. It always uses the desktop card layout and scales down on small screens.
- **MP4**: browsers cannot export the live page to MP4 faithfully, so render it with real Chromium:

```bash
npm i -D playwright && npx playwright install chromium   # once
# ffmpeg must be on PATH
node scripts/render-mp4.mjs mlbb-flex-mikasa.html -o card.mp4 --seconds 8 --fps 30 --width 1080
```

The script pauses every CSS animation at time *t* (`document.getAnimations()`), moves a virtual mouse along a smooth orbit (same code as real hover) and pipes screenshots to ffmpeg (H.264, yuv420p). Options: `--tilt none`, `--pad`, `--chrome PATH`. MP4 has no alpha channel, so the card sits on the app's dark gradient backdrop.
