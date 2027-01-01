import { DefaultLoadingManager } from 'three'
const Q = new URLSearchParams(location.search), UA = navigator.userAgent, touchable = navigator.maxTouchPoints > 0
/** Handy oder Tablet. Manche Android-Geräte melden fälschlich eine Maus, iPads geben sich als Mac aus: deshalb auch die Kennung prüfen */
export const MOBILE = Q.has('touch') || touchable && (/Android|iPhone|iPad|iPod|Mobile/i.test(UA) || /Macintosh/.test(UA)) || matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches
/** iPhone und iPad: kein Vollbild, denn Safari deutet Ziehen nach unten dort als „Vollbild verlassen“ und verkleinert das Bild */
export const IOS = MOBILE && /iPhone|iPad|iPod|Macintosh/.test(UA)
/** Zielmenge (Dreiecke, Reichweite) auf Handys verkleinern, am Computer unverändert */
export const lite = (n: number, k: number) => MOBILE ? Math.round(n * k) : n
/** Auf Handys wird nur im Querformat gespielt */
export const upright = () => MOBILE && innerHeight > innerWidth
if (MOBILE) {
  document.documentElement.classList.add('touch')
  DefaultLoadingManager.setURLModifier(u => /\.jpg$/.test(u) ? u.replace(/(^|\/)assets\//, '$1assets-m/') : u)
  // Der Browser darf die Seite nie zoomen oder verschieben (iOS ignoriert user-scalable=no)
  document.querySelector('meta[name=viewport]')!.setAttribute('content', 'width=device-width,initial-scale=1,minimum-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover')
  for (const n of ['gesturestart', 'gesturechange', 'gestureend', 'touchmove', 'dblclick']) document.addEventListener(n, e => { if (e.cancelable && !(n === 'touchmove' && (e as TouchEvent).touches.length < 2 && (e.target as Element).closest?.('button'))) e.preventDefault() }, { passive: false })
}
