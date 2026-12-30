// A pretend model for trying Lunaris out. It isn't clever: it goes by a few words in what's asked, and speaks the way real servers do.
import type { Kind, Model, Server } from '../backend'

type Msg = { role: string; content: unknown; tool_calls?: unknown[] }
const nap = (ms: number) => new Promise((f) => setTimeout(f, ms))
/** What it was sent, for looking into while testing. */
export const heard: string[] = []
const keys = new Set<string>(), gone = new Set<number>()

const text = (m: Msg | undefined): string => (!m ? '' : typeof m.content === 'string' ? m.content : (m.content as { text?: string; content?: string }[]).map((x) => x.text ?? x.content ?? '').join('\n'))
const isTool = (m: Msg) => m.role === 'tool' || (Array.isArray(m.content) && m.content.some((x: { type: string }) => x.type === 'tool_result'))
type Step = { say?: string; think?: string; call?: [string, unknown][]; raw?: string; stop?: string }
function plan(l: Msg[], tools: string[]): Step {
  const at = l.findLastIndex((m) => m.role === 'user' && !isTool(m)), q = text(l[at]).toLowerCase(), done = l.slice(at + 1).filter(isTool), last = text(done.at(-1)), n = done.length
  const ids = () => [...new Set(done.map(text).join('\n').split('\n').filter((x) => /^\d+ \| /.test(x)).map((x) => parseInt(x)))]
  if (q.includes('silent')) return {}
  if (q.includes('refuse')) return { stop: 'refusal' }
  if (q.includes('loop')) return { call: [['now_playing', {}]] }
  if (q.includes('long story')) return { say: 'Once there was a record that never ended. '.repeat(60) }
  if (q.includes('remember') && tools.includes('remember')) return n ? { say: 'Got it, I’ll keep that in mind.' } : { call: [['remember', { note: 'Likes slow synthwave late at night' }]] }
  if (q.includes('written')) return n ? { say: 'There, that’s what’s on.' } : { raw: '<think>Hmm, a tool.</think><tool_call>{"name": "now_playing", "arguments": {}}</tool_call>' }
  if (q.includes('made up')) return n ? { say: `It said: ${last}` } : { call: [['make_playlist', { name: 'Nope', song_ids: [1, 2, 999999] }], ['delete_library', {}], ['search_library', { min_stars: 'lots' }]] }
  if (q.includes('been hearing')) return n ? { say: `This is what I found: ${last}` } : { call: [['listening_history', { days: 14 }]] }
  if (q.includes('to buy')) return n ? { say: `It said: ${last}` } : { call: [['want_song', { title: 'Far Away Song', artist: 'Someone Else' }]] }
  if (q.includes('pause')) return n ? { say: 'Paused, just say when.' } : { call: [['playback', { action: 'pause' }]] }
  if (!tools.includes('search_library')) return { say: 'I’m not allowed to look through your library, so I can’t pick songs. You can change that in Settings.' }
  if (!n) return { think: 'They want songs. First, what is there?', call: [['library_overview', {}]] }
  if (n === 1) return { say: 'Let me see what you’ve got.', call: [['search_library', { genre: /genres: ([^(]+) \(/i.exec(last)?.[1].trim() ?? '', not_played_days: 7, limit: 40 }]] }
  const l2 = ids()
  if (n === 2 && q.includes('queue')) return { call: [['queue_songs', { song_ids: l2.slice(0, 5), where: 'next' }]] }
  if (n === 2 && q.includes('play them')) return { call: [['play_songs', { song_ids: l2.slice(0, 8) }]] }
  if (n === 2 && q.includes('add to')) return { call: [['add_to_playlist', { playlist: q.split('add to ')[1], song_ids: l2.slice(0, 5) }]] }
  if (n === 2) return { call: [['make_playlist', { name: 'Slow Neon', song_ids: q.includes('ten hours') ? l2.slice(0, 3) : l2, minutes: q.includes('ten hours') ? 600 : 60 }]] }
  if (/^Not made yet/.test(last)) return { call: [['make_playlist', { name: 'Slow Neon', song_ids: l2, minutes: 600 }]] }
  return { say: '*ears perk up* Here’s an hour of it, slowest first, and nothing you’ve heard this week. Have a look and save it if you like it.' }
}

const parts = (s: string) => s.match(/[\s\S]{1,14}/g) ?? []
export const brain = {
  cloud: async (on: boolean) => { const all = JSON.parse(localStorage.getItem('nocturne') ?? '{}'); all['ui.cloud'] = on ? 'on' : 'off'; localStorage.setItem('nocturne', JSON.stringify(all)) },
  async aiPlace(url: string) { let u: URL; try { u = new URL(url) } catch { throw 'that isn’t an address' } return { host: u.host, local: /^(127\.|localhost|192\.168\.)/.test(u.hostname), key: keys.has(u.host) } },
  async aiKey(url: string, key: string | null) { const h = new URL(url).host; if (key) keys.add(h); else keys.delete(h) },
  async aiAround(): Promise<Server[]> {
    await nap(250)
    const q = new URLSearchParams(location.search)
    if (q.has('nomodel')) return []
    return [{ name: 'LM Studio', url: 'http://127.0.0.1:1234/v1', models: [{ id: 'pretend/pretend-12b-instruct', name: 'pretend-12b-instruct' }, { id: 'no-tools-3b', name: 'no-tools-3b' }, { id: 'a-very-long-model-name-that-somebody-gave-to-a-merge-of-merges-24b-q4_k_m', name: 'a-very-long-model-name-that-somebody-gave-to-a-merge-of-merges-24b-q4_k_m' }] }, { name: 'Ollama', url: 'http://127.0.0.1:11434/v1', models: [] }]
  },
  aiRoom: async () => 8192,
  async aiModels(way: Kind, url: string): Promise<Model[]> { await nap(200); const h = new URL(url).host; if (!url.startsWith('http://') && !keys.has(h)) throw `${h} didn’t accept the API key`; return way === 'claude' ? [{ id: 'claude-pretend-1', name: 'Claude Pretend 1' }, { id: 'claude-pretend-2', name: 'Claude Pretend 2' }] : [{ id: 'pretend-large', name: 'pretend-large' }] },
  async aiAsk(id: number, way: Kind, _url: string, body: string, say: (d: string) => void) {
    heard.push(body)
    const b = JSON.parse(body) as { model: string; messages: Msg[]; tools?: ({ name?: string; function?: { name: string } })[] }, names = (b.tools ?? []).map((t) => t.name ?? t.function!.name), q = text(b.messages.findLast((m) => m.role === 'user' && !isTool(m)))
    await nap(300)
    if (q.includes('broken')) throw 'couldn’t reach 127.0.0.1:1234'
    if (b.model.startsWith('no-tools')) throw `127.0.0.1:1234 said: ${b.model} does not support tools`
    const s = plan(b.messages, names), send = async (o: unknown) => { if (gone.has(id)) return; say(JSON.stringify(o)); await nap(12) }
    if (way === 'claude') {
      let i = 0
      const block = async (start: object, deltas: object[]) => { await send({ type: 'content_block_start', index: i, content_block: start }); for (const delta of deltas) await send({ type: 'content_block_delta', index: i, delta }); await send({ type: 'content_block_stop', index: i++ }) }
      await send({ type: 'message_start', message: {} })
      if (s.think) await block({ type: 'thinking', thinking: '', signature: '' }, [{ type: 'signature_delta', signature: 'signed' }])
      if (s.say ?? s.raw) await block({ type: 'text', text: '' }, parts(s.say ?? s.raw!).map((t) => ({ type: 'text_delta', text: t })))
      for (const [k, [name, a]] of (s.call ?? []).entries()) await block({ type: 'tool_use', id: `toolu_${id}_${k}`, name, input: {} }, parts(JSON.stringify(a)).map((t) => ({ type: 'input_json_delta', partial_json: t })))
      await send({ type: 'message_delta', delta: { stop_reason: s.stop ?? (s.call ? 'tool_use' : 'end_turn') } })
      return
    }
    const d = (delta: object, finish_reason: string | null = null) => send({ choices: [{ index: 0, delta, finish_reason }] })
    if (s.think) for (const t of parts(`<think>${s.think}</think>`)) await d({ content: t })
    for (const t of parts(s.say ?? s.raw ?? '')) await d({ content: t })
    for (const [k, [name, a]] of (s.call ?? []).entries()) { await d({ tool_calls: [{ index: k, id: `call_${id}_${k}`, type: 'function', function: { name, arguments: '' } }] }); for (const t of parts(JSON.stringify(a))) await d({ tool_calls: [{ index: k, function: { arguments: t } }] }) }
    await d({}, s.call ? 'tool_calls' : 'stop'); say('[DONE]')
  },
  aiStop(id: number) { gone.add(id) },
}
