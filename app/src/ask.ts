// Small questions: a name for something, or whether you're sure.
import { $, el, html } from './dom'

function open(title: string, note: string, yes: string, value?: string, warn = false): Promise<string | null> {
  const d = el<HTMLDialogElement>`<dialog class="ask" aria-label="${title}"><form method="dialog"><h2>${title}</h2>${note && html`<p>${note}</p>`}${value !== undefined && html`<input type="text" maxlength="120" aria-label="${title}">`}<div><button type="button" class="no">Cancel</button><button value="yes" class="${warn ? 'warn' : 'yes'}">${yes}</button></div></form></dialog>`
  const i = d.querySelector('input'), back = document.activeElement
  if (i) { i.value = value ?? ''; $('form', d).onsubmit = (e) => { if (!i.value.trim()) e.preventDefault() } }
  $('.no', d).onclick = () => d.close()
  d.onclick = (e) => { if (e.target === d) d.close() }
  // On top of whichever window asked.
  document.body.append(d)
  d.showModal()
  i?.select()
  return new Promise((done) => { d.onclose = () => { const ok = d.returnValue === 'yes'; d.remove(); if (back instanceof HTMLElement) back.focus({ preventScroll: true }); done(ok ? (i?.value.trim() ?? '') : null) } })
}
export const ask = (title: string, value: string, yes = 'Save') => open(title, '', yes, value)
export const sure = async (title: string, note: string, yes: string, warn = true) => (await open(title, note, yes, undefined, warn)) !== null
