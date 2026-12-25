// Making a smart playlist: a few rules, with what they find shown as you go.
import { $, $$, el, html, icon, long, many } from './dom'
import { COLUMNS, cover, keyNames, lib, total, type SortKey } from './library'
import { suggest } from './native'
import { FIELDS, type Field, type List, type Op, type Rule, type Smart } from './smart'

export function editSmart(from?: List) {
  const s: Smart = from?.smart ? structuredClone(from.smart) : { all: true, rules: [{ f: 'genre', op: 'is', v: lib.all[0]?.genre ?? '' }], by: 'artist', down: false, most: 0 }
  const d = el<HTMLDialogElement>`<dialog class="smart" aria-label="Smart playlist"><header><input type="text" maxlength="120" aria-label="Name" placeholder="Name"><button class="no">Cancel</button><button class="yes">Save</button></header>
    <div class="how">Songs that fit <select aria-label="How many rules have to fit"><option value="all">every rule</option><option value="any">any rule</option></select></div><div class="rules"></div><button class="more">${icon.add} Add rule</button>
    <div class="how">In order of <select aria-label="Order">${COLUMNS.map((c) => html`<option value="${c.k}">${c.name.toLowerCase()}</option>`)}<option value="random">random</option></select><select class="way" aria-label="Which way"><option value="up">lowest first</option><option value="down">highest first</option></select> and keep <input type="number" min="0" max="100000" aria-label="How many songs to keep"> <span>songs (0 is all)</span></div>
    <div class="found"><p role="status"></p><div></div></div></dialog>`
  const name = $<HTMLInputElement>('header input', d), rules = $('.rules', d), [fit, by, way] = $$<HTMLSelectElement>('.how select', d), most = $<HTMLInputElement>('.how input', d), says = $('.found p', d), shows = $('.found div', d)
  name.value = from?.name ?? ''; fit.value = s.all ? 'all' : 'any'; by.value = s.by; way.value = s.down ? 'down' : 'up'; most.value = String(s.most)
  const sorted = (of: 'genre' | 'artist') => { let l: string[] | null = null; return () => (l ??= [...new Set(lib.all.map((t) => t[of]))].filter(Boolean).sort()) }, genres = sorted('genre'), artists = sorted('artist')
  let wait = 0
  const count = () => {
    clearTimeout(wait)
    wait = window.setTimeout(() => {
      const l = lib.gather(s), albums = [...new Set(l.map((t) => t.album))]
      says.textContent = l.length ? `${many(l.length, 'song')}, ${long(total(l))}` : 'Nothing fits yet.'
      shows.replaceChildren(...albums.slice(0, 14).map((a) => el`<img alt="" title="${a.title}" src="${cover(a)}">`))
    }, 60)
  }
  const row = (r: Rule) => {
    const e = el`<div class="rule"><select aria-label="What">${Object.entries(FIELDS).map(([k, f]) => html`<option value="${k}">${f.name}</option>`)}</select><select aria-label="How"></select><span></span><button aria-label="Remove rule" title="Remove rule">${icon.close}</button></div>`
    const [f, op] = $$<HTMLSelectElement>('select', e), at = $('span', e)
    const fill = () => {
      const x = FIELDS[r.f], words = 'is' in x.ops
      op.replaceChildren(...Object.entries(x.ops).map(([k, say]) => el`<option value="${k}">${say}</option>`)); op.value = r.op
      const v = r.op === 'yes' || r.op === 'no' ? null : el<HTMLInputElement>`<input type="${words ? 'text' : 'number'}" min="0" aria-label="${x.name}">`
      if (v) { const known = { genre: genres, artist: artists, key: () => keyNames }[r.f as string]; if (known) suggest(v, known); v.value = String(r.v); v.oninput = () => { r.v = words ? v.value : Number(v.value); count() } }
      at.replaceChildren(...(v ? [v] : []), ...(x.unit ? [el`<small>${x.unit}</small>`] : []))
    }
    f.value = r.f
    f.onchange = () => { const was = FIELDS[r.f].ops; r.f = f.value as Field; const x = FIELDS[r.f].ops; if (!(r.op in x)) r.op = Object.keys(x)[0] as Op; if (Object.keys(was).join() !== Object.keys(x).join()) r.v = 'is' in x ? '' : r.f === 'rating' ? 4 : 'within' in x ? 30 : r.f === 'energy' ? 70 : 0; fill(); count() }
    op.onchange = () => { r.op = op.value as Op; fill(); count() }
    $('button', e).onclick = () => { s.rules.splice(s.rules.indexOf(r), 1); e.remove(); count() }
    fill()
    return e
  }
  rules.append(...s.rules.map(row))
  $('.more', d).onclick = () => { const r: Rule = { f: 'rating', op: '>=', v: 4 }; s.rules.push(r); rules.append(row(r)); $('select', rules.lastElementChild!).focus(); count() }
  fit.onchange = () => { s.all = fit.value === 'all'; count() }
  const ways = () => (way.hidden = s.by === 'random')
  by.onchange = () => { s.by = by.value as SortKey | 'random'; ways(); count() }
  way.onchange = () => { s.down = way.value === 'down'; count() }
  most.oninput = () => { s.most = Math.max(0, Math.round(Number(most.value)) || 0); count() }
  $('.no', d).onclick = () => d.close()
  $('.yes', d).onclick = () => { if (!name.value.trim()) return name.focus(); void lib.keepList({ id: from && from.id > 0 ? from.id : null, name: name.value.trim(), smart: s, ids: [] }).then((l) => { if (l) { d.close(); lib.only('list', l) } }) }
  d.onclose = () => { clearTimeout(wait); d.remove() }
  document.body.append(d)
  ways(); count()
  d.showModal()
  name.focus()
}
