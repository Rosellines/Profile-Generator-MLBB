import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const gen = await readFile(new URL('../html-generator.js', import.meta.url), 'utf8');
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const mp4 = await readFile(new URL('../scripts/render-mp4.mjs', import.meta.url), 'utf8');
const server = await readFile(new URL('../server.mjs', import.meta.url), 'utf8');

test('Generate HTML button, dialog and script are wired into the page', () => {
  assert.match(html, /id="htmlBtn"/);
  assert.match(html, /id="htmlModal" class="modal hidden" role="dialog" aria-modal="true" aria-hidden="true"/);
  assert.match(html, /<script src="html-generator\.js"><\/script>/);
  assert.match(server, /"html-generator\.js"/);
});

test('generated file embeds the real card, full CSS and the hover runtime', () => {
  assert.match(gen, /card\.cloneNode\(true\)/);
  assert.match(gen, /fetch\("style\.css"/);
  assert.match(gen, /inlineBackgroundImagesAsDataUrls\(clone\)/);
  assert.match(gen, /MAX_TILT=8/);
  assert.match(gen, /pointermove/);
  assert.match(gen, /window\.__seek=/);
});

test('standalone layout does not depend on the window width', () => {
  assert.match(gen, /function stripWidthMedia/);
  assert.match(gen, /\(\?:max\|min\)-width/);
});

test('MP4 renderer drives animations deterministically and encodes H.264', () => {
  assert.match(mp4, /__seek/);
  assert.match(mp4, /libx264/);
  assert.match(mp4, /yuv420p/);
});
