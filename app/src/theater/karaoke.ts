// Karaoke: the line being sung, as big as it fits, filling up word by word, with the next ones waiting under it. Before the singing starts
// again there's a count of four, on the beat.
import { $, clamp, el } from '../dom'
import { player } from '../player'
import { beats, getWords, lineNow, lookWords, noWords, over, pause, sung, toLine, words, wordSubs, wordTime, type Beat } from '../words'
import { known } from './mood'

interface Row { i: number; box: HTMLElement; bits: HTMLElement[]; beat: Beat[]; to: string }
export function karaoke(root: HTMLElement) {
  const box = el`<div class="sing" hidden><div class="intro"><h2></h2><p></p><i></i></div><div class="dots">${''}</div><div class="reel"></div></div>`, card = $('.intro', box), four = $('.dots', box), page = $('.reel', box)
  four.append(...Array.from({ length: 4 }, () => document.createElement('i')))
  // Under the bar, or its buttons couldn't be clicked.
  $('footer', root).before(box)
  let on = false, rows: Row[] = [], shown = '', lit = -2, of = -1, count = -1, flat = false
  /** The next line there's something to sing on. */
  const after = (i: number) => { for (let k = i + 1; k < words.lines.length; k++) if (words.lines[k].text) return k; return -1 }
  const make = (i: number): Row => {
    const l = words.lines[i], beat = beats(i), b = beat.length ? beat : [{ at: l.at ?? 0, from: 0 }], e = el`<button class="verse" tabindex="-1"></button>`, bits: HTMLElement[] = []
    b.forEach((w, k) => {
      const say = l.text.slice(k ? w.from : 0, b[k + 1]?.from), word = el`<span>${say.trim()}<i aria-hidden="true">${say.trim()}</i></span>`
      bits.push(word); e.append(word, /\s$/.test(say) ? ' ' : '')
    })
    e.onclick = () => toLine(l)
    page.append(e)
    return { i, box: e, bits, beat: b, to: '' }
  }
  const go = (r: Row, y: number, k: number, how: string) => { const to = `translate(-50%, ${Math.round(y - r.box.offsetHeight / 2)}px) scale(${k})`; if (r.to !== to) r.box.style.transform = r.to = to; r.box.className = `verse ${how}` }
  /** Puts the line that's on in the middle and the next two under it. `wait` is while it's only about to start. */
  const place = (i: number, rest: boolean) => {
    const want = i < 0 ? [] : [i, after(i), ...(rest ? [] : [after(after(i))])].filter((k, n, l) => k >= 0 && l.indexOf(k) === n), old = rows.filter((r) => !want.includes(r.i))
    rows = want.map((k) => rows.find((r) => r.i === k) ?? make(k))
    const H = box.clientHeight, mid = H * (rest ? 0.68 : 0.45), size = parseFloat(getComputedStyle(page).fontSize)
    for (const r of rows) if (!r.to) { r.box.style.transition = 'none'; go(r, H * 0.95, 0.42, 'far'); void r.box.offsetHeight; r.box.style.transition = '' }
    let y = mid
    rows.forEach((r, n) => {
      const k = n || rest ? (n + Number(rest) > 1 ? 0.42 : 0.52) : 1, h = r.box.offsetHeight * k
      y += h / 2
      if (!n) y = mid
      go(r, y, k, n || rest ? (n + Number(rest) > 1 ? 'far' : 'next') : 'on')
      y += h / 2 + size * 0.42
    })
    for (const r of old) { go(r, rows.length && r.i < rows[0].i ? H * 0.14 : H * 0.95, 0.5, 'gone'); setTimeout(() => r.box.remove(), 600) }
  }
  const clear = () => { rows = []; shown = ''; lit = -2; of = -1; page.replaceChildren() }
  /** Lyrics without times can only be read, and what's missing can only be said. */
  const still = () => {
    clear(); flat = true
    four.hidden = true; count = -1
    if (words.lines.length) page.replaceChildren(el`<div class="sheet"></div>`), $('.sheet', page).append(...words.lines.map((l) => el`<p>${l.text || ' '}</p>`))
    else { const { say, act } = noWords(), p = el`<div class="nothing"><p>${player.pod ? 'Episodes have no lyrics.' : say}</p></div>`; if (act && !player.pod) { const b = el`<button>${act.say}</button>`; b.onclick = act.run; p.append(b) } page.replaceChildren(p) }
    card.classList.remove('on')
  }
  const build = () => { if (!on) return; if (words.lines.some((l) => l.at !== null)) { flat = false; clear(); draw() } else still() }
  wordSubs.add(build)

  /** Called for every picture the Theater draws, but only touches what's different. */
  const draw = () => {
    if (!on) return
    if (!player.pod) lookWords(box)
    if (flat || !words.lines.length) return
    const t = wordTime(), now = lineNow(), l = words.lines[now], cur = rows.find((r) => r.i === now), quiet = now < 0 || pause(now, cur?.beat ?? beats(now)), next = after(now), wait = quiet && next >= 0 ? words.lines[next].at! - t : 0
    const beat = clamp(known.score?.tempo ? 60 / known.score.tempo : 0.6, 0.34, 1), soon = quiet && next >= 0 && wait < beat * 4.4, rest = quiet && !soon, i = quiet ? next : now
    const say = `${i} ${rest}`
    if (say !== shown) { shown = say; lit = -2; place(i, rest); card.classList.toggle('on', rest); if (rest) { const s = player.track; $('h2', card).textContent = s?.title ?? ''; $('p', card).textContent = s?.artist ?? '' } }
    // How long there is still to wait, from wherever the last line ended.
    if (rest && next >= 0) { const from = now < 0 ? 0 : (l?.end ?? l?.at ?? 0); card.style.setProperty('--at-far', clamp((t - from) / Math.max(1, words.lines[next].at! - from), 0, 1).toFixed(4)) }
    card.classList.toggle('ends', rest && next < 0)
    const left = soon && wait > 0 ? Math.min(4, Math.ceil(wait / beat)) : 0
    if (left !== count) { count = left; four.hidden = !left; [...four.children].forEach((e, k) => e.classList.toggle('on', k < left)); if (left && rows[0]) four.style.top = `${box.clientHeight * 0.45 - rows[0].box.offsetHeight / 2 - 46}px` }
    const r = rows[0]
    if (!r || rest) return
    const k = quiet ? -1 : over(l) ? r.bits.length : sung(r.beat)
    if (k !== lit || of !== r.i) { lit = k; of = r.i; r.bits.forEach((e, j) => { e.className = j < k ? 'was' : j === k ? 'now' : ''; e.style.setProperty('--at-fill', j < k ? '110%' : '-10%') }) }
    if (k >= 0 && k < r.bits.length) {
      const from = r.beat[k].at, to = r.beat[k + 1]?.at ?? Math.min(l.end ?? Infinity, from + Math.max(0.4, r.beat.length > 1 ? (from - r.beat[0].at) / (r.beat.length - 1) : 1))
      r.bits[k].style.setProperty('--at-fill', `${(clamp((t - from) / Math.max(0.08, to - from), 0, 1) * 120 - 10).toFixed(1)}%`)
    }
  }
  return {
    draw, track() { if (on) { getWords(); build() } }, size() { if (on && !flat) { shown = ''; draw() } },
    show(v: boolean) { if (v === on) return; on = v; box.hidden = !v; root.classList.toggle('singing', v); if (v) { getWords(); build() } else clear() },
  }
}
