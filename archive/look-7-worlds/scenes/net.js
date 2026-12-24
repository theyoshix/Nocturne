// A made-up internet, where every artist has a site and every playlist is a pirate board.
import './net.css'
import art from '../lunaris.png'
import { albums, artists, dock, el, fillShelf, genres, icon, long, movable, player, playlists, shuffled, time, total, tracks } from '../shared.js'
import { hash, rng } from '/src/lib/random.ts'

const slug = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const PORTAL = { Techno: 'Bring earplugs and a hard hat.', Ambient: 'Please do not wake the servers.', Synthwave: 'It is always sunset here.', Jazz: 'Open until the last chord resolves.', Electronic: 'Made by machines, for machines, about feelings.', Indie: 'Nobody has heard of us. Tell no one.', Classical: 'Four hundred years of bangers.' }
const TAGS = ['Now with 40% more noise.', 'Best heard after midnight.', 'We do not answer mail.', 'Signed to nobody. Owned by nobody.', 'This site is best viewed loud.', 'Do not trust the other fan page.', 'Tour cancelled due to weather on the Moon.', 'Turn your lights off first.']
const NEWS = ['The basement flooded. We sampled it.', 'New record is done. It is mostly bass.', 'Somebody stole the van again. Reward: one tambourine.', 'We found the lost tapes. They were behind the fridge.', 'Our drummer has been replaced by a slightly newer drummer.', 'Rehearsal is at nine. Bring your own electricity.', 'The site was down because we unplugged it to plug in an amp.', 'Yes, the third track is meant to sound like that.']
const FANS = ['voltgirl', 'n0_signal', 'tapeworm', 'mrs_static', 'dj_landlord', 'cable_eater', 'ghostmodem', 'lowbattery', 'kilohurts', 'rainwire']
const POSTS = ['this one goes off at 3am, trust me', 'who let this onto the board. thank you', 'my speakers are asking for a break', 'been looking for this for YEARS', 'skip the intro, then regret skipping the intro', 'played it for my cat. cat left. 10/10', 'the bit at two minutes. that is all', 'mods pin this', 'I would fight someone over this track', 'still better than anything on the radio', 'found this on a dead server', 'headphones or do not bother']

/** Puts the whole browser inside `box`. */
export async function net(box) {
  const lists = playlists(), pick = (list, seed) => list[seed % list.length]
  const site = new Map(artists.map((n, i) => [n, { name: n, host: `${slug(n)}.net`, look: i % 6, seed: hash(n) }]))
  const own = (n) => albums.filter((a) => a.artist === n)
  box.innerHTML = `<header class="chrome"><div class="tabs2"></div><div class="tools"><button data-b="back" aria-label="Back">${icon.play}</button><button data-b="fwd" aria-label="Forward">${icon.play}</button><button data-b="home">Home</button><form><input aria-label="Address, or something to search for" spellcheck="false"></form><label><input type="checkbox"> Block pop-ups</label></div></header>
    <div class="page" tabindex="-1"></div><div class="pops"></div>`
  const $ = (s) => box.querySelector(s), page = $('.page'), addr = $('form input')

  // ---- addresses
  const url = (l) => ({ home: () => 'the.net', artist: () => site.get(l.id).host, album: () => { const a = albums.find((x) => x.id === l.id); return `${site.get(a.artist).host}/${slug(a.title)}` }, genre: () => `${slug(l.id)}.portal`, board: () => `${slug(l.id)}.board`, find: () => `the.net/find/${l.id}` })[l.k]()
  const read = (s) => {
    const q = s.trim().toLowerCase().replace(/^https?:\/\//, '')
    if (!q || q === 'the.net') return { k: 'home' }
    const a = artists.find((n) => site.get(n).host === q), g = genres.find((n) => `${slug(n)}.portal` === q), b = lists.find((l) => `${slug(l.name)}.board` === q), al = albums.find((x) => url({ k: 'album', id: x.id }) === q)
    return a ? { k: 'artist', id: a } : g ? { k: 'genre', id: g } : b ? { k: 'board', id: b.name } : al ? { k: 'album', id: al.id } : { k: 'find', id: s.trim().replace(/^the\.net\/find\//i, '') }
  }
  const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
  const link = (k, id, inner, cls = '') => `<a href="#" class="${cls}" data-k="${k}" data-id="${esc(id)}">${inner}</a>`
  const cov = (a) => `<img alt="" loading="lazy" src="${a.coverUrl}">`
  const play = (id, i, inner, cls = '') => `<button class="${cls}" data-play="${esc(id)}" data-i="${i}">${inner}</button>`

  // ---- pages
  const crowd = shuffled(albums, 77), dusty = albums.filter((a) => a.daysAgo > 150).sort((a, b) => b.daysAgo - a.daysAgo)
  const banner = (a, i) => link('album', a.id, `${cov(a)}<b>${[`${a.title.toUpperCase()} IS BACK. IT NEVER LEFT. YOU DID.`, `HOT ${a.genre.toUpperCase()} IN YOUR AREA`, `DOCTORS HATE ${a.title.toUpperCase()}`, `YOU ARE VISITOR 1,000,000. YOUR PRIZE IS ${a.title.toUpperCase()}`][i % 4]}</b>${cov(a)}`, `ban b${i % 4}`)
  const pages = {
    home: () => `<div class="home"><div class="mast"><h1>THE NET</h1><form class="find"><input type="search" placeholder="Search every corner of it" aria-label="Search the Net"><button>Search</button></form><p>${albums.length} records, ${artists.length} artists, ${tracks.length} tracks, 0 adults in charge</p></div>
      <div class="tick"><div>${[0, 1].map(() => shuffled(albums, 9).slice(0, 14).map((a, i) => `<span>${[`${a.artist} is typing`, `${a.title} has been played ${a.plays} times`, `Nobody has touched ${a.title} in ${a.daysAgo} days`][i % 3]}</span>`).join('')).join('')}</div></div>
      ${banner(dusty[2], 0)}
      <div class="cols"><section class="ports"><h2>Portals</h2>${genres.map((g) => { const l = albums.filter((a) => a.genre === g); return link('genre', g, `<div>${l.slice(0, 4).map(cov).join('')}</div><b>${g}</b><span>${l.length} records</span>`) }).join('')}</section>
        <section class="hot"><h2>Everybody is looking at</h2><div class="mos">${crowd.slice(0, 21).map((a, i) => link('album', a.id, `${cov(a)}<b>${a.title}</b>`, i % 9 === 0 ? 'big' : '')).join('')}</div>${banner(dusty[6], 1)}</section>
        <section class="rail2"><h2>Pirate boards</h2>${lists.map((l, i) => link('board', l.name, `<b>${l.name}</b><span>${pick(FANS, i * 3)}: ${pick(POSTS, i * 5 + 1)}</span>`, 'bd')).join('')}<h2>Sites of the night</h2>${artists.map((n, i) => link('artist', n, `${cov(own(n)[0])}<b>${n}</b><span>${site.get(n).host}</span>`, `st k${site.get(n).look}`)).join('')}</section></div>
      <div class="bans">${[banner(dusty[9], 2), banner(dusty[4], 3)].join('')}</div></div>`,

    artist: ({ id }) => {
      const s = site.get(id), r = rng(s.seed), l = own(id).sort((a, b) => b.year - a.year), best = [...l].sort((a, b) => b.plays - a.plays)[0], all = l.flatMap((a) => a.tracks), top = shuffled(all, s.seed).slice(0, 7), i = artists.indexOf(id), ring = [artists.at(i - 1), artists[(i + 1) % artists.length]]
      const fans = shuffled(FANS, s.seed).slice(0, 4), said = shuffled(POSTS, s.seed)
      return `<div class="site l${s.look}" style="--a:${best.palette[0]};--b:${best.palette[1]};--k:${best.palette[2]}"><div class="back" style="background-image:url(${best.coverUrl})"></div>
        <header><h1>${id}</h1><p>${pick(TAGS, s.seed)}</p>${id === 'Lunaris' ? `<img class="her" alt="Lunaris" src="${art}">` : ''}</header>
        <div class="run"><div>${`${id} official site &nbsp; ${pick(NEWS, s.seed)} &nbsp; `.repeat(8)}</div></div>
        <div class="grid3"><section class="top"><h2>Play these first</h2>${top.map((t, n) => play(`artist:${id}`, all.indexOf(t), `<i>${n + 1}</i><b>${t.title}</b><u>${time(t.duration)}</u>`, 'tr')).join('')}</section>
        <section class="disc"><h2>Records</h2><div>${l.map((a) => link('album', a.id, `${cov(a)}<b>${a.title}</b><span>${a.year}, ${a.genre}</span>`)).join('')}</div></section>
        <section class="news"><h2>News</h2>${[0, 1, 2].map((n) => `<p><b>${r.int(1, 28)}.${r.int(1, 12)}.${2026 - n}</b> ${pick(NEWS, s.seed + n * 3)}</p>`).join('')}<div class="count">${String(r.int(2000, 990000)).padStart(7, '0').split('').map((d) => `<i>${d}</i>`).join('')}</div><p>visitors since the last time we broke this</p></section>
        <section class="guests"><h2>Guestbook</h2>${fans.map((f, n) => `<p><b>${f}</b> ${said[n]}</p>`).join('')}</section></div>
        <footer>${link('artist', ring[0], `Previous: ${ring[0]}`)}<b>The webring</b>${link('artist', ring[1], `Next: ${ring[1]}`)}</footer></div>`
    },

    album: ({ id }) => {
      const a = albums.find((x) => x.id === id), s = site.get(a.artist)
      return `<div class="site rec l${s.look}" style="--a:${a.palette[0]};--b:${a.palette[1]};--k:${a.palette[2]}"><div class="back" style="background-image:url(${a.coverUrl})"></div>
        <div class="crumb">${link('artist', a.artist, a.artist)}${link('genre', a.genre, a.genre)}</div>
        <div class="rec2"><div>${cov(a)}<div class="acts">${play(id, 0, `${icon.play}Play`, 'go')}<button data-queue="${id}">${icon.add}Queue</button></div><p>${a.year}, ${long(total(a.tracks))}, ${a.format}<br>Played ${a.plays} times, last ${a.daysAgo ? `${a.daysAgo} days ago` : 'today'}</p></div>
        <div><h1>${a.title}</h1>${a.tracks.map((t, i) => play(id, i, `<i>${i + 1}</i><b>${t.title}</b><u>${time(t.duration)}</u>`, 'tr')).join('')}</div></div>
        <h2>People who broke in here also broke in here</h2><div class="also">${shuffled(albums.filter((x) => x.genre === a.genre && x !== a), a.tracks[0].seed).slice(0, 8).map((x) => link('album', x.id, `${cov(x)}<b>${x.title}</b>`)).join('')}</div></div>`
    },

    genre: ({ id }) => {
      const l = albums.filter((a) => a.genre === id), hot = [...l].sort((a, b) => b.plays - a.plays), who = [...new Set(l.map((a) => a.artist))]
      return `<div class="portal" style="--a:${hot[0].palette[0]};--b:${hot[0].palette[1]};--k:${hot[0].palette[2]}"><header><div class="wall2">${Array.from({ length: 24 }, (_, i) => cov(l[i % l.length])).join('')}</div><h1>${id}</h1><p>${PORTAL[id] ?? 'You found it.'}</p><div class="acts">${play(`genre:${id}`, 0, `${icon.play}Play everything`, 'go')}</div></header>
        <section><h2>On rotation</h2><div class="mos">${hot.map((a, i) => link('album', a.id, `${cov(a)}<b>${a.title}</b>`, i % 7 === 0 ? 'big' : '')).join('')}</div></section>
        <section><h2>Who is in here</h2><div class="who">${who.map((n) => link('artist', n, `${cov(l.find((a) => a.artist === n))}<b>${n}</b><span>${site.get(n).host}</span>`)).join('')}</div></section></div>`
    },

    board: ({ id }) => {
      const l = lists.find((x) => x.name === id)
      return `<div class="board" style="--a:${l.col}"><header><h1>${id}</h1><p>${l.tracks.length} tracks, ${long(total(l.tracks))}. No rules, one rule: no skipping.</p><div class="acts">${play(`board:${id}`, 0, `${icon.play}Play the thread`, 'go')}</div></header>${l.tracks.map((t, i) => { const f = pick(FANS, t.seed); return `<article><div class="who2" style="--h:${hash(f) % 360}"><b>${f}</b><span>${(t.seed % 9000) + 12} posts</span></div>${play(`board:${id}`, i, `${cov(t.album)}<b>${t.title}</b><span>${t.artist}</span><u>${time(t.duration)}</u>`, 'at')}<p><u>#${i + 1}</u> ${pick(POSTS, t.seed)}</p></article>` }).join('')}</div>`
    },

    find: ({ id }) => {
      const q = id.toLowerCase(), l = albums.filter((a) => `${a.title} ${a.artist} ${a.genre} ${a.year}`.toLowerCase().includes(q)), who = artists.filter((n) => n.toLowerCase().includes(q)), t = tracks.filter((x) => x.title.toLowerCase().includes(q)).slice(0, 30)
      return `<div class="found"><h1>${esc(id)}</h1><p>${l.length + who.length + t.length ? `${who.length} artists, ${l.length} records and ${t.length === 30 ? 'at least 30' : t.length} tracks` : 'Nothing out there by that name. Try an artist, a record, a track or a year.'}</p><div class="who">${who.map((n) => link('artist', n, `${cov(own(n)[0])}<b>${n}</b><span>${site.get(n).host}</span>`)).join('')}</div><div class="also">${l.map((a) => link('album', a.id, `${cov(a)}<b>${a.title}</b>`)).join('')}</div>${t.map((x) => play(x.album.id, x.album.tracks.indexOf(x), `<b>${x.title}</b><span>${x.artist}, ${x.album.title}</span><u>${time(x.duration)}</u>`, 'tr')).join('')}</div>`
    },
  }

  // ---- tabs and history
  let tabs = [{ hist: [{ k: 'home' }], at: 0 }], cur = tabs[0]
  const name = (l) => (l.k === 'home' ? 'The Net' : l.k === 'album' ? albums.find((a) => a.id === l.id).title : l.k === 'find' ? `Search: ${l.id}` : l.id)
  const draw = () => {
    const l = cur.hist[cur.at]
    page.innerHTML = pages[l.k](l)
    page.scrollTop = l.y ?? 0
    addr.value = url(l)
    $('[data-b=back]').disabled = !cur.at; $('[data-b=fwd]').disabled = cur.at === cur.hist.length - 1
    $('.tabs2').innerHTML = tabs.map((t, i) => `<div class="${t === cur ? 'on' : ''}"><button data-t="${i}" aria-pressed="${t === cur}">${esc(name(t.hist[t.at]))}</button>${tabs.length > 1 ? `<button data-x="${i}" aria-label="Close tab">${icon.close}</button>` : ''}</div>`).join('') + `<button data-n aria-label="New tab">${icon.add}</button>`
    lit()
  }
  const step = (d) => { if (cur.hist[cur.at + d]) { cur.hist[cur.at].y = page.scrollTop; cur.at += d; draw() } }
  const go = (l, fresh) => {
    if (fresh) { tabs.push({ hist: [l], at: 0 }); return draw() }
    cur.hist[cur.at].y = page.scrollTop
    cur.hist = [...cur.hist.slice(0, cur.at + 1), l]; cur.at++
    draw(); page.focus({ preventScroll: true })
  }
  const listOf = (id) => { const [k, v] = id.split(':'); return k === 'artist' ? own(v).sort((a, b) => b.year - a.year).flatMap((a) => a.tracks) : k === 'genre' ? shuffled(tracks.filter((t) => t.album.genre === v), 3) : k === 'board' ? lists.find((l) => l.name === v).tracks : albums.find((a) => a.id === id).tracks }
  const lit = () => page.querySelectorAll('[data-play]:is(.tr,.at)').forEach((b) => b.classList.toggle('on', listOf(b.dataset.play)[b.dataset.i] === player.track))

  box.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-k]'), b = e.target.closest('button')
    if (a) { e.preventDefault(); a.closest('.pop2')?.remove(); return go({ k: a.dataset.k, id: a.dataset.id }, e.ctrlKey || e.metaKey) }
    if (!b) return
    const d = b.dataset
    if (d.play) { player.play(listOf(d.play), +d.i); b.closest('.pop2')?.remove() }
    if (d.queue) { player.add(albums.find((x) => x.id === d.queue).tracks); b.lastChild.textContent = 'Queued' }
    if (d.b === 'back') step(-1); if (d.b === 'fwd') step(1); if (d.b === 'home') go({ k: 'home' })
    if (d.t) { cur.hist[cur.at].y = page.scrollTop; cur = tabs[d.t]; draw() }
    if (d.x) { const t = tabs[d.x]; tabs = tabs.filter((x) => x !== t); if (cur === t) cur = tabs[Math.max(0, d.x - 1)]; draw() }
    if ('n' in d) { tabs.push({ hist: [{ k: 'home' }], at: 0 }); cur = tabs.at(-1); draw() }
    if ('shut' in d) b.closest('.pop2').remove()
  })
  box.addEventListener('auxclick', (e) => { const a = e.target.closest('a[data-k]'); if (a && e.button === 1) { e.preventDefault(); go({ k: a.dataset.k, id: a.dataset.id }, true) } })
  box.addEventListener('mousedown', (e) => { if (e.button === 1 && e.target.closest('a[data-k]')) e.preventDefault(); if (e.button === 3 || e.button === 4) e.preventDefault() })
  box.addEventListener('mouseup', (e) => { if (e.button === 3) { e.preventDefault(); step(-1) } if (e.button === 4) { e.preventDefault(); step(1) } })
  box.addEventListener('submit', (e) => { e.preventDefault(); const q = e.target.querySelector('input').value; if (q.trim()) go(e.target.className === 'find' ? { k: 'find', id: q.trim() } : read(q)) })
  addr.onfocus = () => addr.select()

  // ---- pop-ups: albums you forgot you own
  const block = $('.tools label input')
  let nth = 0
  const pop = () => {
    if (block.checked || box.querySelectorAll('.pop2').length > 1) return
    const a = dusty[(nth * 5) % dusty.length], W = box.clientWidth, H = box.clientHeight
    const p = el(`<div class="pop2 p${nth % 3}" role="dialog" aria-label="An album you forgot" style="--a:${a.palette[0]};--b:${a.palette[1]}"><header><b>${['REMEMBER ME?', 'LAST CHANCE', 'YOU OWN THIS'][nth % 3]}</b><button data-shut aria-label="Close">${icon.close}</button></header>${link('album', a.id, cov(a))}<p><b>${a.title}</b> has been alone in the dark for <b>${a.daysAgo} days</b>.</p>${play(a.id, 0, 'Fine, play it', 'yes')}</div>`)
    p.style.left = `${nth % 2 ? W * 0.06 : Math.max(8, W - 330)}px`; p.style.top = `${nth % 2 ? H * 0.4 : Math.max(60, H * 0.22)}px`
    nth++
    $('.pops').append(p); movable(p, { not: 'button,a' })
  }
  block.onchange = () => { if (block.checked) $('.pops').replaceChildren() }
  setTimeout(pop, 1500)
  const often = setInterval(() => { if (!box.isConnected) return clearInterval(often); if (!document.hidden) pop() }, 40000)

  player.subs.add(lit); draw()
}

export default async (root) => {
  await fillShelf()
  player.play(playlists()[1].tracks, 1); player.t = 40
  const box = el('<div class="net-in"></div>')
  root.append(box, dock(root))
  await net(box)
}
