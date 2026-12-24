// Night OS with a resident. She sits on your windows, digs out forgotten albums,
// and has opinions about what you throw at her.
import art from '../lunaris.png'
import { albums, by, el, player, shuffled } from '../shared.js'
import os from './os.js'

const TALK = {
  Techno: ['Good. My ears were getting cold.', 'This one makes the taskbar shake.'],
  Synthwave: ['Drive music. Neither of us can drive.', 'Turn the lights down for this one.'],
  Jazz: ['Finally, somebody plays a wrong note on purpose.', 'I would like a tiny hat for this.'],
  Ambient: ['Shh. It is just getting quiet.', 'I might fall asleep on your window.'],
  Indie: ['They sound sad. I like them.', 'You always play this when it rains.'],
  Electronic: ['I can feel this in my wiring.', 'More of this, please.'],
  Classical: ['Sit up straight. It is that kind of song.', 'Very fancy. I approve.'],
}

export default async (root) => {
  root.classList.add('os')
  const her = el(`<div class="guest"><div class="hold" hidden><img alt=""></div><button class="body" aria-label="Lunaris"><img alt="" draggable="false" src="${art}"></button></div>`)
  const say = el('<div class="say" role="status" hidden><p></p><div></div></div>')
  let desk, on = null, spot = 0.5, busy = false, quiet, last = 0
  const lite = () => document.body.classList.contains('lite')
  const wait = (ms) => new Promise((r) => setTimeout(r, lite() ? 0 : ms))

  const HI = 236
  const place = () => {
    const W = desk.area.clientWidth, H = desk.area.clientHeight
    const x = on ? on.x + spot * Math.max(0, on.w - 250) + 10 : W * spot * 0.7, y = on ? on.y : H
    her.style.left = `${Math.max(0, Math.min(W - 260, x))}px`; her.style.top = `${y - HI + 3}px`
    her.style.zIndex = on ? on.z * 2 + 1 : 99999
    say.style.zIndex = 100000
    const right = x + 520 < W
    say.style.left = `${right ? x + 218 : Math.max(8, x - 236)}px`; say.style.top = `${Math.max(8, y - HI + 14)}px`
    say.classList.toggle('left', !right)
  }
  const up = () => her.classList.add('up'), down = async () => { her.classList.remove('up'); await wait(380) }
  // Somewhere with headroom, that isn't where she is now.
  const roam = async (to) => {
    if (busy) return
    busy = true
    await down()
    const free = desk.wins().filter((w) => !w.min && w.y > 190 && w.w > 250)
    on = to ?? shuffled(free.filter((w) => w !== on), Date.now())[0] ?? free[0] ?? null
    spot = Math.random(); place(); up(); busy = false
  }
  const guest = {
    // Her window moved, closed or shrank under her.
    moved(w) {
      if (!desk) return
      if (on && (on.min || !desk.wins().includes(on))) { tell('Hey! I was sitting there.'); on = null; roam() }
      else if (on && on.y < 120) { tell('Bit tight up here.'); on = null; roam() }
      else if (!w || w === on) place()
    },
    give(list, img) {
      const g = list[0].album.genre, near = player.queue.slice(player.i + 1, player.i + 7).filter((t) => t.album.genre === g).length
      show(img)
      if (near >= 5) {
        const other = shuffled(albums.filter((a) => a.genre !== g && a.daysAgo > 60), list[0].seed)[0]
        tell(`More ${g.toLowerCase()}? That is ${near} in a row. Take this back and try ${other.title}.`, [['Fine, play hers', () => { player.play(other.tracks); show(other.coverUrl); tell('You will thank me.') }], ['Queue mine anyway', () => { player.add(list); tell('Your ears. I put it at the end.') }]])
      } else { player.add(list); tell(list.length > 1 ? `Got it. ${list[0].album.title} is in the queue.` : `Got it. ${list[0].title} is in the queue.`) }
    },
  }
  const show = (img) => { const h = her.querySelector('.hold'); h.hidden = !img; if (img) h.firstChild.src = img }
  const tell = (text, acts = []) => {
    last = Date.now()
    clearTimeout(quiet)
    say.hidden = false
    say.querySelector('p').textContent = text
    say.querySelector('div').replaceChildren(...acts.map(([n, go]) => { const b = el(`<button>${n}</button>`); b.onclick = () => { hush(); go() }; return b }))
    place()
    quiet = setTimeout(hush, acts.length ? 16000 : 5200)
  }
  const hush = () => { say.hidden = true; show(null); clearTimeout(quiet) }
  let nth = 0
  const dig = () => {
    const old = albums.filter((a) => a.daysAgo > 150).sort((a, b) => b.daysAgo - a.daysAgo), a = old[nth++ % old.length]
    show(a.coverUrl)
    tell(`Found this behind the queue. You haven't played ${a.title} in ${a.daysAgo} days.`, [['Play it', () => { player.play(a.tracks) }], ['Open it', () => { const w = desk.album(a); if (w.y < 236) { w.y = Math.min(250, desk.area.clientHeight - w.h); desk.paint() } roam(w) }], ['Not now', () => tell('Fine. I will put it back where you lost it.')]])
  }

  desk = await os(root, guest)
  desk.area.append(her, say)
  her.querySelector('.body').onclick = () => { if (say.hidden) dig(); else hush() }
  // Leave her some headroom to start with.
  const W = desk.area.clientWidth, H = desk.area.clientHeight, home = desk.wins().find((w) => w.key === by('Afterimage').id)
  if (W > 900) { home.y = Math.min(248, H - home.h); const v = desk.wins().find((w) => w.key === 'visual'); v.min = true }
  else { home.y = Math.min(248, H * 0.4); home.h = H - home.y }
  on = home; spot = 0.12; desk.paint(); place(); up()

  let was = player.track.album
  player.subs.add(() => {
    her.classList.toggle('bop', player.on)
    const a = player.track.album
    if (a === was) return
    was = a
    if (say.hidden && Date.now() - last > 6000) { const l = TALK[a.genre]; tell(l[player.track.seed % l.length]) }
  })
  player.tell()
  setTimeout(() => say.hidden && dig(), 1800)
  setInterval(() => { if (!document.hidden && say.hidden && Date.now() - last > 25000) Math.random() < 0.5 ? dig() : roam() }, 9000)
  new ResizeObserver(place).observe(desk.area)
}
