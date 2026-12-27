// Podcasts: the shows you follow, each with a skyline of its episodes, one show at a time with its notes, and a way to find more.
import { episodeMenu, pacing, showMenu } from '../actions'
import { backend, type Episode, type Fetch, type Found, type Show } from '../backend'
import { $, $$, el, fit, html, icon, long, many, rows } from '../dom'
import { onMenu, openMenu } from '../menu'
import { notesFor, notesOf } from '../notes'
import { player } from '../player'
import { art, KINDS, pods, times } from '../podcasts'
import { isAddress } from '../radio'
import { setPrefs, store } from '../store'
import { ink } from '../theme'
import type { View } from './view'

const DAY = 86400000
/** When something came out. */
export const day = (s: number) => {
  if (!s) return ''
  const d = new Date(s * 1000), now = new Date(), ago = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / DAY)
  return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : d.toLocaleDateString([], { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }) })
}
/** How long it is, or how much of it is left. */
export const left = (e: Episode) => (!e.secs ? '' : e.place ? `${long(Math.max(60, e.secs - e.place))} left` : long(Math.max(60, e.secs)))
const letters = (name: string) => (name.match(/[\p{L}\p{N}]+/gu) ?? ['?']).slice(0, 2).map((w) => w[0].toUpperCase()).join('')
/** How far apart the bars are: enough for the latest 60 to fill the width, within reason. */
const apart = (w: number) => Math.max(10, Math.min(18, w / 60))

/** A bar for each episode, oldest on the left: as tall as it's long, dimmed as far as it's been heard. New ones have a spark on top, and
 *  the ones on this PC stand on a line. */
function skyline(cv: HTMLCanvasElement, l: Show['strip'], on = -1) {
  if (!cv.offsetWidth) return
  const [c, w, h] = fit(cv), step = apart(w), BAR = step * 0.7, some = l.slice(0, Math.floor(w / step)).reverse(), most = Math.max(600, ...some.map((x) => x[1])), room = h - 10
  const rest = ink('accent'), heard = ink('line'), spark = ink('wave-head'), here = ink('wave-played')
  some.forEach(([id, secs, part, flags], i) => {
    const x = i * step, tall = Math.max(5, room * (secs ? (secs / most) ** 0.6 : 0.3)), top = h - 4 - tall, gone = flags & 1 ? tall : tall * part
    c.fillStyle = rest; c.fillRect(x, top, BAR, tall - gone)
    c.fillStyle = heard; c.fillRect(x, h - 4 - gone, BAR, gone)
    if (flags & 2) { c.fillStyle = spark; c.fillRect(x, top - 5, BAR, 3) }
    if (flags & 4) { c.fillStyle = here; c.fillRect(x, h - 2, BAR, 2) }
    if (id === on) { c.strokeStyle = here; c.lineWidth = 1.5; c.strokeRect(x - 1, top - 1, BAR + 2, tall + 2) }
  })
}
const SKY = 'A bar for each episode, the newest on the right. Taller is longer, and dimmer is heard.'

export function podsPane(box: HTMLElement): View {
  box.append(
    el`<form class="tl"><button type="button" class="off" hidden>${icon.prev}<span>Back</span></button><input type="search" placeholder="Name, person, subject or address" aria-label="Find a podcast" maxlength="500"><button>${icon.find}<span>Find</span></button><button type="button" class="new off" aria-label="Look for new episodes" title="Check for new episodes">${icon.undo}<span>Look for new</span></button><button type="button" class="more off" aria-label="More" aria-haspopup="menu">${icon.dots}</button></form>`,
    el`<div class="out"><p class="say" role="status"></p><div class="kinds">${KINDS.map(([say, k]) => html`<button data-k="${k}"><b>${say}</b></button>`)}</div><div class="res" hidden></div><div class="shelf"></div>
      <div class="page" hidden><header><span class="lg"><img alt="" hidden><u></u></span><div class="who"><h2></h2><p class="by"></p><div class="do"></div></div><canvas title="${SKY}"></canvas></header><div class="fil"><div class="seg" role="group" aria-label="Which episodes">${[['all', 'All'], ['left', 'Not heard'], ['got', 'Downloaded']].map(([k, say]) => html`<button data-f="${k}">${say}</button>`)}</div><button class="ord"></button></div><div class="eps"></div></div></div>`,
    el`<section class="side"><h2></h2><div class="wl"></div><div class="nt" tabindex="0"></div></section>`,
  )
  const form = $<HTMLFormElement>('form', box), q = $<HTMLInputElement>('input', box), back = $('.tl .off', box), fresh = $('.new', box), more = $('.more', box), say = $('.say', box), kinds = $('.kinds', box), res = $('.res', box), shelf = $('.shelf', box), page = $('.page', box), eps = $('.eps', box), sideHead = $('.side h2', box), waitBox = $('.wl', box), noteBox = $('.nt', box), order = $('.ord', box), sky = $<HTMLCanvasElement>('.page canvas', box), act = $('.do', box)
  const face = (e: HTMLElement, name: string, cover: string, url: string) => {
    const img = $<HTMLImageElement>('img', e)
    $('u', e).textContent = letters(name)
    img.hidden = !cover
    if (cover) img.src = backend.cover(cover, 128); else void art(url, () => e.isConnected).then((l) => { if (l && e.dataset.of === url) { img.src = backend.cover(l.cover, 128); img.hidden = false } })
    e.dataset.of = url
  }

  // ---- the shows you follow
  let shown: Show[] = []
  const list = rows(shelf, { h: 92, make(i) {
    const s = shown[i], r = el`<div class="sw"><button class="go" title="${s.name}"><span class="lg"><img alt="" hidden><u></u></span><span class="tx"><b>${s.name}</b><small class="how"></small><small>${s.trouble ? 'Couldn’t be reached last time' : [s.by, s.last && day(s.last)].filter(Boolean).join(', ')}</small></span></button><canvas title="${SKY}"></canvas></div>`
    face($('.lg', r), s.name, s.cover, s.art)
    $('.go', r).onclick = () => pods.see(s)
    $('canvas', r).onclick = () => pods.see(s)
    onMenu(r, () => showMenu(pods.show(s.id) ?? s))
    return r
  }, mark(r, i) {
    const s = pods.show(shown[i].id) ?? shown[i], on = player.pod?.show.id === s.id ? player.pod.e.id : -1, how = [s.fresh && `${s.fresh} new`, s.left ? `${s.left} to hear` : s.count ? 'All heard' : 'No episodes yet'].filter(Boolean).join(', '), key = `${JSON.stringify(s.strip)}${on}${r.offsetWidth}`
    r.classList.toggle('on', on > 0)
    $('.how', r).textContent = how; $('.how', r).classList.toggle('new', s.fresh > 0)
    if (r.dataset.drawn !== key) { skyline($('canvas', r), s.strip, on); r.dataset.drawn = key }
  } })

  // ---- finding
  let across = 1
  const cards = rows(res, { h: 92, make(i) {
    const r = el`<div class="sr" style="--at-across:${across}"></div>`
    r.append(...pods.found.slice(i * across, (i + 1) * across).map(card))
    return r
  } })
  const card = (f: Found) => {
    const has = !!pods.follows(f.url), c = el`<div class="fc"><button class="go" title="${f.name}"><span class="lg"><img alt="" hidden><u></u></span><span class="tx"><b>${f.name}</b><small>${f.by}</small><small>${[f.kind, f.count && many(f.count, 'episode')].filter(Boolean).join(', ')}</small></span></button><button class="fo ${has && 'has'}" ${pods.joining.has(f.url) && html`disabled`}>${has ? 'Open' : pods.joining.has(f.url) ? 'Wait…' : 'Follow'}</button></div>`
    face($('.lg', c), f.name, '', f.art)
    $('.go', c).onclick = () => pods.peek(f.url, f)
    $('.fo', c).onclick = () => (has ? pods.peek(f.url, f) : void pods.follow(f.url, f.name))
    return c
  }

  // ---- one show
  let which = 'all', old = false, of = '', l: Episode[] = [], pick: Episode | null = null, reads = false
  const line = (e: Episode, job: Fetch | undefined) => job ? (job.state === 'waiting' ? 'Waiting to download' : `Downloading${job.of ? `, ${Math.min(99, Math.round((job.done / job.of) * 100))}%` : ''}${pods.due(e) ? ', then it plays' : ''}`) : [day(e.at), e.season && e.no ? `season ${e.season}, episode ${e.no}` : e.no ? `episode ${e.no}` : '', e.heard && !e.place ? 'heard' : left(e)].filter(Boolean).join(', ')
  const episodes = rows(eps, { h: 60, make(i) {
    const e = l[i], r = el`<div class="er"><button class="pb"></button><button class="et" title="${e.title}"><b>${e.title}</b><small></small></button><button class="dl"></button><i></i></div>`
    $('.pb', r).onclick = () => { const x = l[i]; if (pods.jobs.has(x.id) && !pods.due(x)) pods.play(x); else if (pods.jobs.has(x.id)) pods.stop(x); else pods.play(x) }
    $('.et', r).onclick = () => { pick = l[i]; reads = true; side(); episodes.paint() }
    $('.et', r).ondblclick = () => pods.play(l[i])
    $('.dl', r).onclick = () => { const x = l[i]; if (pods.jobs.has(x.id)) pods.stop(x); else if (x.got) openMenu(episodeMenu(x), $('.dl', r)); else pods.fetch(x) }
    onMenu(r, () => (pods.open?.id ? episodeMenu(l[i]) : null))
    return r
  }, mark(r, i) {
    const e = l[i], job = pods.jobs.get(e.id), on = pods.on(e), plays = on && player.on, own = !!pods.open?.id, small = $('small', r), pb = $('.pb', r), dl = $('.dl', r), text = line(e, job), part = job ? (job.of ? job.done / job.of : 0) : e.secs ? e.place / e.secs : 0
    r.classList.toggle('on', on); r.classList.toggle('heard', e.heard && !e.place && !on); r.classList.toggle('fresh', e.fresh); r.classList.toggle('pick', pick?.id === e.id); r.classList.toggle('job', !!job)
    if (small.textContent !== text) small.textContent = text
    const face = plays ? 'pause' : 'play', what = job ? 'close' : e.got ? 'tick' : 'down'
    pb.hidden = dl.hidden = !own
    if (pb.dataset.of !== face) { pb.dataset.of = face; pb.innerHTML = icon[face].html }
    pb.ariaLabel = `${plays ? 'Pause' : 'Play'} ${e.title}`; pb.title = plays ? 'Pause' : e.got ? 'Play' : 'Download and play'
    if (dl.dataset.of !== what) { dl.dataset.of = what; dl.innerHTML = icon[what].html }
    dl.title = job ? 'Stop downloading' : e.got ? 'It’s on this PC' : `Download${e.size > 1e6 ? `, ${Math.round(e.size / 1048576)} MB` : ''}`; dl.ariaLabel = `${dl.title}: ${e.title}`
    ;($('i', r) as HTMLElement).style.transform = `scaleX(${Math.min(1, part).toFixed(3)})`
  } })
  const strip = (): Show['strip'] => { const o = pods.open; return o?.id ? (pods.show(o.id)?.strip ?? []) : (o?.list ?? []).map((e) => [e.id, e.secs, 0, 0]) }
  sky.onclick = (v) => { const step = apart(sky.offsetWidth), n = Math.min(strip().length, Math.floor(sky.offsetWidth / step)), s = strip()[n - 1 - Math.floor(v.offsetX / step)]; if (!s) return; if (!l.some((e) => e.id === s[0])) { which = 'all'; opened() } const i = l.findIndex((e) => e.id === s[0]); if (i >= 0) { pick = l[i]; side(); episodes.show(i, true) } }
  const buttons = () => {
    const o = pods.open!, s = o.id ? pods.show(o.id) : undefined, key = `${o.url}:${s ? `${pods.speed(s)}` : pods.joining.has(o.url)}`
    if (act.dataset.of === key) return
    act.dataset.of = key
    if (!s) { const b = el<HTMLButtonElement>`<button class="main" ${(pods.joining.has(o.url) || !!o.why) && html`disabled`}>${pods.joining.has(o.url) ? 'Following…' : 'Follow'}</button>`; b.onclick = () => void pods.follow(o.url, o.name); act.replaceChildren(b); return }
    const a = el`<button aria-haspopup="menu" title="Speed">${times(pods.speed(s))}</button>`, m = el`<button aria-haspopup="menu">More…</button>`
    a.onclick = () => openMenu({ title: 'How fast', items: pacing(pods.show(s.id) ?? s) }, a)
    m.onclick = () => openMenu(showMenu(pods.show(s.id) ?? s), m)
    act.replaceChildren(a, m)
  }
  /** Everything on a show's page. */
  const opened = () => {
    const o = pods.open
    if (!o) return
    if (of !== o.url) { of = o.url; which = 'all'; pick = null; reads = false; old = !!(o.id && pods.show(o.id)?.serial); eps.scrollTop = 0; act.dataset.of = '' }
    const all = o.list ?? [], fits: Record<string, Episode[]> = { all, left: all.filter((e) => !e.heard), got: all.filter((e) => e.got) }
    l = fits[which]; if (old) l = [...l].reverse()
    if (pick) pick = all.find((e) => e.id === pick!.id) ?? null
    face($('.page .lg', box), o.name, o.cover, o.art)
    $('.who h2', box).textContent = o.name; $('.by', box).textContent = o.by
    buttons()
    $('.fil', box).hidden = !o.id
    for (const b of $$('[data-f]', box)) { b.ariaPressed = String(b.dataset.f === which); const n = fits[b.dataset.f!].length; b.textContent = `${{ all: 'All', left: 'Not heard', got: 'Downloaded' }[b.dataset.f!]} ${n.toLocaleString()}` }
    order.textContent = old ? 'Oldest first' : 'Newest first'
    const top = eps.scrollTop
    episodes.set(l.length); eps.scrollTop = top; episodes.paint()
    $('.none', eps)?.remove()
    if (!l.length) { const p = el`<p class="none">${o.why ? `${o.why.charAt(0).toUpperCase()}${o.why.slice(1)}. ` : !o.list ? 'Fetching it…' : which === 'left' ? 'You’ve heard them all.' : which === 'got' ? 'None of these are on this PC.' : 'There’s nothing in this one yet.'}</p>`; eps.append(p) }
    skyline(sky, strip(), player.pod?.e.id)
  }
  for (const b of $$('[data-f]', box)) b.onclick = () => { which = b.dataset.f!; eps.scrollTop = 0; opened() }
  order.onclick = () => { old = !old; eps.scrollTop = 0; opened() }

  // ---- beside it: what there is to hear, or what an episode's about
  let wait: Episode[] = [], told = ''
  const waits = rows(waitBox, { h: 56, make(i) {
    const e = wait[i], s = pods.show(e.show)!, b = el`<button class="hp" title="${e.title}"><u></u><img alt="" src="${s.cover && backend.cover(s.cover, 128)}" ${!s.cover && html`hidden`}><span><b>${e.title}</b><small></small></span></button>`
    b.onclick = () => pods.play(wait[i])
    onMenu(b, () => episodeMenu(wait[i]))
    return b
  }, mark(b, i) { const e = wait[i], job = pods.jobs.get(e.id), s = pods.show(e.show); $('u', b).textContent = e.secs ? long(Math.max(60, e.secs - e.place)) : ''; $('small', b).textContent = job ? line(e, job) : `${e.place ? 'Carry on: ' : e.got ? '' : 'New: '}${s?.name ?? ''}` } })
  const side = () => {
    const o = pods.open
    box.classList.toggle('reads', !!o && reads); box.classList.toggle('one', !!o)
    waitBox.hidden = !!o; noteBox.hidden = !o
    if (!o) { told = ''; wait = pods.ahead; sideHead.textContent = 'To hear'; box.classList.toggle('bare', !wait.length); waits.set(wait.length); return }
    box.classList.remove('bare')
    const e = o.id ? pick : null, key = `${o.url}:${e?.id}:${o.about.length}`
    sideHead.textContent = e ? e.title : 'About it'
    if (key === told) return
    told = key; noteBox.scrollTop = 0
    if (!e) return noteBox.replaceChildren(notesOf(o.about || 'It doesn’t say anything about itself.', null, () => {}))
    noteBox.replaceChildren()
    void notesFor(e).then((text) => { if (told === key) noteBox.replaceChildren(notesOf(text || 'No notes came with this one.', e, (at) => { const now = pods.open?.list?.find((x) => x.id === e.id) ?? e; pods.play(now, at) })) })
  }

  // ---- which of those to show
  const all = () => {
    const o = pods.open, a = pods.asked, n = pods.shows.length, new_ = pods.shows.reduce((x, s) => x + s.fresh, 0)
    page.hidden = !o; res.hidden = !!o || !a; shelf.hidden = !!o || !!a || !n; kinds.hidden = !!o || !!a || !!n; say.hidden = !!o
    back.hidden = !o && !a
    fresh.hidden = !n; $('span', fresh).textContent = pods.looking ? `${pods.looking[0]} of ${pods.looking[1]}…` : 'Look for new'; (fresh as HTMLButtonElement).disabled = !!pods.looking
    box.classList.toggle('finds', !o && !!a)
    side()
    if (o) return opened()
    const kind = a?.kind && KINDS.find((k) => k[1] === a.kind)?.[0]
    say.textContent = a ? (pods.why ? `${pods.why.charAt(0).toUpperCase()}${pods.why.slice(1)}.` : pods.busy ? 'Looking…' : pods.found.length ? `${kind ? `${kind}: ` : ''}${many(pods.found.length, 'podcast')} in Apple’s directory.` : 'Nothing by that name. Try fewer words, or paste the address of its feed.')
      : n ? `${many(n, 'podcast')}${new_ ? `, ${many(new_, 'new episode')}` : ''}. ${store.prefs.podLook ? 'Looks for new ones by itself.' : ''}` : 'Search for one you know, paste the address of its feed, or start with a kind. Searches go to Apple’s podcast directory, and only when you ask.'
    if (a) { const w = res.clientWidth - 8, top = res.scrollTop; across = Math.max(1, Math.floor(w / 330)); cards.set(Math.ceil(pods.found.length / across)); res.scrollTop = top; cards.paint(); return }
    shown = [...pods.shows].sort((x, y) => y.last - x.last)
    const top = shelf.scrollTop
    list.set(shown.length); shelf.scrollTop = top; list.paint()
  }
  form.onsubmit = (e) => { e.preventDefault(); const s = q.value.trim(); if (!s) return pods.asked && pods.forget(); reads = false; if (isAddress(s) || /^(feed|pcast|itpc):/i.test(s)) { q.value = ''; pods.peek(s) } else { res.scrollTop = 0; void pods.find({ q: s, kind: '' }) } }
  back.onclick = () => { if (reads && box.classList.contains('thin')) { reads = false; return side() } if (pods.open) return pods.close(); q.value = ''; pods.forget() }
  q.onkeydown = (e) => { if (e.key === 'Escape' && (q.value || pods.asked || pods.open)) { e.stopPropagation(); q.value = ''; if (pods.open) pods.close(); if (pods.asked) pods.forget() } }
  fresh.onclick = () => void pods.look()
  more.onclick = () => openMenu({ items: [
    { say: 'Check automatically', on: store.prefs.podLook, run: () => setPrefs({ podLook: !store.prefs.podLook }) },
    { say: 'Download the new ones', off: !pods.wait.some((e) => e.fresh && !e.got), run: () => pods.fetch(...pods.wait.filter((e) => e.fresh && !e.got).reverse()) }, '-',
    { say: 'Import subscriptions…', run: () => void pods.read() }, { say: 'Export subscriptions…', off: !pods.shows.length, run: () => void pods.write() },
  ] }, more)
  for (const b of $$('button', kinds)) b.onclick = () => { res.scrollTop = 0; void pods.find({ q: $('b', b).textContent!, kind: b.dataset.k! }) }

  const paint = () => { if (pods.open) { episodes.paint(); skyline(sky, strip(), player.pod?.e.id) } else if (!pods.asked) list.paint(); if (!waitBox.hidden) waits.paint() }
  pods.subs.add((what) => {
    if (!box.offsetWidth) return
    if (what !== 'job') return all()
    // How an episode's getting on changes every few seconds, so only what's on screen is brought up to date.
    const o = pods.open
    if (o?.list) { const now = new Map(o.list.map((e) => [e.id, e])); l = l.map((e) => now.get(e.id) ?? e) }
    if (!o) { const now = new Map(pods.wait.map((e) => [e.id, e])); wait = wait.map((e) => now.get(e.id) ?? e) }
    paint()
  })
  let was: string | undefined
  return {
    fresh: all, track() { side(); paint(); was = undefined },
    // Only whether it's playing. Where it is comes round by itself.
    tick() { const now = `${player.pod?.e.id}:${player.on}`; if (now !== was) { was = now; paint() } },
    size() { box.classList.toggle('thin', box.offsetWidth < 700); box.classList.toggle('low', box.offsetHeight < 360); box.classList.toggle('slight', box.offsetWidth < 480); box.classList.toggle('snug', box.offsetWidth < 330); all() },
    skin() { for (const r of $$('.sw', shelf)) delete r.dataset.drawn; paint() },
  }
}
