import { DefaultLoadingManager } from 'three'
const Q = new URLSearchParams(location.search)
/** Handy oder Tablet: Touch-Steuerung, halb so große Texturen, kleinere Schattenkarte */
export const MOBILE = Q.has('touch') || (matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches)
if (MOBILE) { document.documentElement.classList.add('touch'); DefaultLoadingManager.setURLModifier(u => /\.jpg$/.test(u) ? u.replace(/(^|\/)assets\//, '$1assets-m/') : u) }
