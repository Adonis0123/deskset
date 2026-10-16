// The deskset mark: the amber buddy of the Local tools family behind a small monitor (the sideby buddies, sideby
// ADR-0022). One source for the page header, `<basePath>/icon.svg` and `<basePath>/favicon.svg`; a Portal shows
// the icons from those routes and never keeps a copy, so a new mark needs one edit here.
// Drawn on a 64-unit grid; the buddy fills the square from (3, 3) to (61, 61).

const INK = '#1e2a44'
const LIGHT = '#f6f0e5'
const BODY = '#f2b35e'
const SHADE = '#c98a35'
const CHEVRON = '#3f8fc4'
/** The monitor's colour when nothing sets one (the header gives it `--logo-fg`, so a theme's logoColor recolours it). */
export const MONITOR = '#349c95'
export const MARK_VIEWBOX = '3 3 58 58'

/** The mark as SVG children. With `monitor` omitted the monitor has no fill of its own and takes the surrounding `fill`. */
export function markSvgBody(monitor?: string): string {
  const screen = monitor ? ` fill="${monitor}"` : ''
  return (
    `<g stroke="${INK}" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="M17 48 Q15 58 22 57 Q27 57 27 50 M37 50 Q37 57 42 57 Q49 58 47 48" fill="${SHADE}"/>` +
    `<path d="M14 37 C4 32 4 41 14 43 M50 37 C60 32 60 41 50 43" fill="${BODY}"/>` +
    `<path d="M12 37 C12 27 17 23 25 23 H39 C47 23 52 27 52 37 C52 48 45 53 32 53 C19 53 12 48 12 37 Z" fill="${BODY}"/>` +
    `<path d="M30 27 L34 29.31 L30 31.62" fill="none" stroke="${CHEVRON}" stroke-width="2.5"/>` +
    `<g stroke="none"><ellipse cx="22" cy="38.5" rx="4.5" ry="6" fill="${INK}"/><ellipse cx="42" cy="38.5" rx="4.5" ry="6" fill="${INK}"/>` +
    `<ellipse cx="20.5" cy="36.5" rx="1.65" ry="2.1" fill="${LIGHT}"/><ellipse cx="40.5" cy="36.5" rx="1.65" ry="2.1" fill="${LIGHT}"/></g>` +
    `<path d="M29 46 Q32 49 35 46" fill="none" stroke-width="2.5"/>` +
    `<path d="M32 55 V59 M25 59 H39" fill="none"/><rect x="16" y="49" width="32" height="7" rx="2.5"${screen}/>` +
    `<path d="M22 52 H42" fill="none" stroke="${LIGHT}" stroke-width="2.5"/></g>`
  )
}

/** The page header's logo: the monitor follows the header's `--logo-fg`. */
export const MARK_SVG = `<svg viewBox="${MARK_VIEWBOX}">${markSvgBody()}</svg>`

/** `<basePath>/icon.svg`: the mark on a transparent square, for a Portal's menu. */
export const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MARK_VIEWBOX}" role="img" aria-label="deskset">${markSvgBody(MONITOR)}</svg>`

/**
 * `<basePath>/favicon.svg`: the small cut for a 16 pt browser tab, redrawn rather than scaled down, by the same rules
 * as the Local tools Portal's tab icons: on a 32 grid the head fills the width; arms, feet, `>` and mouth are dropped;
 * the eyes are larger; the outline is 2 units (about 6% of the canvas); the monitor keeps its screen line and stand.
 */
export const FAVICON_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" role="img" aria-label="deskset">` +
  `<g stroke-linecap="round" stroke-linejoin="round">` +
  `<g transform="translate(-7.2 -15.075) scale(0.725)">` +
  `<path d="M12 37 C12 27 17 23 25 23 H39 C47 23 52 27 52 37 C52 48 45 53 32 53 C19 53 12 48 12 37 Z" fill="${BODY}" stroke="${INK}" stroke-width="2.759"/>` +
  `<ellipse cx="22.5" cy="38" rx="5.5" ry="7" fill="${INK}"/><ellipse cx="41.5" cy="38" rx="5.5" ry="7" fill="${INK}"/>` +
  `<ellipse cx="20.6" cy="35.4" rx="2.1" ry="2.6" fill="${LIGHT}"/><ellipse cx="39.6" cy="35.4" rx="2.1" ry="2.6" fill="${LIGHT}"/></g>` +
  `<rect x="4" y="20" width="24" height="8.6" rx="2" fill="${MONITOR}" stroke="${INK}" stroke-width="2"/>` +
  `<path d="M9 24.3 H23" fill="none" stroke="${LIGHT}" stroke-width="1.8"/>` +
  `<path d="M16 28.6 V30.6 M11.5 30.6 H20.5" fill="none" stroke="${INK}" stroke-width="2"/></g></svg>`
