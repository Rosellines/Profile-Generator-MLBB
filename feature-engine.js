/* MLBB Flex Profile Studio V4 — feature engine.  All features degrade gracefully. */
(() => {
  const F = window.MLBBFlexEngine = {};
  const $ = (id) => document.getElementById(id);
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const safeText = (v, max = 160) => String(v ?? '').slice(0, max);
  const hex = (v, fallback = '#8eb7ff') => /^#[0-9a-f]{6}$/i.test(String(v)) ? String(v) : fallback;
  const storageKey = 'mlbb-flex:presets:v1';
  const settingsKey = 'mlbb-flex:engine-settings:v1';
  const accentKey = 'mlbb-flex:auto-accent:v1';
  const rarityMap = {
    Basic: { score: 10, color: '#9aa5b1', label: 'BASIC' },
    Elite: { score: 22, color: '#67d7ff', label: 'ELITE' },
    Rare: { score: 34, color: '#77a7ff', label: 'RARE' },
    Special: { score: 48, color: '#74f0b3', label: 'SPECIAL' },
    Epic: { score: 62, color: '#c38cff', label: 'EPIC' },
    Collector: { score: 78, color: '#ffb65c', label: 'COLLECTOR' },
    Legend: { score: 90, color: '#f6d66d', label: 'LEGEND' },
    Mythic: { score: 100, color: '#ff79d2', label: 'MYTHIC' }
  };
  const rankMap = {
    EPIC: 25, LEGENDS: 45, MYTHICAL: 60, 'MYTHICAL HONOR': 72, 'MYTHICAL GLORY': 84, 'MYTHICAL IMMORTAL': 100,
    MYTHIC: 60, 'MYTHIC HONOR': 72, 'MYTHIC GLORY': 84
  };
  const savedPresets = () => {
    try { const v = JSON.parse(localStorage.getItem(storageKey) || '[]'); return Array.isArray(v) ? v.slice(0, 30) : []; } catch { return []; }
  };
  const savePresets = (items) => {
    const list = items.slice(0, 30);
    try { localStorage.setItem(storageKey, JSON.stringify(list)); return {saved:list, media:true}; } catch {}
    // localStorage is small; preserve the preset itself even when embedded media
    // would exceed the browser quota. Strip only embedded media as a fallback.
    const compact = list.map(p => ({...p, config:{...p.config, avatarDataUrl:'', artworkDataUrl:''}}));
    try { localStorage.setItem(storageKey, JSON.stringify(compact)); return {saved:compact, media:false}; } catch {}
    // Last resort: keep the newest presets until the browser accepts the payload.
    for(let n=Math.min(10,list.length); n>0; n--){
      const tail=compact.slice(0,n);
      try { localStorage.setItem(storageKey, JSON.stringify(tail)); return {saved:tail, media:false}; } catch {}
    }
    return {saved:[], media:false};
  };

  function getStats() {
    const n = id => Number($(id)?.value || 0);
    return { wr: clamp(n('wr'), 0, 100), matches: clamp(n('matches'), 0, 999999), mvp: clamp(n('mvp'), 0, 999999), savage: clamp(n('savage'), 0, 99999), legendary: clamp(n('legendary'), 0, 999999), emblemLevel: clamp(n('emblemLevel'), 0, 100) };
  }

  function skinDNA() {
    const skin = typeof getSkin === 'function' ? getSkin() : {};
    const style = String(skin?.style || '');
    const colors = [...new Set(style.match(/#[0-9a-f]{6}/gi) || [])].slice(0, 4);
    const c1 = hex($('skinColor1')?.value, colors[0] || '#8e7dff');
    const c2 = hex($('skinColor2')?.value, colors[1] || '#ffffff');
    const rarity = $('rarity')?.value || skin?.rarity || 'Rare';
    const r = rarityMap[rarity] || { score: 20, color: '#9aa5b1', label: 'NONE' };
    let h = 0, s = 0, l = 0;
    const rgb = (x) => { const n=parseInt(x.slice(1),16); return [(n>>16)&255,(n>>8)&255,n&255].map(v=>v/255); };
    const [a,b,c] = rgb(c1); const mx=Math.max(a,b,c), mn=Math.min(a,b,c), d=mx-mn; l=(mx+mn)/2; s=d===0?0:d/(1-Math.abs(2*l-1));
    if(d){if(mx===a)h=((b-c)/d)%6;else if(mx===b)h=(c-a)/d+2;else h=(a-b)/d+4;h=Math.round(h*60);if(h<0)h+=360;}
    const traits = [h < 45 || h >= 320 ? 'FIRE' : h < 160 ? 'NATURE' : h < 255 ? 'ARCANE' : 'VOID', s > .72 ? 'HIGH SATURATION' : s > .4 ? 'BALANCED' : 'MUTED', l > .68 ? 'LUMINOUS' : l < .28 ? 'DARKCORE' : 'CONTRAST'];
    return { hue:h, saturation:Math.round(s*100), lightness:Math.round(l*100), colors:[c1,c2], rarity:r.label, traits, dna:`${h.toString(36).toUpperCase()}-${Math.round(s*99).toString(36).toUpperCase()}-${Math.round(l*99).toString(36).toUpperCase()}-${r.label.slice(0,3)}` };
  }
  F.skinDNA = skinDNA;

  async function extractColors(url) {
    if (!url) return null;
    try {
      const img = new Image(); img.crossOrigin='anonymous'; img.src=url;
      await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;});
      const c=document.createElement('canvas'); c.width=32;c.height=32; const x=c.getContext('2d',{willReadFrequently:true}); x.drawImage(img,0,0,32,32);
      const data=x.getImageData(0,0,32,32).data; const bins=new Map();
      for(let i=0;i<data.length;i+=4){const a=data[i+3];if(a<100)continue;const r=data[i]>>4,g=data[i+1]>>4,b=data[i+2]>>4,key=`${r}${g}${b}`;bins.set(key,(bins.get(key)||0)+1);}
      const top=[...bins.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([k])=>`#${k[0]}${k[0]}${k[1]}${k[1]}${k[2]}${k[2]}`);
      return top.length?top:null;
    } catch { return null; }
  }
  F.autoSkinColor = async () => {
    const img = $('heroArt'); const style = getComputedStyle(img).backgroundImage; const match = style.match(/url\(["']?(.*?)["']?\)/i);
    const colors = await extractColors(match?.[1]); const dna = skinDNA(); const picked = colors || dna.colors;
    if (picked?.[0] && $('skinColor1')) $('skinColor1').value = picked[0];
    if (picked?.[1] && $('skinColor2')) $('skinColor2').value = picked[1];
    if (typeof render === 'function') render();
    return picked;
  };

  F.autoAccent = async () => {
    const img = $('heroArt');
    const style = getComputedStyle(img).backgroundImage;
    const match = style.match(/url\(["']?(.*?)["']?\)/i);
    const colors = await extractColors(match?.[1]);
    const dna = skinDNA();
    const chosen = colors?.[0] || dna.colors[0] || '#8eb7ff';
    if($('accent')) $('accent').value=chosen;
    if(typeof render==='function') render();
    try { localStorage.setItem(accentKey, chosen); } catch {}
    return chosen;
  };


  function applyRarityVisuals() {
    const card=$('card'); if(!card)return;
    const dna=skinDNA(); const out=$('skinDnaOut'); if(out)out.textContent=dna.dna;
    const traits=$('skinTraitsOut'); if(traits)traits.textContent=dna.traits.join(' · ');
  }

  function rankAura() {
    const rank=$('rank')?.value || 'EPIC'; const v=rankMap[rank]||25; const card=$('card');
    const color=rank.includes('IMMORTAL')?'#fff0a6':rank.includes('GLORY')?'#ffd76b':rank.includes('HONOR')?'#7df2ff':rank==='MYTHICAL'?'#d7a4ff':rank==='LEGENDS'?'#ffe08a':'#73e7ff';
    card?.style.setProperty('--rank-aura-color',color); card?.style.setProperty('--rank-aura-power',`${0.12+v/500}`);
  }

  F.smartLayout=()=>{
    if(typeof state==='undefined')return;
    const mode=state.selections.mode; const narrow=mode==='card';
    state.layers.avatar={x:narrow?0:-4,y:narrow?0:2,scale:narrow?96:100,rotate:0};
    state.layers.hero={x:narrow?0:4,y:narrow?-4:-2,scale:narrow?94:100,rotate:0};
    if(typeof syncLayerControls==='function')syncLayerControls(); if(typeof render==='function')render();
  };

  F.makeConfig=(includeMedia=false)=>({version:4,identity:{ign:safeText($('ign')?.value,40),pid:safeText($('pid')?.value,20),server:safeText($('server')?.value,20),bio:safeText($('bio')?.value,120),title:safeText($('title')?.value,80),rank:safeText($('rank')?.value,40),gender:safeText($('gender')?.value,20),region:safeText($('region')?.value,8),rankPoints:clamp(Number($('rankPoints')?.value||0),0,999999)},selections:JSON.parse(JSON.stringify(state.selections)),visual:{skinColor1:$('skinColor1')?.value,skinColor2:$('skinColor2')?.value,rarityColor:$('rarityColor')?.value,backgroundColor1:$('backgroundColor1')?.value,backgroundColor2:$('backgroundColor2')?.value,backgroundColor3:$('backgroundColor3')?.value,frameMode:$('frameMode')?.value,frameColor1:$('frameColor1')?.value,frameColor2:$('frameColor2')?.value,accent:$('accent')?.value,transparentExport:!!$('transparentExport')?.checked,fontMode:$('fontMode')?.value,fontScale:$('fontScale')?.value,holo:onHolo(),holoStrength:$('holoStrength')?.value,fxIntensity:$('fxIntensity')?.value},stats:getStats(),layers:JSON.parse(JSON.stringify(state.layers)),activeLayer:state.activeLayer,customBackground:!!state.customBackground,customFrame:!!state.customFrame,avatarDataUrl:includeMedia&&state.avatarDataUrl?.length<1500000?state.avatarDataUrl:'',artworkDataUrl:includeMedia&&state.artworkDataUrl?.length<1500000?state.artworkDataUrl:'',engine:{skinDNA:F.skinDNA(),holoStrength:$('holoStrength')?.value}});
  function onHolo(){const c=$('card');return c?.classList.contains('holo-on')?'on':'off';}
  F.applyConfig=(p)=>{
    if(!p||typeof p!=='object')throw new Error('Config tidak valid'); const i=p.identity||{};
    ['ign','pid','server','bio','title','rank','gender','region','rankPoints'].forEach(k=>{if($(k)&&i[k]!==undefined)$(k).value=String(i[k]);});
    if(p.stats)Object.entries(p.stats).forEach(([k,v])=>{if($(k))$(k).value=String(clamp(Number(v)||0,k==='wr'?0:0,k==='wr'?100:999999));});
    if(p.visual)Object.entries(p.visual).forEach(([k,v])=>{if(k==='transparentExport' && $('transparentExport')) $('transparentExport').checked=!!v; else if(k==='holo'){const c=$('card');c?.classList.toggle('holo-on',v==='on');} else if($(k) && v!==undefined)$(k).value=String(v);});
    if($('fxIntensity')&&p.visual?.fxIntensity)$('fxIntensity').value=String(clamp(Number(p.visual.fxIntensity)||100,20,160));
    if($('fontMode')){$('card').classList.remove('font-modern','font-mono');if($('fontMode').value==='modern')$('card').classList.add('font-modern');if($('fontMode').value==='mono')$('card').classList.add('font-mono');}
    if($('fontScale')){$('card').style.setProperty('--font-scale',String(Number($('fontScale').value||100)/100));$('card').classList.add('font-scale');}
    if($('holoStrength'))$('card').classList.toggle('holo-strong',$('card').classList.contains('holo-on')&&$('holoStrength').value==='strong');
    if($('holoBtn'))$('holoBtn').textContent=$('card').classList.contains('holo-on')?'✨ Holographic ON':'✨ Holographic OFF';
    if(p.engine?.holoStrength && $('holoStrength')) $('holoStrength').value=String(p.engine.holoStrength);
    if($('holoStrength'))$('card').classList.toggle('holo-strong',$('card').classList.contains('holo-on')&&$('holoStrength').value==='strong');
    if(p.selections)state.selections={...state.selections,...p.selections}; if(p.layers)state.layers={...state.layers,...p.layers}; state.activeLayer=p.activeLayer||state.activeLayer;
    state.customBackground=!!p.customBackground;state.customFrame=!!p.customFrame;state.avatarDataUrl=typeof p.avatarDataUrl==='string'&&p.avatarDataUrl.length<8e6?p.avatarDataUrl:'';state.artworkDataUrl=typeof p.artworkDataUrl==='string'&&p.artworkDataUrl.length<8e6?p.artworkDataUrl:'';
    if(typeof ensureSelectionsValid==='function')ensureSelectionsValid(); if(typeof paintControls==='function')paintControls(); if(typeof syncLayerControls==='function')syncLayerControls(); if(typeof render==='function')render(); persistEngineSettings();
  };

  function download(name, blobOrData){const a=document.createElement('a');a.download=name;a.href=typeof blobOrData==='string'?blobOrData:URL.createObjectURL(blobOrData);document.body.appendChild(a);a.click();a.remove();if(typeof blobOrData!=='string')setTimeout(()=>URL.revokeObjectURL(a.href),1500);}

  F.exportUltra=async()=>runExport(['pngUltraBtn','webpBtn','webmBtn','gifBtn','exportBtn'], async()=>{const url=await elementToPng($('card'),state.selections.mode,2);download(`mlbb-flex-${state.selections.mode}-ultra.png`,url);});
  F.exportWebP=async()=>runExport(['pngUltraBtn','webpBtn','webmBtn','gifBtn','exportBtn'], async()=>{const png=await elementToPng($('card'),state.selections.mode,1);const im=await new Promise((res,rej)=>{const x=new Image();x.onload=()=>res(x);x.onerror=rej;x.src=png;});const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;c.getContext('2d').drawImage(im,0,0);download(`mlbb-flex-${state.selections.mode}.webp`,c.toDataURL('image/webp',.92));});

  let exportBusy = false;
  async function runExport(buttonIds, task) {
    if (exportBusy) throw new Error('Export sedang diproses. Tunggu sampai selesai.');
    exportBusy = true;
    const buttons = buttonIds.map(id => $(id)).filter(Boolean);
    buttons.forEach(b => { b.disabled = true; b.setAttribute('aria-busy', 'true'); });
    document.body.classList.add('export-busy');
    try { return await task(); } finally {
      buttons.forEach(b => { b.disabled = false; b.removeAttribute('aria-busy'); });
      document.body.classList.remove('export-busy');
      exportBusy = false;
    }
  }
  function animationParams() {
    const seconds = clamp(Number($('animDuration')?.value ?? 3) || 3, 1, 8);
    const fps = clamp(Number($('animFps')?.value ?? 12) || 12, 6, 30);
    if($('animDuration')) $('animDuration').value = String(seconds);
    if($('animFps')) $('animFps').value = String(fps);
    return {seconds, fps};
  }

  // ---- Real effect capture -------------------------------------------------
  // Frames are rendered from the real card DOM. CSS animations are frozen and every
  // effect layer is posed for phase p (0..1), mirroring the keyframes in style.css,
  // so GIF/WebM show the actual Glow / Scan / Particles / Holo and loop seamlessly.
  const FX_PATH = [[24,22],[72,30],[66,72],[30,62],[24,22]];
  const easeInOut = t => t < .5 ? 2*t*t : 1 - Math.pow(-2*t + 2, 2) / 2;
  function driftAt(p) {
    const n = FX_PATH.length - 1, f = Math.min(.999999, p) * n, i = Math.floor(f), t = easeInOut(f - i);
    return [FX_PATH[i][0] + (FX_PATH[i+1][0] - FX_PATH[i][0]) * t, FX_PATH[i][1] + (FX_PATH[i+1][1] - FX_PATH[i][1]) * t];
  }
  function poseFx(card, p) {
    const [x, y] = driftAt(p);
    card.style.setProperty('--loop-x', `${x}%`); card.style.setProperty('--loop-y', `${y}%`);
    card.querySelector('.glow-beam')?.style.setProperty('--glow-progress', `${-18 + 136 * p}%`);
    const scan = $('scanLayer'); if (scan) scan.style.transform = `translateY(${-110 + 570 * p}%)`;
    card.style.setProperty('--rise', `${-84 * p}px`);
    const holo = card.querySelector('.holo-overlay'); if (holo) holo.style.transform = `rotate(${8 + 360 * p}deg)`;
  }
  function clearFxPose(card) {
    ['--loop-x','--loop-y'].forEach(v => card.style.removeProperty(v));
    card.querySelector('.glow-beam')?.style.removeProperty('--glow-progress');
    const scan = $('scanLayer'); if (scan) scan.style.transform = '';
    card.style.removeProperty('--rise');
    const holo = card.querySelector('.holo-overlay'); if (holo) holo.style.transform = '';
  }
  function hasActiveEffect() {
    return state.selections.effect !== 'none' || $('card').classList.contains('holo-on');
  }
  const setAnimStatus = msg => { const el = $('animStatus'); if (el) el.textContent = msg || ''; };
  const nextTick = () => new Promise(r => setTimeout(r, 0));
  const loadImg = url => new Promise((res, rej) => { const x = new Image(); x.onload = () => res(x); x.onerror = () => rej(new Error('Frame gagal dirender.')); x.src = url; });

  async function captureLoop({ seconds, fps, width, maxFrames, label }) {
    if (!hasActiveEffect()) throw new Error('Belum ada efek aktif. Pilih Glow, Scan, Particles atau Holographic dulu, kalau tidak hasilnya diam.');
    const card = $('card'), mode = state.selections.mode;
    const ratio = { story: 16/9, feed: 5/4, card: 4/3 }[mode] || 16/9;
    const w = width, h = Math.round(width * ratio);
    const total = clamp(Math.round(seconds * fps), 2, maxFrames);
    const frames = [];
    card.classList.add('exporting');
    try {
      for (let i = 0; i < total; i++) {
        setAnimStatus(`${label}: render frame ${i + 1}/${total}…`);
        poseFx(card, i / total);
        const im = await loadImg(await elementToPng(card, mode, 1));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
        x.drawImage(im, 0, 0, w, h);
        frames.push(c);
        await nextTick();
      }
    } finally { clearFxPose(card); card.classList.remove('exporting'); }
    return { frames, w, h, total };
  }

  async function exportAnimatedWebM() {
    return runExport(['pngUltraBtn','webpBtn','webmBtn','gifBtn','exportBtn'], async () => {
      if (!window.MediaRecorder) throw new Error('MediaRecorder tidak tersedia di browser ini.');
      const { seconds, fps } = animationParams();
      try {
        const { frames, w, h, total } = await captureLoop({ seconds, fps, width: 432, maxFrames: 72, label: 'WebM' });
        const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(frames[0], 0, 0);
        const stream = canvas.captureStream(fps);
        const mime = ['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(x => MediaRecorder.isTypeSupported(x)) || 'video/webm';
        const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5000000 }); const chunks = [];
        rec.ondataavailable = e => e.data.size && chunks.push(e.data);
        const done = new Promise((resolve, reject) => { rec.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' })); rec.onerror = e => reject(e.error || new Error('Recorder error')); });
        rec.start();
        setAnimStatus('WebM: merekam…');
        const t0 = performance.now(), ms = seconds * 1000;
        while (performance.now() - t0 < ms) {
          const idx = Math.min(total - 1, Math.floor(((performance.now() - t0) / ms) * total));
          ctx.drawImage(frames[idx], 0, 0);
          await new Promise(r => setTimeout(r, 1000 / fps));
        }
        rec.stop();
        download(`mlbb-flex-${state.selections.mode}.webm`, await done);
        setAnimStatus('WebM selesai. File mulai download.');
      } catch (e) { setAnimStatus(''); throw e; }
    });
  }
  F.exportAnimatedWebM = exportAnimatedWebM;

  // Small dependency-free GIF encoder: quantize each frame to a shared 256-color palette and LZW-compress it.
  function gifLzw(pixels,minCode=8){
    // Standard GIF LZW. (The previous version bumped the code size one step too late and
    // produced streams that no decoder could read.)
    const clear=1<<minCode,end=clear+1;
    let next=end+1,size=minCode+1,bits=0,buf=0;const dict=new Map(),out=[];
    const put=c=>{buf|=c<<bits;bits+=size;while(bits>=8){out.push(buf&255);buf>>>=8;bits-=8;}};
    put(clear);let prefix=pixels[0];
    for(let i=1;i<pixels.length;i++){
      const k=pixels[i],key=(prefix<<8)|k,hit=dict.get(key);
      if(hit!==undefined){prefix=hit;continue;}
      put(prefix);
      if(next<4096){dict.set(key,next++);if(next>(1<<size)&&size<12)size++;}
      else{put(clear);dict.clear();next=end+1;size=minCode+1;}
      prefix=k;
    }
    put(prefix);put(end);if(bits>0)out.push(buf&255);return out;
  }
  function makePalette(frames){
    // Median-cut on a sample of pixels from every frame -> 255 colors (index 255 stays unused).
    const sample=[]; const step=Math.max(1,Math.floor(frames[0].length/4/12000));
    for(const pix of frames){for(let i=0;i<pix.length;i+=4*step){sample.push([pix[i],pix[i+1],pix[i+2]]);}}
    const boxes=[sample];
    while(boxes.length<255){
      let bi=-1,bs=0,bc=0;
      boxes.forEach((bx,i)=>{if(bx.length<2)return;for(let c=0;c<3;c++){let lo=255,hi=0;for(const p of bx){if(p[c]<lo)lo=p[c];if(p[c]>hi)hi=p[c];}const sc=(hi-lo)*Math.sqrt(bx.length);if(sc>bs){bs=sc;bi=i;bc=c;}}});
      if(bi<0)break;
      const bx=boxes[bi];bx.sort((a,b)=>a[bc]-b[bc]);const mid=bx.length>>1;
      boxes.splice(bi,1,bx.slice(0,mid),bx.slice(mid));
    }
    const pal=[];
    for(const bx of boxes){let r=0,g=0,b=0;for(const p of bx){r+=p[0];g+=p[1];b+=p[2];}const n=bx.length||1;pal.push(Math.round(r/n),Math.round(g/n),Math.round(b/n));}
    while(pal.length<255*3)pal.push(0);
    return pal;
  }
  function encodeGif(frames,w,h,delay){const pal=makePalette(frames);const lut=new Uint8Array(32768);for(let r=0;r<32;r++)for(let g=0;g<32;g++)for(let b=0;b<32;b++){let best=0,bd=1e9,rr=r*8+4,gg=g*8+4,bb=b*8+4;for(let j=0;j<255;j++){const dr=rr-pal[j*3],dg=gg-pal[j*3+1],db=bb-pal[j*3+2],d=dr*dr+dg*dg+db*db;if(d<bd){bd=d;best=j;}}lut[(r<<10)|(g<<5)|b]=best;}const idx=frames.map(pix=>{const a=new Uint8Array(pix.length/4);for(let i=0,j=0;i<pix.length;i+=4,j++){a[j]=lut[((pix[i]>>3)<<10)|((pix[i+1]>>3)<<5)|(pix[i+2]>>3)];}return a;});const bytes=[];const push=(...xs)=>bytes.push(...xs);const str=s=>[...s].forEach(c=>push(c.charCodeAt(0)));str('GIF89a');push(w&255,w>>8,h&255,h>>8,0xF7,0,0);for(let i=0;i<256;i++)push(pal[i*3]||0,pal[i*3+1]||0,pal[i*3+2]||0);push(0x21,0xFF,11);str('NETSCAPE2.0');push(3,1,0,0,0);for(let f=0;f<idx.length;f++){push(0x21,0xF9,4,0,delay&255,(delay>>8)&255,0,0);push(0x2C,0,0,0,0,w&255,w>>8,h&255,h>>8,0);const data=gifLzw(idx[f]);push(8);for(let i=0;i<data.length;i+=255){const n=Math.min(255,data.length-i);push(n,...data.slice(i,i+n));}push(0);}push(0x3B);return new Blob([new Uint8Array(bytes)],{type:'image/gif'});}
  F.exportAnimatedGIF=async()=>runExport(['pngUltraBtn','webpBtn','webmBtn','gifBtn','exportBtn'], async()=>{
    const { seconds, fps } = animationParams();
    try {
      const { frames, w, h, total } = await captureLoop({ seconds, fps: Math.min(fps, 15), width: 360, maxFrames: 96, label: 'GIF' });
      setAnimStatus('GIF: menyusun warna & kompres…'); await nextTick();
      const data = frames.map(c => c.getContext('2d').getImageData(0, 0, w, h).data);
      const delay = Math.max(2, Math.round(seconds * 100 / total));
      download(`mlbb-flex-${state.selections.mode}.gif`, encodeGif(data, w, h, delay));
      setAnimStatus(`GIF selesai: ${total} frame, loop ${seconds} detik.`);
    } catch (e) { setAnimStatus(''); throw e; }
  });

  function applyShareHash(){const h=location.hash.replace(/^#flex=/,'');if(!h)return;try{const p=JSON.parse(decodeURIComponent(escape(atob(h))));F.applyConfig(p);}catch(e){console.warn('Invalid share config',e);}}
  F.share=async()=>{const raw=JSON.stringify(F.makeConfig(false));const encoded=btoa(unescape(encodeURIComponent(raw)));const url=`${location.origin}${location.pathname}#flex=${encoded}`;await navigator.clipboard?.writeText(url).catch(()=>{});return url;};

  F.mergeRemoteManifest = (remote) => {
    if (!remote?.heroes || typeof state === 'undefined') return;
    const localBy = new Map((state.manifest.heroes || []).map(h => [h.id, h]));
    remote.heroes.forEach(rh => {
      const lh = localBy.get(rh.id) || (state.manifest.heroes || []).find(h => h.name?.toLowerCase() === rh.name?.toLowerCase());
      if (!lh) return;
      const skins = Array.isArray(rh.skins) ? rh.skins : [];
      const bySkin = new Map((lh.skins || []).map(s => [s.id, s]));
      skins.forEach(rs => {
        const ls = bySkin.get(rs.id);
        if (ls) { ls.name = safeText(rs.name, 100); if (rs.rarity) ls.rarity = safeText(rs.rarity, 30); }
      });
    });
    try { writeStorage(STORAGE_KEYS.catalog, state.manifest); } catch {}
    if (typeof render === 'function') render();
  };

  function restoreEngineSettings(){try{const v=JSON.parse(localStorage.getItem(settingsKey)||'{}');if($('fontMode')&&v.fontMode)$('fontMode').value=v.fontMode;if($('fontScale')&&v.fontScale)$('fontScale').value=v.fontScale;if($('holoStrength')&&v.holoStrength)$('holoStrength').value=v.holoStrength;if($('transparentExport'))$('transparentExport').checked=!!v.transparentExport;const c=$('card');c?.classList.toggle('holo-on',v.holo==='on');c?.classList.toggle('holo-strong',v.holo==='on'&&v.holoStrength==='strong');c?.classList.toggle('font-modern',v.fontMode==='modern');c?.classList.toggle('font-mono',v.fontMode==='mono');c?.classList.add('font-scale');c?.style.setProperty('--font-scale',String(Number(v.fontScale||100)/100));if($('holoBtn'))$('holoBtn').textContent=v.holo==='on'?'✨ Holographic ON':'✨ Holographic OFF';}catch{}}
  function persistEngineSettings(){try{localStorage.setItem(settingsKey,JSON.stringify({fontMode:$('fontMode')?.value,fontScale:$('fontScale')?.value,holoStrength:$('holoStrength')?.value,transparentExport:!!$('transparentExport')?.checked,holo:onHolo()}));}catch{}}

  function bind() {
    if(!$('engine'))return;
    $('autoColorBtn')?.addEventListener('click',async()=>{try{await F.autoSkinColor();}catch(e){console.warn(e);}});
    $('pngUltraBtn')?.addEventListener('click',async()=>{try{await F.exportUltra();}catch(e){alert(`PNG Ultra gagal: ${e.message}`);}});
    $('webpBtn')?.addEventListener('click',async()=>{try{await F.exportWebP();}catch(e){alert(`WebP gagal: ${e.message}`);}});
    $('smartLayoutBtn')?.addEventListener('click',F.smartLayout);
    $('holoBtn')?.addEventListener('click',()=>{const c=$('card');const on=!c.classList.contains('holo-on');c.classList.toggle('holo-on',on);c.classList.toggle('holo-strong',on&&$('holoStrength')?.value==='strong');$('holoBtn').textContent=on?'✨ Holographic ON':'✨ Holographic OFF';persistEngineSettings();});
    $('holoStrength')?.addEventListener('change',()=>{const c=$('card');c.classList.toggle('holo-strong',c.classList.contains('holo-on')&&$('holoStrength').value==='strong');persistEngineSettings();});
    $('fontMode')?.addEventListener('change',()=>{$('card').classList.remove('font-modern','font-mono');if($('fontMode').value==='modern')$('card').classList.add('font-modern');if($('fontMode').value==='mono')$('card').classList.add('font-mono');persistEngineSettings();});
    $('fontScale')?.addEventListener('input',()=>{$('card').style.setProperty('--font-scale',String(Number($('fontScale').value)/100));$('card').classList.add('font-scale');persistEngineSettings();});$('transparentExport')?.addEventListener('change',persistEngineSettings);$('autoAccentBtn')?.addEventListener('click',F.autoAccent);$('webmBtn')?.addEventListener('click',async()=>{try{await F.exportAnimatedWebM();}catch(e){alert(`WebM gagal: ${e.message}`);}});$('gifBtn')?.addEventListener('click',async()=>{try{await F.exportAnimatedGIF();}catch(e){alert(`GIF gagal: ${e.message}`);}});$('shareBtn')?.addEventListener('click',async()=>{try{const u=await F.share();navigator.clipboard?.writeText(u);$('shareStatus').textContent='Share link copied.';}catch(e){$('shareStatus').textContent=e.message;}});$('qrBtn')?.addEventListener('click',()=>{const u=`${location.origin}${location.pathname}#flex=${btoa(unescape(encodeURIComponent(JSON.stringify(F.makeConfig()))))}`;const q=$('qrImage');if(!q)return;if(!window.confirm('Generate QR via QuickChart? Seluruh profile config di dalam share link akan dikirim ke layanan pihak ketiga tersebut.')){ $('qrStatus').textContent='QR dibatalkan — profile tetap lokal.'; return; }q.src=`https://quickchart.io/qr?size=320&text=${encodeURIComponent(u)}`;q.classList.remove('hidden');$('qrStatus').textContent='QR siap. QuickChart menerima share URL profile untuk membuat gambar QR.';});
    $('savePresetBtn')?.addEventListener('click',()=>{const name=prompt('Nama preset?','My Flex Preset');if(!name)return;const arr=savedPresets();arr.unshift({id:crypto.randomUUID?.()||String(Date.now()),name:safeText(name,40),config:F.makeConfig(true),createdAt:new Date().toISOString()});const result=savePresets(arr);paintMarketplace();$('presetStatus').textContent=result.media?'Preset tersimpan lokal + media.':'Preset tersimpan, tapi media dilepas karena batas storage browser.';});
    $('exportPresetBtn')?.addEventListener('click',()=>download('mlbb-flex-preset.json',new Blob([JSON.stringify(F.makeConfig(true),null,2)],{type:'application/json'})));
    $('importPresetInput')?.addEventListener('change',async e=>{const f=e.target.files?.[0];if(!f)return;try{F.applyConfig(JSON.parse(await f.text()));$('presetStatus').textContent='Preset imported.';}catch(err){$('presetStatus').textContent=`Import gagal: ${err.message}`;}e.target.value='';});
    document.querySelectorAll('[data-market-preset]').forEach(b=>b.addEventListener('click',()=>{const p=savedPresets().find(x=>x.id===b.dataset.marketPreset);if(p)F.applyConfig(p.config);}));
    $('clearPresetsBtn')?.addEventListener('click',()=>{savePresets([]);paintMarketplace();$('presetStatus').textContent='Preset lokal dibersihkan.';});
    ['rarity','skinColor1','skinColor2','rank','wr','matches','mvp','savage','legendary','emblemLevel'].forEach(id=>$(id)?.addEventListener('input',()=>{applyRarityVisuals();rankAura();}));
    window.addEventListener('mlbb:render',()=>{applyRarityVisuals();rankAura();persistEngineSettings();});
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
    setTimeout(()=>{applyRarityVisuals();rankAura();applyShareHash();},0);
  }
  function paintMarketplace(){const box=$('marketplaceList');if(!box)return;box.innerHTML='';const arr=savedPresets();if(!arr.length){box.innerHTML='<div class="market-empty">Belum ada preset komunitas. Simpan preset pertama lo.</div>';return;}arr.forEach(p=>{const row=document.createElement('div');row.className='market-item';const b=document.createElement('button');b.className='ghost';b.textContent=p.name;b.addEventListener('click',()=>F.applyConfig(p.config));const del=document.createElement('button');del.className='ghost';del.textContent='×';del.addEventListener('click',()=>{savePresets(arr.filter(x=>x.id!==p.id));paintMarketplace();});row.append(b,del);box.appendChild(row);});}
  F.init=()=>{restoreEngineSettings();bind();paintMarketplace();};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',F.init);else F.init();
})();
