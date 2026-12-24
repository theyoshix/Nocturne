// A still: movable panels that can pop out over a game. Kept as the idea for a
// minimalist setting.
import { albums, by } from '../shared.js'
import { rng } from '/src/lib/random.ts'

const W = 1600
const H = 900

export default (root) => {
    const stage = document.createElement('div')
    stage.className = 'stage'
    root.append(stage)
    const fit = () => { const k = Math.min(root.clientWidth / W, root.clientHeight / H); stage.style.transform = `translate(${(root.clientWidth - W * k) / 2}px, ${(root.clientHeight - H * k) / 2}px) scale(${k})` }
    fit()
    addEventListener('resize', fit)
    const add = (html, style = '', cls = '') => {
      const el = document.createElement('div')
      el.className = `abs ${cls}`
      el.style.cssText = style
      el.innerHTML = html
      stage.append(el)
      return el
    }
    const canvas = (w = W, h = H, cls = 'bg') => {
      const el = document.createElement('canvas')
      el.width = w * 1.5
      el.height = h * 1.5
      el.style.cssText = `width:${w}px;height:${h}px`
      el.className = cls
      const c = el.getContext('2d')
      c.scale(1.5, 1.5)
      return [c, el]
    }
    const lg = (c, x0, y0, x1, y1, ...stops) => {
      const g = c.createLinearGradient(x0, y0, x1, y1)
      stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s))
      return g
    }
    const ctl = (style = '') => `<div class="ctl" style="${style}"><svg viewBox="0 0 24 24"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg><div class="p"><svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg></div><svg viewBox="0 0 24 24"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg></div>`
    const bump = (i, n, r) => Math.min(1, (0.25 + 0.75 * Math.abs(Math.sin(i / n * 9) * Math.cos(i / n * 23))) * r.range(0.55, 1))
    // a made-up game behind it
    const a = by('Glasswork'), [col, col2] = a.palette
    const [c, el] = canvas()
    stage.append(el)
    const r = rng(8)
    c.fillStyle = lg(c, 0, 0, 0, 620, '#20334f', '#8a6f86', '#ffb27a'); c.fillRect(0, 0, W, H)
    c.fillStyle = '#ffe3b8'; c.beginPath(); c.arc(1240, 330, 70, 0, 7); c.fill()
    ;['#6d6480', '#4b4a68', '#2f344d', '#1a2135'].forEach((f, k) => { c.fillStyle = f; c.beginPath(); c.moveTo(0, H); let y = 420 + k * 90; for (let x = 0; x <= W + 40; x += 40) { y += r.range(-34, 34); y = Math.max(360 + k * 95, Math.min(480 + k * 95, y)); c.lineTo(x, y) } c.lineTo(W, H); c.fill() })
    const pane = (name, x, y, w, h, body, cls = '', extra = '') => { const p = add(`<h3>${name}<span>${extra}</span></h3>${body}`, `left:${x}px;top:${y}px;width:${w}px;height:${h}px`, `pane ${cls}`); return p }
    const plot = (p, w, h, draw, top = 32) => { const [k, e] = canvas(w, h, 'abs'); e.style.top = `${top}px`; e.style.left = 0; p.append(e); draw(k, w, h) }
    // the main window
    add('', 'left:36px;top:58px;width:1010px;height:790px;background:#05080a;border:1px solid #ffffff40', 'pop')
    const covers = pane('Collection', 46, 68, 470, 470, `<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:7px;padding:9px">${albums.slice(0, 16).map((x) => `<div class="cov" style="aspect-ratio:1;background-image:url(${x.coverUrl})"></div>`).join('')}</div>`)
    covers.style.background = '#0a1013'
    plot(pane('Spectrum', 526, 68, 510, 226, ''), 510, 194, (k, w, h) => { const n = 48; for (let i = 0; i < n; i++) { const v = bump(i, n, r) * (1 - i / n * 0.45); for (let j = 0; j < 19; j++) if (j / 19 < v) { k.fillStyle = j > 13 ? '#fff' : j > 8 ? col2 : col; k.fillRect(8 + i * 10.3, h - 14 - j * 9, 8, 6) } } })
    pane('Queue', 526, 304, 250, 234, a.tracks.slice(0, 6).map((t, i) => `<div style="padding:4px 12px;${i ? '' : `background:${col}33;color:#fff;border-left:3px solid ${col}`}">${t.title}</div>`).join(''))
    // being moved: shows the snap grid
    plot(pane('Scope', 786, 304, 250, 234, ''), 250, 200, (k) => { k.strokeStyle = col; k.lineWidth = 2; k.beginPath(); for (let t = 0; t < 6.4; t += 0.02) k.lineTo(125 + Math.sin(t * 3) * 92, 100 + Math.sin(t * 4 + 0.7) * 78); k.stroke() })
    plot(pane('Waveform', 46, 548, 730, 134, ''), 730, 102, (k, w, h) => { for (let i = 0; i < 178; i++) { const v = bump(i, 178, r) * 82; k.fillStyle = i < 70 ? col : '#ffffff40'; k.fillRect(9 + i * 4, h / 2 - v / 2, 2.6, v) } })
    plot(pane('Levels', 786, 548, 250, 134, ''), 250, 102, (k) => { for (const [y, v] of [[20, 0.82], [58, 0.74]]) for (let i = 0; i < 26; i++) { k.fillStyle = i / 26 < v ? (i > 21 ? '#ff5d5d' : i > 17 ? '#ffd15d' : col) : '#ffffff18'; k.fillRect(12 + i * 8.8, y, 6.5, 26) } })
    const deck = pane('Transport', 46, 692, 990, 146, `<div style="display:flex;align-items:center;gap:20px;padding:13px 18px"><div class="cov" style="width:86px;height:86px;background-image:url(${a.coverUrl})"></div><div style="flex:1"><div class="tk" style="font-size:27px;font-weight:700">${a.tracks[0].title}</div><div>Nine Lanterns, Glasswork</div></div>${ctl()}<div style="text-align:right;margin-left:22px">FLAC 24/96<br>Shared, 48 kHz</div></div>`)
    deck.querySelector('.p').style.cssText = `background:${col};color:#04100f`
    // popped out, over the game
    const mini = pane('Now playing', 1130, 92, 420, 146, `<div style="display:flex;align-items:center;gap:15px;padding:12px"><div class="cov" style="width:88px;height:88px;background-image:url(${a.coverUrl})"></div><div style="flex:1;min-width:0"><div class="tk" style="font-size:22px;font-weight:700">${a.tracks[0].title}</div><div>Nine Lanterns</div><div style="height:5px;background:#fff3;margin-top:9px"><div style="height:5px;width:39%;background:${col}"></div></div></div></div>`, 'pop', 'Popped out')
    mini.style.outline = `2px solid ${col}`
    pane('Lyrics', 1130, 640, 420, 208, `<div style="padding:12px 18px;font-size:22px;line-height:1.55"><div style="opacity:.6">Every window holds a lantern</div><div style="color:${col};font-weight:600;font-size:26px">Every lantern holds a wire</div><div style="opacity:.6">Hum the current down the staircase</div></div>`, 'pop', 'Popped out').style.background = '#0a1013b8'
  }
