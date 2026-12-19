import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const script = await readFile(new URL('../script.js', import.meta.url), 'utf8');
const engine = await readFile(new URL('../feature-engine.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('custom artwork is cleared whenever a built-in selection replaces it', () => {
  assert.match(script, /refs\.hero\.addEventListener\("change"[\s\S]*?state\.artworkDataUrl = ""/);
  assert.match(script, /function randomizeProfile\(\)[\s\S]*?state\.artworkDataUrl = ""/);
  assert.match(script, /function applyPreset\(name\)[\s\S]*?state\.artworkDataUrl = ""/);
});

test('saved presets retain media when possible and persist holographic strength', () => {
  assert.match(engine, /F\.makeConfig=\(includeMedia=false\)[\s\S]*holoStrength/);
  assert.match(engine, /savePresetBtn[\s\S]*F\.makeConfig\(true\)/);
  assert.match(engine, /exportPresetBtn[\s\S]*F\.makeConfig\(true\)/);
  assert.match(engine, /F\.applyConfig[\s\S]*p\.engine\?\.holoStrength/);
});

test('animated exports are validated, serialized, and protected from duplicate clicks', () => {
  assert.match(engine, /function animationParams\(\)/);
  assert.match(engine, /let exportBusy = false/);
  assert.match(engine, /buttonIds\.map/);
  assert.match(engine, /clamp\(Number\(\$\('animDuration'\)/);
  assert.match(engine, /clamp\(Number\(\$\('animFps'\)/);
  assert.match(engine, /F\.exportAnimatedGIF=async\(\)=>runExport/);
  assert.match(engine, /async function exportAnimatedWebM/);
});

test('Glow beam selector targets the actual effect layer', () => {
  assert.equal(css.includes('\n.effect-glow .effect-glow{'), false);
  assert.match(css, /\.glow-beam\{/);
  assert.equal(css.includes('.effect-glow::after'), false, 'beam must be a real element: pseudo-elements are not exported');
  assert.match(html, /class="glow-beam"/);
});

test('responsive and reduced-motion hardening is present', () => {
  assert.match(css, /@media \(max-width:980px\) and \(min-width:721px\)/);
  assert.match(css, /\.identity-block\{[\s\S]*padding-right:144px/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)/);
  assert.match(css, /\.profile-card \.glow-beam/);
});

test('modals expose accessible dialog semantics', () => {
  assert.match(html, /id="modal" class="modal hidden" role="dialog" aria-modal="true" aria-hidden="true"/);
  assert.match(html, /id="cropModal" class="modal hidden" role="dialog" aria-modal="true" aria-hidden="true"/);
  assert.match(script, /setupModalAccessibility\(/);
  assert.match(script, /event\.key === "Escape"/);
});

test('image uploads have type, size, and resolution guards', () => {
  assert.match(script, /const MAX_UPLOAD_BYTES = 10 \* 1024 \* 1024/);
  assert.match(script, /MAX_IMAGE_DIMENSION = 12000/);
  assert.match(script, /startsWith\("image\/"\)/);
});

test('Card Rarity and Flex Score are removed from Engine and the card', () => {
  for (const id of ['flexScoreOut', 'flexScoreStage', 'cardRarityPanel', 'cardRarityOut']) assert.equal(html.includes(id), false, id);
  assert.equal(/getFlexScore|F\.cardRarity/.test(engine), false);
  assert.equal(css.includes('.engine-overlay'), false);
});

test('region flags are local SVG files, not emoji', () => {
  assert.match(script, /assets\/flags\/\$\{region\[0\]\.toLowerCase\(\)\}\.svg/);
  assert.equal(/<text[^>]*>\$\{emoji\}/.test(script + engine), false);
  const codes = [...script.matchAll(/\["([A-Z]{2})", "[^"]+", "/g)].map((m) => m[1].toLowerCase());
  assert.ok(codes.length >= 30);
  for (const c of codes) assert.ok(existsSync(new URL(`../assets/flags/${c}.svg`, import.meta.url)), `missing flag ${c}`);
});

test('rarity ignores the catalog placeholder and can be hidden', () => {
  assert.match(script, /function resolveSkinRarity/);
  assert.match(script, /rarityPlaceholders\.includes\(value\) \? value : "None"|!rarityPlaceholders\.includes\(value\)/);
  assert.match(script, /refs\.rarityOut\.hidden = rarityNone/);
});

test('effect "none" is really off and intensity scales effects', () => {
  assert.match(css, /effect-none \.effect-glow[\s\S]*?opacity:0/);
  assert.match(css, /var\(--fx,1\)/);
  assert.match(html, /id="fxIntensity"/);
});

test('GIF/WebM capture real effect frames and refuse a still card', () => {
  assert.match(engine, /async function captureLoop/);
  assert.match(engine, /function poseFx/);
  assert.match(engine, /Belum ada efek aktif/);
  assert.equal(/Math\.sin\(p\*Math\.PI\*2\)\*7/.test(engine), false, 'old wobble export must be gone');
});

test('GIF LZW encoder round-trips through a reference decoder', () => {
  const src = engine.slice(engine.indexOf('function gifLzw('), engine.indexOf('function makePalette('));
  const gifLzw = new Function(src + '; return gifLzw;')();
  const w = 97, h = 61, px = new Uint8Array(w * h); let seed = 7;
  for (let i = 0; i < px.length; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; px[i] = ((i * 5) >> 2 & 255) ^ (seed % 9 === 0 ? seed & 255 : 0); }
  const codes = gifLzw(px, 8);
  // reference decoder
  let pos = 0, size = 9, next = 258; const table = []; const out = [];
  const read = () => { let v = 0; for (let b = 0; b < size; b++, pos++) v |= ((codes[pos >> 3] >> (pos & 7)) & 1) << b; return v; };
  let prev = null;
  for (;;) {
    const c = read();
    if (c === 256) { size = 9; next = 258; table.length = 0; prev = null; continue; }
    if (c === 257) break;
    let entry;
    if (c < 256) entry = [c]; else if (table[c]) entry = table[c]; else entry = [...prev, prev[0]];
    out.push(...entry);
    if (prev) { table[next++] = [...prev, entry[0]]; if (next === (1 << size) && size < 12) size++; }
    prev = entry;
  }
  assert.deepEqual(Uint8Array.from(out), px);
});

test('Glow layer styles never leak onto the root card (root also carries class effect-glow)', () => {
  assert.equal(/(^|\n)\.effect-glow\s*\{/.test(css), false);
  assert.match(css, /\.profile-card > \.effect-glow\{/);
});
