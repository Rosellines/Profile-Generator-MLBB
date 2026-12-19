/* Generate HTML: turns the live preview card into ONE standalone .html file.
 *
 * Fidelity strategy: instead of re-implementing the effects, the file embeds
 * the card's real DOM (with its inline CSS variables / layer transforms), the
 * complete style.css, and a copy of the preview's pointer-tilt logic. Every
 * image (rank icon, stat icons, banners, avatar frame, hero art) is embedded
 * as a data: URL so the file works offline.
 *
 * The file also exposes a small deterministic hook (window.__seek,
 * window.__setPointer, window.__record) that scripts/render-mp4.mjs uses to
 * render the exact same page frame-by-frame into an MP4.
 */
(() => {
  const $ = (id) => document.getElementById(id);
  let lastHtml = "";
  let lastFocus = null;
  let busy = false;

  const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const kb = (n) => (n / 1024 >= 1024 ? `${(n / 1048576).toFixed(2)} MB` : `${Math.round(n / 1024)} KB`);


  // Width-based @media rules re-flow the card for narrow *app* windows. The
  // standalone file must always use the preview's desktop layout, so they are
  // removed; small screens get a proportional scale instead (see RUNTIME).
  function stripWidthMedia(css) {
    let out = "";
    let i = 0;
    while (i < css.length) {
      const at = css.indexOf("@media", i);
      if (at === -1) { out += css.slice(i); break; }
      out += css.slice(i, at);
      const open = css.indexOf("{", at);
      if (open === -1) { out += css.slice(at); break; }
      const prelude = css.slice(at, open);
      let depth = 1, j = open + 1;
      while (j < css.length && depth > 0) { const ch = css[j++]; if (ch === "{") depth++; else if (ch === "}") depth--; }
      if (!/(?:max|min)-width/i.test(prelude)) out += css.slice(at, j);
      i = j;
    }
    return out;
  }

  // Runs inside the generated file. Kept as a plain string so it is copied
  // verbatim (no build step, no escaping surprises).
  const RUNTIME = `(function(){
  var card=document.getElementById('card');
  if(!card)return;
  var MAX_TILT=8;
  var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  function clamp(v){return Math.min(1,Math.max(0,v));}
  function setPointer(x,y){
    x=clamp(x);y=clamp(y);
    card.classList.add('is-hovering');
    card.style.setProperty('--cursor-x',(x*100)+'%');
    card.style.setProperty('--cursor-y',(y*100)+'%');
    card.style.setProperty('--tilt-x',((0.5-y)*MAX_TILT*2)+'deg');
    card.style.setProperty('--tilt-y',((x-0.5)*MAX_TILT*2)+'deg');
  }
  function resetPointer(){
    card.classList.remove('is-hovering');
    card.style.setProperty('--tilt-x','0deg');
    card.style.setProperty('--tilt-y','0deg');
  }
  card.addEventListener('pointermove',function(e){
    if(reduce)return;
    var b=card.getBoundingClientRect();
    setPointer((e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height);
  });
  card.addEventListener('pointerleave',resetPointer);
  /* The card is laid out at its preview size (500px) and scaled down on small screens. */
  var box=document.getElementById('mlbb-box'),fit=document.getElementById('mlbb-fit');
  function layout(){
    if(!box||!fit)return;
    var pad=parseFloat(getComputedStyle(document.body).paddingLeft)||0;
    var s=Math.min(1,(window.innerWidth-pad*2)/500);
    fit.style.transform=s<1?'scale('+s+')':'none';
    box.style.width=(500*s)+'px';
    box.style.height=(fit.offsetHeight*s)+'px';
  }
  window.addEventListener('resize',layout);
  layout();
  window.__layout=layout;
  /* Deterministic hooks for video rendering (see scripts/render-mp4.mjs). */
  window.__setPointer=setPointer;
  window.__resetPointer=resetPointer;
  window.__record=function(){card.style.transition='none';};
  window.__seek=function(ms){
    document.getAnimations().forEach(function(a){a.pause();a.currentTime=ms;});
  };
})();`;


  // Large raster data URLs (e.g. a 3 MB splash PNG when the resizer is
  // unreachable, or a big user upload) are re-encoded to WebP <=1280px.
  const SHRINK_MIN_CHARS = 400000;
  const SHRINK_MAX_SIDE = 1280;
  const shrinkCache = new Map();
  function shrinkDataUrl(dataUrl) {
    if (shrinkCache.has(dataUrl)) return shrinkCache.get(dataUrl);
    const job = (async () => {
      try {
        const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = dataUrl; });
        const k = Math.min(1, SHRINK_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * k));
        c.height = Math.max(1, Math.round(img.naturalHeight * k));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        const out = c.toDataURL("image/webp", 0.85);
        return out.startsWith("data:image/webp") && out.length < dataUrl.length ? out : dataUrl;
      } catch { return dataUrl; }
    })();
    shrinkCache.set(dataUrl, job);
    return job;
  }

  async function shrinkLargeImages(markup) {
    const re = /data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/=]{400000,}/g;
    const found = [...new Set(markup.match(re) || [])];
    const map = new Map();
    for (const url of found) map.set(url, await shrinkDataUrl(url));
    return markup.replace(re, (m) => map.get(m) || m);
  }

  // A data URL used by several url(...) backgrounds is stored once in a CSS
  // variable and referenced as var(--embed-N) everywhere else.
  function dedupeBackgrounds(markup) {
    const re = /url\((?:&quot;|"|')?(data:[^)"'&]+)(?:&quot;|"|')?\)/g;
    const count = new Map();
    for (const m of markup.matchAll(re)) count.set(m[1], (count.get(m[1]) || 0) + 1);
    const vars = [];
    const names = new Map();
    for (const [url, n] of count) {
      if (n > 1 && url.length > 20000) { names.set(url, `--embed-${vars.length}`); vars.push(`${names.get(url)}:url("${url}")`); }
    }
    if (!vars.length) return { markup, rootCss: "" };
    return {
      markup: markup.replace(re, (m, url) => (names.has(url) ? `var(${names.get(url)})` : m)),
      rootCss: `:root{${vars.join(";")}}`
    };
  }

  async function buildHtml() {
    const card = $("card");
    if (!card) throw new Error("Card preview tidak ditemukan.");
    if (typeof inlineImagesAsDataUrls !== "function" || typeof inlineBackgroundImagesAsDataUrls !== "function") {
      throw new Error("Helper embed gambar belum siap. Reload halaman lalu coba lagi.");
    }

    const cssResponse = await fetch("style.css", { cache: "no-cache" });
    if (!cssResponse.ok) throw new Error(`style.css gagal dimuat (HTTP ${cssResponse.status}).`);
    const css = stripWidthMedia(await cssResponse.text()).replace(/<\/style/gi, "<\\/style");

    // Clone the real card. Animations stay ON; only transient hover state is reset.
    const clone = card.cloneNode(true);
    clone.classList.remove("is-hovering", "exporting");
    ["--tilt-x", "--tilt-y", "--tilt-z"].forEach((v) => clone.style.setProperty(v, "0deg"));
    clone.style.removeProperty("transform");
    clone.style.removeProperty("animation");
    clone.style.removeProperty("transition");
    clone.querySelectorAll("[draggable]").forEach((n) => n.removeAttribute("draggable"));

    await inlineImagesAsDataUrls(clone);
    await inlineBackgroundImagesAsDataUrls(clone);

    let markup = await shrinkLargeImages(clone.outerHTML);
    const deduped = dedupeBackgrounds(markup);
    markup = deduped.markup;
    const remote = (markup.match(/(?:src="|url\(["']?)https?:\/\//gi) || []).length;

    const ign = ($("ign")?.value || "player").trim() || "player";
    const title = `${ign} - MLBB Flex Profile`;
    const pageCss = `
html,body{min-height:100vh;margin:0}
body{display:grid;place-items:center;padding:28px;box-sizing:border-box}
.profile-card{margin:0;width:500px;max-width:none}
#mlbb-box{position:relative}
#mlbb-fit{width:500px;transform-origin:0 0}
/* standalone page: no editor chrome, card keeps its live-preview size */
`;

    const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="Kartu profil Mobile Legends dibuat dengan MLBB Flex Profile Studio.">
<style>${css}</style>
<style>${pageCss}${deduped.rootCss}</style>
</head>
<body>
<div id="mlbb-box"><div id="mlbb-fit">
${markup}
</div></div>
<script>${RUNTIME}</script>
</body>
</html>
`;
    return { html, remote, ign };
  }

  function setStatus(text, isError = false) {
    const el = $("htmlStatus");
    if (!el) return;
    el.textContent = text;
    el.style.color = isError ? "var(--danger)" : "";
  }

  function openModal() {
    const modal = $("htmlModal");
    if (!modal) return;
    lastFocus = document.activeElement;
    modal.classList.remove("hidden");
    modal.setAttribute("aria-hidden", "false");
    modal.querySelector(".modal-panel")?.focus();
  }

  function closeModal() {
    const modal = $("htmlModal");
    if (!modal || modal.classList.contains("hidden")) return;
    modal.classList.add("hidden");
    modal.setAttribute("aria-hidden", "true");
    if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
  }

  async function generate() {
    if (busy) return;
    busy = true;
    const trigger = $("htmlBtn");
    if (trigger) trigger.disabled = true;
    openModal();
    $("htmlCode").value = "";
    setStatus("Membuat HTML, meng-embed gambar…");
    try {
      const { html, remote } = await buildHtml();
      lastHtml = html;
      $("htmlCode").value = html;
      const bytes = new Blob([html]).size;
      setStatus(
        remote
          ? `Selesai (${kb(bytes)}). ${remote} gambar remote gagal di-embed — file masih butuh internet untuk gambar itu.`
          : `Selesai (${kb(bytes)}). Semua gambar sudah ter-embed, file bisa dipakai offline.`
      );
      $("htmlDownload").disabled = false;
      $("htmlCopy").disabled = false;
    } catch (error) {
      lastHtml = "";
      $("htmlDownload").disabled = true;
      $("htmlCopy").disabled = true;
      setStatus(`Gagal: ${error.message || error}`, true);
    } finally {
      busy = false;
      if (trigger) trigger.disabled = false;
    }
  }

  async function copy() {
    if (!lastHtml) return;
    try {
      await navigator.clipboard.writeText(lastHtml);
      setStatus("Kode HTML disalin ke clipboard.");
    } catch {
      const area = $("htmlCode");
      area.focus();
      area.select();
      setStatus("Clipboard diblokir browser. Teks sudah diseleksi, tekan Ctrl+C.");
    }
  }

  function save() {
    if (!lastHtml) return;
    const ign = ($("ign")?.value || "profile").trim().replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "") || "profile";
    const url = URL.createObjectURL(new Blob([lastHtml], { type: "text/html;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `mlbb-flex-${ign}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function init() {
    $("htmlBtn")?.addEventListener("click", generate);
    $("htmlCopy")?.addEventListener("click", copy);
    $("htmlDownload")?.addEventListener("click", save);
    $("htmlClose")?.addEventListener("click", closeModal);
    $("htmlModal")?.addEventListener("click", (e) => { if (e.target === $("htmlModal")) closeModal(); });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeModal();
    });
  }

  window.MLBBHtmlGenerator = { build: buildHtml };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
