// Music set up for what you're doing. The app in front picks the loadout.
import { by, el, genres, player, playerBar, shuffled, tracks } from '../shared.js'

const BANDS = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k']
const PATCHES = { 'Late writing': ['Night Market', 'Low Tide Radio', 'Fieldnotes', 'Cathedral of Ants'], 'Raid night': ['Winter Engines', 'Soft Machinery', 'Moonlit Protocol'] }
const APPS = ['Inkwell', 'Notepad Omega', 'VS Code', 'Any full-screen game', 'After 11 pm', 'Headphones plugged in']
const loadouts = [
  { name: 'Writing', col: '#35e0c2', plays: ['Late writing', 'Ambient'], eq: [0, 0, 1, 1, 0, -1, -2, -2, -1, 0], vol: 45, out: 'Shared', power: 'Overdrive', on: ['Inkwell', 'Notepad Omega'] },
  { name: 'Coding', col: '#9d8bff', plays: ['Electronic', 'Synthwave'], eq: [3, 3, 2, 0, 0, 0, 0, 1, 1, 0], vol: 60, out: 'Shared', power: 'Overdrive', on: ['VS Code'] },
  { name: 'Gaming', col: '#ff5a4f', plays: ['Raid night'], eq: [2, 1, 0, -2, -3, -3, -2, 0, 0, 0], vol: 30, out: 'Shared', power: 'Lite', on: ['Any full-screen game'] },
  { name: 'Just listening', col: '#ffb52e', plays: ['Jazz', 'Classical', 'Indie'], eq: Array(10).fill(0), vol: 100, out: 'Exclusive', power: 'Overdrive', on: ['Headphones plugged in'] },
]
const pool = (l) => tracks.filter((t) => l.plays.some((p) => (PATCHES[p] ? PATCHES[p].includes(t.album.title) : t.album.genre === p)))

export default (root) => {
  let now = loadouts[0], why = 'You picked this', front = null, finish = true
  root.innerHTML = `
    <aside class="slots"><h1>Loadouts</h1><div class="pick"></div></aside>
    <section class="flood">
      <header><h2></h2><p></p></header>
      <div class="plays"><h3>What plays</h3><div class="mosaic"></div><div class="chips"></div><p class="count"></p></div>
      <div class="sound"><h3>How it sounds <button class="flat">Flatten</button></h3>
        <div class="eq"><svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true"><path class="mid" d="M0 100H1000"/><path class="fill"/><path class="line"/></svg><div class="bands"></div></div>
        <div class="row"><label class="vol">Volume <input type="range" min="0" max="100" aria-label="Volume"><b></b></label>
          <div class="seg" data-k="out"><button>Shared</button><button>Exclusive</button></div>
          <div class="seg" data-k="power"><button>Overdrive</button><button>Lite</button></div></div>
        <p class="bits"></p></div>
      <div class="when"><h3>Switches on for</h3><div class="chips"></div><label class="fin"><input type="checkbox" checked> Let the current track finish first</label></div>
    </section>
    <div class="try"><span>Try it. Pretend you just opened:</span></div>`
  root.append(playerBar())
  const $ = (s) => root.querySelector(s)

  const equip = (l, because) => {
    const same = l === now
    now = l; why = because
    if (!same || !player.track) { const list = shuffled(pool(l), 7); finish && player.track ? player.after(list) : player.play(list) }
    draw()
  }

  const pick = $('.pick')
  loadouts.forEach((l, i) => {
    const b = el(`<button style="--c:${l.col}"><kbd>${i + 1}</kbd><b>${l.name}</b><span></span></button>`)
    b.onclick = () => equip(l, 'You picked this')
    pick.append(b)
  })
  addEventListener('keydown', (e) => { if (loadouts[e.key - 1] && !e.ctrlKey && !e.altKey && !e.metaKey) equip(loadouts[e.key - 1], 'You picked this') })

  const bands = $('.bands')
  BANDS.forEach((name, i) => {
    const b = el(`<label><input type="range" min="-12" max="12" step="1" aria-label="${name} Hz"><span>${name}</span></label>`)
    b.firstChild.oninput = (e) => { now.eq[i] = Number(e.target.value); sound() }
    bands.append(b)
  })
  $('.flat').onclick = () => { now.eq.fill(0); sound() }
  $('.vol input').oninput = (e) => { now.vol = Number(e.target.value); sound() }
  for (const s of root.querySelectorAll('.seg')) s.onclick = (e) => { if (e.target.matches('button')) { now[s.dataset.k] = e.target.textContent; sound() } }
  $('.fin input').onchange = (e) => (finish = e.target.checked)

  const sound = () => {
    bands.querySelectorAll('input').forEach((x, i) => { x.value = now.eq[i]; x.ariaValueText = `${now.eq[i]} dB` })
    const p = now.eq.map((v, i) => [50 + i * 100, 100 - v * 7.4])
    let d = `M0 ${p[0][1]}L${p[0]}`
    for (let i = 1; i < 10; i++) d += `C${p[i - 1][0] + 50} ${p[i - 1][1]} ${p[i][0] - 50} ${p[i][1]} ${p[i]}`
    d += `L1000 ${p[9][1]}`
    $('.line').setAttribute('d', d); $('.fill').setAttribute('d', `${d}V200H0Z`)
    $('.vol input').value = now.vol; $('.vol b').textContent = now.vol
    for (const s of root.querySelectorAll('.seg')) for (const b of s.children) b.ariaPressed = String(b.textContent === now[s.dataset.k])
    const breaks = [now.out === 'Shared' && 'shared output', now.eq.some(Boolean) && 'the EQ', now.vol < 100 && 'the volume'].filter(Boolean)
    $('.bits').textContent = breaks.length
      ? `Not bit-perfect, because of ${breaks.length > 1 ? `${breaks.slice(0, -1).join(', ')} and ${breaks.at(-1)}` : breaks[0]}.`
      : 'Bit-perfect. Nothing else can make sound on this device while it plays.'
    pick.querySelectorAll('span').forEach((s, i) => { const l = loadouts[i]; s.textContent = `${l.out}, volume ${l.vol}${l.power === 'Lite' ? ', Lite' : ''}` })
  }

  const draw = () => {
    root.style.setProperty('--c', now.col)
    pick.querySelectorAll('button').forEach((b, i) => (b.ariaPressed = String(loadouts[i] === now)))
    $('.flood h2').textContent = now.name
    $('.flood header p').textContent = player.queue[1] ? `${why}. Next: ${player.queue[player.i + 1]?.title ?? 'nothing'}` : why
    const list = pool(now), covers = [...new Set(list.map((t) => t.album))]
    $('.mosaic').innerHTML = covers.slice(0, 8).map((a) => `<img alt="${a.title}" title="${a.title}, ${a.artist}" src="${a.coverUrl}">`).join('')
    $('.count').textContent = list.length ? `${list.length} tracks from ${covers.length} albums` : 'Nothing picked, so the queue stays as it is.'
    const chips = (box, all, key, tag) => box.replaceChildren(...all.map((name) => {
      const b = el(`<button aria-pressed="${now[key].includes(name)}">${name}${tag?.(name) ?? ''}</button>`)
      b.onclick = () => {
        const has = now[key].includes(name)
        // An app can only have one loadout, so turning it on here moves it.
        if (key === 'on') for (const l of loadouts) l.on = l.on.filter((x) => x !== name)
        now[key] = has ? now[key].filter((x) => x !== name) : [...now[key], name]
        if (key === 'plays') { const next = shuffled(pool(now), 7); if (next.length) player.after(next) }
        const i = all.indexOf(name)
        draw()
        box.children[i].focus()
      }
      return b
    }))
    chips($('.plays .chips'), [...Object.keys(PATCHES), ...genres], 'plays', (x) => (PATCHES[x] ? '<i>patch</i>' : ''))
    chips($('.when .chips'), APPS, 'on', (x) => { const o = loadouts.find((l) => l !== now && l.on.includes(x)); return o ? `<i>${o.name}</i>` : '' })
    root.querySelectorAll('.try button').forEach((b) => (b.ariaPressed = String(b.dataset.app === front)))
    sound()
  }
  for (const [label, app] of [['Inkwell', 'Inkwell'], ['VS Code', 'VS Code'], ['A game', 'Any full-screen game'], ['Your headphones', 'Headphones plugged in']]) {
    const b = el(`<button data-app="${app}">${label}</button>`)
    b.onclick = () => {
      front = app
      const l = loadouts.find((x) => x.on.includes(app))
      if (l) equip(l, { 'Any full-screen game': 'Switched because a game is running', 'Headphones plugged in': 'Switched because you plugged in headphones' }[app] ?? `Switched because ${app} is in front`)
      else { why = `Nothing is set for ${label}, so this stays on`; draw() }
    }
    $('.try').append(b)
  }
  player.play([by('Night Market').tracks[0], ...shuffled(pool(now), 7)]); player.t = 61
  draw(); player.tell()
}
