/** Touch-Steuerung: links freier Stick (ganz nach außen = rennen), rechts ziehen = umsehen, dazu Tasten für Sprung und Pause */
export class Touch {
  x = 0; y = 0; run = false; jump = false
  private stick = -1; private look = -1; private ox = 0; private oy = 0; private lx = 0; private ly = 0; private pad: HTMLElement; private ring: HTMLElement; private knob: HTMLElement
  constructor(onLook: (dx: number, dy: number) => void, onJump: () => void, onPause: () => void) {
    const p = this.pad = document.createElement('div'); p.id = 'touch'
    p.innerHTML = '<div id="ring"><b></b></div><button id="tj" aria-label="Springen"><svg viewBox="0 0 24 24"><path d="M5 14l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button><button id="tp" aria-label="Pause"><svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button>'
    document.querySelector('#hud')!.after(p); this.ring = p.querySelector('#ring')!; this.knob = this.ring.querySelector('b')!
    const R = 52
    p.addEventListener('pointerdown', e => { e.preventDefault(); try { p.setPointerCapture(e.pointerId) } catch { /* Finger schon weg */ }
      if (e.clientX < innerWidth * .45 && this.stick < 0) { this.stick = e.pointerId; this.ox = e.clientX; this.oy = e.clientY; this.ring.style.left = e.clientX + 'px'; this.ring.style.top = e.clientY + 'px'; this.ring.classList.add('on') }
      else if (this.look < 0) { this.look = e.pointerId; this.lx = e.clientX; this.ly = e.clientY } })
    p.addEventListener('pointermove', e => {
      if (e.pointerId === this.stick) { const dx = e.clientX - this.ox, dy = e.clientY - this.oy, d = Math.hypot(dx, dy), k = d > R ? R / d : 1, m = Math.min(1, d / R), f = m < .15 ? 0 : 1; this.x = dx * k / R * f; this.y = -dy * k / R * f; this.run = d > R * 1.25; this.knob.style.transform = `translate(${dx * k}px,${dy * k}px)`; this.ring.classList.toggle('run', this.run) }
      else if (e.pointerId === this.look) { onLook(e.clientX - this.lx, e.clientY - this.ly); this.lx = e.clientX; this.ly = e.clientY } })
    const up = (e: PointerEvent) => { if (e.pointerId === this.stick) this.rest(); if (e.pointerId === this.look) this.look = -1 }
    p.addEventListener('pointerup', up); p.addEventListener('pointercancel', up); p.addEventListener('contextmenu', e => e.preventDefault())
    const j = p.querySelector('#tj') as HTMLElement, q = p.querySelector('#tp') as HTMLElement
    j.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); this.jump = true; onJump() }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) j.addEventListener(n, () => { this.jump = false })
    q.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault() }); q.addEventListener('pointerup', onPause)
    for (const n of ['touchstart', 'touchend']) p.addEventListener(n, e => { if (e.cancelable) e.preventDefault() }, { passive: false }) // sonst zoomt Safari beim Doppeltippen
  }
  private rest() { this.stick = -1; this.x = this.y = 0; this.run = false; this.ring.classList.remove('on', 'run'); this.knob.style.transform = '' }
  reset() { this.rest(); this.look = -1; this.jump = false }
}
