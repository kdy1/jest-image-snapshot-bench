'use strict'

// HTML pages for the screenshot fixtures. Each page is deterministic for a
// seed. `change` makes a slightly different version of the same page, for the
// mismatch scenario:
//   'text'   one word of a heading changes
//   'color'  the primary color changes slightly
//   'shift'  one block moves down by 1 px
//   'image'  the canvas "photo" gets one more shape
//   'grow'   the page gets an extra block, so the screenshot is taller

function rng(seed) {
  let a = (seed * 2654435761) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const WORDS = (
  'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor ' +
  'incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud ' +
  'exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure ' +
  'reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint ' +
  'occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est'
).split(' ')

const FONTS = [
  "'Liberation Sans', 'DejaVu Sans', sans-serif",
  "'Noto Sans', 'DejaVu Sans', sans-serif",
  "'DejaVu Sans', sans-serif",
  "'Liberation Serif', 'DejaVu Serif', serif",
]

const PALETTES = [
  ['#2563eb', '#0f172a', '#f8fafc', '#e2e8f0'],
  ['#db2777', '#1f2937', '#fff7fb', '#fbcfe8'],
  ['#059669', '#052e16', '#f0fdf4', '#bbf7d0'],
  ['#ea580c', '#1c1917', '#fffbeb', '#fed7aa'],
  ['#7c3aed', '#1e1b4b', '#faf5ff', '#ddd6fe'],
]

function words(r, n) {
  const out = []
  for (let i = 0; i < n; i++) out.push(WORDS[Math.floor(r() * WORDS.length)])
  const s = out.join(' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function tweak(hex) {
  // A small change of the color: +6 in the red channel.
  const v = parseInt(hex.slice(1), 16)
  const r = Math.min(255, ((v >> 16) & 255) + 6)
  return '#' + ((r << 16) | (v & 0xffff)).toString(16).padStart(6, '0')
}

// A canvas "photo": sky gradient, sun, hills, and film grain. The drawing
// script runs in the page with its own seed.
function photo(id, w, h, seed, extraShape) {
  return `<canvas id="${id}" width="${w}" height="${h}" style="display:block;width:${w}px;height:${h}px;border-radius:8px"></canvas>
<script>(function(){
  let a=${(seed * 7919) >>> 0}>>>0;
  const r=()=>{a=(a+0x6d2b79f5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296};
  const c=document.getElementById('${id}').getContext('2d');
  const hue=Math.floor(r()*360);
  const g=c.createLinearGradient(0,0,0,${h});
  g.addColorStop(0,'hsl('+hue+',70%,72%)');g.addColorStop(1,'hsl('+((hue+40)%360)+',60%,92%)');
  c.fillStyle=g;c.fillRect(0,0,${w},${h});
  const sx=${w}*(0.2+r()*0.6), sy=${h}*(0.15+r()*0.25), sr=${Math.max(8, Math.round(h / 8))};
  const sg=c.createRadialGradient(sx,sy,2,sx,sy,sr*2);
  sg.addColorStop(0,'rgba(255,250,220,1)');sg.addColorStop(0.5,'rgba(255,220,150,0.8)');sg.addColorStop(1,'rgba(255,220,150,0)');
  c.fillStyle=sg;c.fillRect(0,0,${w},${h});
  for(let k=0;k<4;k++){
    c.beginPath();c.moveTo(0,${h});
    const base=${h}*(0.45+k*0.13);
    for(let x=0;x<=${w};x+=${Math.max(4, Math.round(w / 40))}){c.lineTo(x,base+Math.sin(x/(${w}/(2+k))+r()*0.3)*${h}*0.06+r()*${h}*0.02)}
    c.lineTo(${w},${h});c.closePath();
    c.fillStyle='hsl('+((hue+120+k*12)%360)+','+(35+k*8)+'%,'+(45-k*8)+'%)';c.fill();
  }
  ${extraShape ? `c.fillStyle='rgba(255,255,255,0.85)';c.beginPath();c.arc(${w}*0.8,${h}*0.3,${Math.max(4, Math.round(h / 14))},0,Math.PI*2);c.fill();` : ''}
  const img=c.getImageData(0,0,${w},${h});const d=img.data;
  for(let i=0;i<d.length;i+=4){const n=(r()-0.5)*18;d[i]+=n;d[i+1]+=n;d[i+2]+=n}
  c.putImageData(img,0,0);
})()</script>`
}

function chart(r, w, h, color) {
  const n = 24
  const pts = []
  let v = 0.5
  for (let i = 0; i < n; i++) {
    v = Math.min(0.95, Math.max(0.05, v + (r() - 0.5) * 0.25))
    pts.push([(i / (n - 1)) * w, h - v * h])
  }
  const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ')
  const area = line + ` L ${w} ${h} L 0 ${h} Z`
  const bars = Array.from({ length: 12 }, (_, i) => {
    const bh = (0.1 + r() * 0.5) * h
    return `<rect x="${(i * w) / 12 + 4}" y="${h - bh}" width="${w / 12 - 8}" height="${bh}" rx="3" fill="${color}" opacity="0.18"/>`
  }).join('')
  const grid = [0.25, 0.5, 0.75].map((f) => `<line x1="0" x2="${w}" y1="${h * f}" y2="${h * f}" stroke="#94a3b8" stroke-dasharray="4 4" stroke-width="1"/>`).join('')
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="0.35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
  ${grid}${bars}<path d="${area}" fill="url(#ag)"/><path d="${line}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>
  ${pts.filter((_, i) => i % 4 === 0).map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="#fff" stroke="${color}" stroke-width="2"/>`).join('')}
</svg>`
}

function baseCss(font, pal, primary) {
  return `<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{font-family:${font};color:${pal[1]};background:${pal[2]};-webkit-font-smoothing:antialiased}
.btn{display:inline-block;padding:8px 16px;border-radius:8px;background:${primary};color:#fff;font-weight:600;font-size:14px;box-shadow:0 2px 6px rgba(0,0,0,.18)}
.btn.ghost{background:transparent;color:${primary};border:1.5px solid ${primary};box-shadow:none}
.badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:${pal[3]};color:${pal[1]}}
.card{background:#fff;border-radius:12px;box-shadow:0 1px 3px rgba(0,0,0,.08),0 8px 24px rgba(15,23,42,.08);border:1px solid ${pal[3]}}
.muted{color:#64748b}
.bar{height:8px;border-radius:4px;background:${pal[3]};overflow:hidden}
.bar>i{display:block;height:100%;background:linear-gradient(90deg,${primary},${pal[1]})}
</style>`
}

// About 400 x 300: a product or profile card.
function component(seed, change) {
  const r = rng(seed + 1)
  const pal = PALETTES[seed % PALETTES.length]
  const font = FONTS[seed % FONTS.length]
  const primary = change === 'color' ? tweak(pal[0]) : pal[0]
  let title = words(r, 3)
  if (change === 'text') title = title.replace(/\w+$/, 'changed')
  const body = words(r, 14)
  const pct = Math.round(20 + r() * 75)
  const shift = change === 'shift' ? 1 : 0
  return `<!doctype html><html><head><meta charset="utf-8">${baseCss(font, pal, primary)}</head>
<body style="padding:14px;width:400px;height:${change === 'grow' ? 312 : 300}px">
<div class="card" style="padding:14px;height:100%">
  <div style="display:flex;gap:12px;align-items:center">
    ${photo('p', 96, 72, seed, change === 'image')}
    <div style="flex:1;min-width:0">
      <div class="badge">${words(r, 1).toUpperCase()}</div>
      <h3 style="font-size:17px;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${title}</h3>
      <div class="muted" style="font-size:12px">${words(r, 4)} · ${Math.round(r() * 99)} min</div>
    </div>
  </div>
  <p style="font-size:13px;line-height:1.45;margin-top:${10 + shift}px">${body}</p>
  <div style="display:flex;justify-content:space-between;font-size:12px;margin-top:10px"><span class="muted">Progress</span><b>${pct}%</b></div>
  <div class="bar" style="margin-top:4px"><i style="width:${pct}%"></i></div>
  <div style="display:flex;gap:8px;margin-top:14px"><span class="btn">${words(r, 1)}</span><span class="btn ghost">${words(r, 2)}</span></div>
  ${change === 'grow' ? '<div style="height:12px"></div>' : ''}
</div></body></html>`
}

// 1280 x 720: a dashboard.
function viewport(seed, change) {
  const r = rng(seed + 101)
  const pal = PALETTES[seed % PALETTES.length]
  const font = FONTS[seed % FONTS.length]
  const primary = change === 'color' ? tweak(pal[0]) : pal[0]
  let heading = words(r, 2) + ' overview'
  if (change === 'text') heading = heading.replace(/^\w+/, 'Changed')
  const shift = change === 'shift' ? 1 : 0
  const nav = Array.from({ length: 9 }, (_, i) => `<div style="padding:9px 14px;border-radius:8px;font-size:14px;${i === 1 ? `background:${primary};color:#fff` : 'color:#cbd5e1'}">${words(r, 1)}</div>`).join('')
  const stats = Array.from({ length: 4 }, () => `<div class="card" style="padding:14px;flex:1"><div class="muted" style="font-size:12px">${words(r, 2)}</div><div style="font-size:26px;font-weight:700;margin-top:4px">${(r() * 9999).toFixed(0)}</div><div style="font-size:12px;color:${r() > 0.5 ? '#16a34a' : '#dc2626'}">${(r() * 20 - 10).toFixed(1)}%</div></div>`).join('')
  const rows = Array.from({ length: 7 }, (_, i) => `<tr style="background:${i % 2 ? '#f8fafc' : '#fff'}"><td style="padding:7px 10px">${words(r, 2)}</td><td style="padding:7px 10px" class="muted">${words(r, 3)}</td><td style="padding:7px 10px"><span class="badge">${words(r, 1)}</span></td><td style="padding:7px 10px;text-align:right">$${(r() * 5000).toFixed(2)}</td></tr>`).join('')
  return `<!doctype html><html><head><meta charset="utf-8">${baseCss(font, pal, primary)}</head>
<body style="width:1280px;height:720px;display:flex;overflow:hidden">
<aside style="width:220px;background:linear-gradient(180deg,${pal[1]},#334155);padding:18px 12px;color:#fff">
  <div style="font-weight:800;font-size:20px;padding:0 10px 16px">${words(r, 1)}<span style="color:${primary}">.</span></div>${nav}
</aside>
<main style="flex:1;padding:20px 24px;display:flex;flex-direction:column;gap:16px">
  <header style="display:flex;align-items:center;justify-content:space-between"><h1 style="font-size:24px">${heading}</h1><div style="display:flex;gap:8px"><span class="btn ghost">Export</span><span class="btn">New ${words(r, 1)}</span></div></header>
  <div style="display:flex;gap:14px">${stats}</div>
  <div style="display:flex;gap:14px;margin-top:${shift}px">
    <div class="card" style="padding:14px;flex:2"><div style="font-weight:700;margin-bottom:8px">${words(r, 3)}</div>${chart(r, 600, 200, primary)}</div>
    <div class="card" style="padding:14px;flex:1"><div style="font-weight:700;margin-bottom:8px">${words(r, 2)}</div>${photo('p', 300, 200, seed + 50, change === 'image')}</div>
  </div>
  <div class="card" style="overflow:hidden"><table style="width:100%;border-collapse:collapse;font-size:13px">${rows}</table></div>
</main></body></html>`
}

// 1920 wide and about 3000 high: a landing page.
function fullpage(seed, change) {
  const r = rng(seed + 1001)
  const pal = PALETTES[seed % PALETTES.length]
  const font = FONTS[seed % FONTS.length]
  const primary = change === 'color' ? tweak(pal[0]) : pal[0]
  let hero = words(r, 5)
  if (change === 'text') hero = hero.replace(/\w+$/, 'changed')
  const shift = change === 'shift' ? 1 : 0
  const features = Array.from({ length: 9 }, (_, i) => `<div class="card" style="padding:28px"><div style="width:48px;height:48px;border-radius:12px;background:linear-gradient(135deg,${primary},${pal[3]})"></div><h3 style="font-size:22px;margin-top:16px">${words(r, 3)}</h3><p class="muted" style="font-size:16px;line-height:1.6;margin-top:8px">${words(r, 26)}</p></div>`).join('')
  const gallery = Array.from({ length: 4 }, (_, i) => photo('g' + i, 420, 280, seed * 10 + i, change === 'image' && i === 2)).join('')
  const tiers = Array.from({ length: 3 }, (_, i) => `<div class="card" style="padding:32px;${i === 1 ? `border:2px solid ${primary}` : ''}"><div class="badge">${words(r, 1).toUpperCase()}</div><div style="font-size:44px;font-weight:800;margin-top:12px">$${(9 + i * 20)}<span class="muted" style="font-size:16px">/mo</span></div><ul style="list-style:none;margin-top:16px;font-size:16px;line-height:2">${Array.from({ length: 6 }, () => `<li>✓ ${words(r, 4)}</li>`).join('')}</ul><div style="margin-top:20px"><span class="btn">${words(r, 2)}</span></div></div>`).join('')
  const quotes = Array.from({ length: 3 }, () => `<div class="card" style="padding:24px"><p style="font-size:17px;line-height:1.6;font-style:italic">“${words(r, 30)}”</p><div style="margin-top:14px;font-weight:700">${words(r, 2)}</div><div class="muted" style="font-size:14px">${words(r, 3)}</div></div>`).join('')
  return `<!doctype html><html><head><meta charset="utf-8">${baseCss(font, pal, primary)}</head>
<body style="width:1920px">
<section style="height:760px;background:radial-gradient(circle at 20% 20%,${pal[3]},transparent 50%),linear-gradient(135deg,${pal[1]},${primary});color:#fff;padding:60px 160px;display:flex;gap:60px;align-items:center">
  <div style="flex:1"><div class="badge">${words(r, 2).toUpperCase()}</div><h1 style="font-size:64px;line-height:1.1;margin-top:20px">${hero}</h1><p style="font-size:22px;line-height:1.6;margin-top:24px;opacity:.85">${words(r, 30)}</p><div style="display:flex;gap:14px;margin-top:32px"><span class="btn" style="background:#fff;color:${pal[1]};font-size:18px;padding:14px 26px">${words(r, 2)}</span><span class="btn ghost" style="border-color:#fff;color:#fff;font-size:18px;padding:14px 26px">${words(r, 2)}</span></div></div>
  <div style="flex:1">${photo('hero', 760, 480, seed + 999, false)}</div>
</section>
<section style="padding:${80 + shift}px 160px ${40 - shift}px"><h2 style="font-size:40px;text-align:center">${words(r, 4)}</h2><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-top:40px">${features}</div></section>
<section style="padding:40px 160px"><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:20px">${gallery}</div></section>
<section style="padding:40px 160px;background:linear-gradient(180deg,${pal[2]},#fff)"><h2 style="font-size:40px;text-align:center">${words(r, 3)}</h2><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-top:32px">${tiers}</div></section>
<section style="padding:40px 160px"><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:24px">${quotes}</div></section>
${change === 'grow' ? `<section style="padding:20px 160px"><p style="font-size:18px">${words(r, 20)}</p></section>` : ''}
<footer style="background:${pal[1]};color:#cbd5e1;padding:48px 160px;display:grid;grid-template-columns:repeat(5,1fr);gap:24px;font-size:15px;line-height:2">${Array.from({ length: 5 }, () => `<div><b style="color:#fff">${words(r, 1)}</b><br>${Array.from({ length: 5 }, () => words(r, 2)).join('<br>')}</div>`).join('')}</footer>
</body></html>`
}

module.exports = { component, viewport, fullpage }
