// Radio: your stations along a dial, a way to find more, and what they've been playing.
import { pastMenu, stationMenu } from '../actions'
import { $, $$, el, html, icon, many, rows } from '../dom'
import { backend, type Station } from '../backend'
import { cover, genreOf, lib, type Album } from '../library'
import { onMenu, openMenu } from '../menu'
import { parts, plain, player } from '../player'
import { fromAddress, GENRES, isAddress, logo, place, places, radio, sent, type Past } from '../radio'
import { moves } from '../store'
import type { View } from './view'

/** How far apart stations are on the dial. */
const STEP = 104, CARD = 74
export const hour = (s: number) => { const d = new Date(s * 1000), today = d.toDateString() === new Date().toDateString(); return today ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { weekday: 'short', day: 'numeric' }) }
/** How a station's coming in, in words. */
export const signal = () => ({ off: '', tuning: 'Tuning in…', on: '', waiting: 'Lost it. Trying again…' })[player.signal]
const letters = (name: string) => (name.match(/[\p{L}\p{N}]+/gu) ?? ['?']).slice(0, 2).map((w) => w[0].toUpperCase()).join('')

export function radioPane(box: HTMLElement): View {
  box.append(
    el`<div class="dial"><div class="air"><b class="sign"></b><p role="status"></p><button class="own">Back to your songs</button></div><div class="band"><div class="run"><i class="nd"></i></div></div></div>`,
    el`<form class="tl"><input type="search" placeholder="Name, kind of music or address" aria-label="Find a station" maxlength="300"><select aria-label="Country"><option value="">Anywhere</option>${places().map((c) => html`<option value="${c}">${place(c)}</option>`)}</select><button>${icon.find}<span>Find</span></button><button type="button" class="off" hidden>${icon.close}<span>Back</span></button></form>`,
    el`<div class="out"><p class="say" role="status"></p><div class="gens">${GENRES.map(([say, tag]) => html`<button data-tag="${tag}"><b>${say}</b><span></span></button>`)}</div><div class="res"></div></div>`,
    el`<section class="log" aria-label="Heard on the radio"><h2>Heard on the radio</h2><div class="ll"></div></section>`,
  )
  const run = $('.run', box), band = $('.band', box), needle = $('.nd', box), sign = $('.sign', box), state = $('.air p', box), form = $<HTMLFormElement>('form', box), q = $<HTMLInputElement>('input', box), where = $<HTMLSelectElement>('select', box), off = $('.off', box), say = $('.say', box), gens = $('.gens', box), res = $('.res', box), logBox = $('.ll', box)

  // ---- the dial
  let slots: Station[] = [], drawn = ''
  const dial = () => {
    const on = player.live?.s, extra = on && !radio.kept(on)
    // One that's playing but isn't kept gets a place at the front, until it's kept or gone.
    slots = [...(extra ? [on] : []), ...player.kept]
    const key = JSON.stringify([extra, slots.map((s) => [s.url, s.name, s.cover])])
    if (key !== drawn) {
      drawn = key
      for (const b of $$('.sta, .none', run)) b.remove()
      run.style.width = slots.length ? `${slots.length * STEP}px` : ''
      run.append(...(slots.length ? slots.map((s, i) => {
        const b = el`<button class="sta ${extra && !i && 'new'}" title="${s.name}"><span class="lg"><img alt="" src="${s.cover && backend.cover(s.cover, 128)}" ${!s.cover && html`hidden`}><u>${letters(s.name)}</u></span><b>${s.name}</b></button>`
        b.onclick = () => radio.play(s)
        b.onkeydown = (e) => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!by || e.ctrlKey || e.shiftKey) return; e.preventDefault(); if (e.altKey) radio.move(s, by); ($$('.sta', run)[i + by] as HTMLElement | undefined)?.focus() }
        onMenu(b, () => stationMenu(s))
        return b
      }) : [el`<p class="none">Nothing on the dial yet. Find a station below, and its heart puts it here.</p>`]))
    }
    const at = slots.findIndex((s) => radio.on(s))
    $$('.sta', run).forEach((b, i) => { b.classList.toggle('on', i === at); b.ariaPressed = String(i === at && player.on) })
    needle.hidden = at < 0
    if (at < 0) return
    needle.style.transition = moves() ? '' : 'none'
    const to = `translateX(${at * STEP + STEP / 2}px)`
    if (needle.style.transform === to) return
    needle.style.transform = to
    if (at * STEP < band.scrollLeft || (at + 1) * STEP > band.scrollLeft + band.clientWidth) band.scrollLeft = (at + 0.5) * STEP - band.clientWidth / 2
  }
  band.addEventListener('wheel', (e) => { if (e.deltaY && run.offsetWidth > band.clientWidth) { e.preventDefault(); band.scrollLeft += e.deltaY } }, { passive: false })
  $('.own', box).onclick = () => player.leave()
  const lamp = () => {
    const l = player.live, s = player.signal, a = l?.about, how = a && [a.codec, a.kbps ? `${a.kbps} kbps` : ''].filter(Boolean).join(' ')
    sign.textContent = s === 'on' ? 'On air' : 'Off air'; sign.classList.toggle('lit', s === 'on')
    const text = !l ? 'Pick a station' : signal() || (s === 'on' ? how || '' : 'Paused')
    if (state.textContent !== text) state.textContent = text
    $('.own', box).hidden = !l || !player.queue.length
  }

  // ---- finding
  let across = 1
  const list = rows(res, {
    h: CARD,
    make(i) {
      if (i * across >= radio.found.length) { const r = el`<div class="sr"><button class="bt">${radio.busy ? 'Looking…' : 'Show more'}</button></div>`; $('button', r).onclick = () => { if (!radio.busy) void radio.find(radio.asked!, true) }; return r }
      const r = el`<div class="sr" style="--at-across:${across}"></div>`
      r.append(...radio.found.slice(i * across, (i + 1) * across).map(card))
      return r
    },
    mark(r) { for (const c of $$('.sn', r)) { const s = byUrl.get(c.dataset.url!); if (!s) continue; const kept = !!radio.kept(s), h = $('.ht', c); c.classList.toggle('on', radio.on(s)); h.classList.toggle('lit', kept); h.ariaLabel = kept ? `Take ${s.name} off the dial` : `Put ${s.name} on the dial`; h.title = kept ? 'Take it off the dial' : 'Put it on the dial' } },
  })
  let byUrl = new Map<string, Station>()
  const card = (s: Station) => {
    const c = el`<div class="sn" data-url="${s.url}"><button class="go" title="${s.name}"><span class="lg"><img alt="" hidden><u>${letters(s.name)}</u></span><span class="tx"><b>${s.name}</b><small>${s.tags || 'Radio'}</small><small>${sent(s)}</small></span></button><button class="ht">♥</button></div>`, img = $<HTMLImageElement>('img', c)
    $('.go', c).onclick = () => radio.play(s)
    $('.ht', c).onclick = () => void radio.heart(s)
    onMenu(c, () => stationMenu(s))
    void logo(radio.kept(s) ?? s, () => c.isConnected).then((l) => { if (l) { img.src = backend.cover(l.cover, 128); img.hidden = false } })
    return c
  }
  const lay = () => { const w = res.clientWidth - 8; across = Math.max(1, Math.floor(w / 290)); list.set(Math.ceil(radio.found.length / across) + Number(radio.more), CARD) }
  /** Each kind of music wears covers from your own albums of that kind, if you have any. */
  const wear = () => {
    const l = new Map<string, Set<Album>>()
    for (const t of lib.all) for (const g of genreOf(t).split(/[;/,]/)) { const k = plain(g); let s = l.get(k); if (!s) l.set(k, (s = new Set())); if (s.size < 3) s.add(t.album) }
    for (const b of $$('button', gens)) $('span', b).replaceChildren(...[...(l.get(plain(b.dataset.tag!)) ?? [])].map((a) => el`<img alt="" src="${cover(a)}">`))
  }
  /** What's being looked at, when it wasn't typed. */
  const hint = () => { const a = radio.asked; q.placeholder = (a?.tag && GENRES.find((g) => g[1] === a.tag)?.[0]) || 'Name, kind of music or address' }
  const found = () => {
    const a = radio.asked, n = radio.found.length
    gens.hidden = !!a; res.hidden = !a; off.hidden = !a
    hint()
    byUrl = new Map(radio.found.map((s) => [s.url, s]))
    say.replaceChildren(...(!a ? ['Or start with a kind of music. Stations come from Radio Browser, a free directory that anyone can add to. It’s only asked when you search.']
      : radio.why ? [`${radio.why.charAt(0).toUpperCase()}${radio.why.slice(1)}. `, again()] : radio.busy && !n ? ['Looking…'] : n ? [`${many(n, 'station')}${radio.more ? ' so far' : ''}, the most listened to first.`] : ['Nothing by that name. Try fewer words, or anywhere instead of one country.']))
    if (a) { const top = res.scrollTop; lay(); res.scrollTop = top; list.paint() }
  }
  const again = () => { const b = el`<button type="button" class="bt">Try again</button>`; b.onclick = () => void radio.find(radio.asked!); return b }
  form.onsubmit = (e) => {
    e.preventDefault()
    const s = q.value.trim()
    if (isAddress(s)) { radio.play(fromAddress(s)); q.value = ''; return }
    if (s || where.value) { res.scrollTop = 0; void radio.find({ q: s, tag: '', country: where.value }) } else radio.forget()
  }
  where.onchange = () => { const a = radio.asked; if (a || where.value) { res.scrollTop = 0; void radio.find({ q: q.value.trim(), tag: a?.tag && !q.value.trim() ? a.tag : '', country: where.value }) } }
  q.onkeydown = (e) => { if (e.key === 'Escape' && (q.value || radio.asked)) { e.stopPropagation(); q.value = ''; radio.forget() } }
  off.onclick = () => { q.value = ''; where.value = ''; radio.forget() }
  for (const b of $$('button', gens)) b.onclick = () => { res.scrollTop = 0; void radio.find({ q: '', tag: b.dataset.tag!, country: where.value }) }

  // ---- what's been on
  const log = rows(logBox, { h: 52, make(i) {
    const p: Past = radio.log[i], { title, artist } = parts(p.name)
    const b = el`<button class="hp" title="${p.name}"><u>${hour(p.at)}</u><img alt="" src="${p.cover && backend.cover(p.cover, 128)}" ${!p.cover && html`hidden`}><span><b>${title}</b><small>${artist || p.from}</small></span></button>`
    b.onclick = () => openMenu(pastMenu(p), b)
    onMenu(b, () => pastMenu(p))
    return b
  } })
  const past = () => { const was = box.classList.contains('bare'); box.classList.toggle('bare', !radio.log.length); log.set(radio.log.length); if (was && radio.log.length) lay() }

  radio.subs.add((what) => { if (!box.offsetWidth) return; if (what === 'log') past(); else if (what === 'found') found(); else { dial(); list.paint() } })
  const all = () => { wear(); dial(); lamp(); found(); past() }
  return { track() { dial(); lamp(); list.paint() }, tick: lamp, fresh: all, size() { box.classList.toggle('thin', box.offsetWidth < 700); box.classList.toggle('low', box.offsetHeight < 330); box.classList.toggle('slight', box.offsetWidth < 440); lay(); all() } }
}
