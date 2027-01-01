import '@fontsource-variable/anybody/wdth.css'
import './style.css'
import { MOBILE } from './device'
const $ = (s: string) => document.querySelector(s) as HTMLElement
const DROP = '<svg viewBox="0 0 25 30"><path d="M12.5 1C14.5 8 24 11 24 19.2A11.3 10.3 0 0 1 1 19.2C1 11 10.5 8 12.5 1z" fill="#2cc9dc"/><path d="M6 20a6.4 6 0 0 0 5 5.6" stroke="#d6feff" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>'
export class UI {
  private gT = 0; private letters: HTMLElement[] = []; private marks: HTMLElement[] = []
  constructor() { $('#lives').innerHTML = DROP.repeat(3); $('#shards').innerHTML = '<i></i>'.repeat(10); this.title('JellyMoon'); if (MOBILE) $('#keys').innerHTML = [['Links ziehen', 'Laufen'], ['Weit ziehen', 'Rennen'], ['Rechts ziehen', 'Umsehen'], ['Pfeil', 'Springen']].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('') }
  private title(s: string) { const h = $('h1'); h.setAttribute('aria-label', s); h.innerHTML = ''; this.letters = [...s].map(c => { const e = document.createElement('span'); e.textContent = c === ' ' ? '\u00a0' : c; e.ariaHidden = 'true'; h.append(e); return e }) }
  menu(title: string, lead: string, acts: [string, (b: HTMLButtonElement) => void][], keys = true) {
    this.title(title); $('#lead').textContent = lead; const n = $('#acts'); n.innerHTML = ''
    for (const [t, f] of acts) { const b = document.createElement('button'); b.textContent = t; b.onclick = () => f(b); n.append(b) }
    $('#keys').style.display = keys ? '' : 'none'; $('#menu').classList.add('show'); document.body.classList.add('cine'); document.body.classList.remove('play'); (n.firstChild as HTMLElement).focus({ preventScroll: true })
  }
  play() { $('#menu').classList.remove('show'); document.body.classList.remove('cine'); document.body.classList.add('play'); (document.activeElement as HTMLElement)?.blur() }
  cine(on: boolean) { document.body.classList.toggle('cine', on); document.body.classList.toggle('play', !on) }
  loaded() { $('#load').classList.add('off') } fail(m: string) { $('#load p').textContent = m }
  goal(t: string, s = 5, warn = false) { const g = $('#goal'); g.textContent = t; g.classList.add('on'); g.classList.toggle('warn', warn); this.gT = s }
  state(cr: number, lives: number) { [...$('#shards').children].forEach((e, i) => e.classList.toggle('on', i < cr)); [...$('#lives').children].forEach((e, i) => e.classList.toggle('off', i >= lives)) }
  frame(dt: number, t: number, st: number, tired: boolean, yaw: number, pts: { x: number, z: number, k: string }[], p: { x: number, z: number }) {
    if (this.gT > 0 && (this.gT -= dt) <= 0) $('#goal').classList.remove('on')
    const s = $('#stam'); (s.firstElementChild as HTMLElement).style.transform = `scaleX(${st.toFixed(3)})`; s.classList.toggle('full', st > .99); s.classList.toggle('low', tired)
    if ($('#menu').classList.contains('show')) this.letters.forEach((e, i) => { const w = Math.sin(t * 1.7 - i * .55), u = Math.max(0, w); e.style.fontStretch = (96 + u * 44).toFixed(1) + '%'; e.style.transform = `scaleY(${(1 - u * .09).toFixed(3)})` })
    const box = $('#marks'); while (this.marks.length < pts.length) { const e = document.createElement('span'); box.append(e); this.marks.push(e) }
    const W = $('#compass').clientWidth; this.marks.forEach((e, i) => { const q = pts[i]; if (!q) { e.style.display = 'none'; return } const a = Math.atan2(q.x - p.x, -(q.z - p.z)) - yaw, b = Math.atan2(Math.sin(a), Math.cos(a)), d = Math.hypot(q.x - p.x, q.z - p.z); e.style.display = Math.abs(b) > 1.15 ? 'none' : ''; e.className = q.k; e.style.transform = `translateX(${W / 2 + b / 1.15 * W / 2}px) scale(${Math.max(.5, 1.15 - d / 60).toFixed(2)})`; e.style.opacity = String(Math.max(.4, 1 - d / 70)) })
  }
}
