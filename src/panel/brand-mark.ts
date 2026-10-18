// The deskset mark: the amber buddy of the Local tools family (Dexi) peeking over a big monitor whose screen shows `>_` (the sideby buddies, sideby
// ADR-0022). One source for the page header, `<basePath>/icon.svg` and `<basePath>/favicon.svg`; a Portal shows
// the icons from those routes and never keeps a copy, so a new mark needs one edit here.
// Drawn on a 64-unit grid; the buddy fills the square from (3, 3) to (61, 61). The forehead stays bare;
// the `>_` lives on the screen.

const INK = '#1e2a44'
const LIGHT = '#f6f0e5'
const BODY = '#f2b35e'
const SHADE = '#c98a35'
/** The monitor's colour when nothing sets one (the header gives it `--logo-fg`, so a theme's logoColor recolours it). */
export const MONITOR = '#349c95'
export const MARK_VIEWBOX = '3 3 58 58'

/** The mark as SVG children. With `monitor` omitted the monitor has no fill of its own and takes the surrounding `fill`. */
export function markSvgBody(monitor?: string): string {
  const screen = monitor ? ` fill="${monitor}"` : ''
  return (
    `<g stroke="${INK}" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="M17 48 Q15 58 22 57 Q27 57 27 50 M37 50 Q37 57 42 57 Q49 58 47 48" fill="${SHADE}"/>` +
    `<path d="M14 37 C8 36 8 39 12 40 M50 37 C56 36 56 39 52 40" fill="${BODY}"/>` +
    `<path d="M12 37 C12 27 17 23 25 23 H39 C47 23 52 27 52 37 C52 48 45 53 32 53 C19 53 12 48 12 37 Z" fill="${BODY}"/>` +
    `<g stroke="none"><ellipse cx="22" cy="32" rx="4" ry="5" fill="${INK}"/><ellipse cx="42" cy="32" rx="4" ry="5" fill="${INK}"/>` +
    `<ellipse cx="20.8" cy="30.4" rx="1.5" ry="1.8" fill="${LIGHT}"/><ellipse cx="40.8" cy="30.4" rx="1.5" ry="1.8" fill="${LIGHT}"/></g>` +
    `<path d="M32 55 V59 M24 59 H40" fill="none"/><rect x="8" y="38" width="48" height="18" rx="3"${screen}/>` +
    `<path d="M16 43 L21 46 L16 49" fill="none" stroke="${LIGHT}" stroke-width="2.5"/><path d="M24 50 H31" fill="none" stroke="${LIGHT}" stroke-width="2.5"/>` +
    `<path d="M16 38 Q16 35 19 35 Q21 35 21 38 M43 38 Q43 35 45 35 Q48 35 48 38" fill="${BODY}"/></g>`
  )
}

/** The page header's logo: the monitor follows the header's `--logo-fg`. */
export const MARK_SVG = `<svg viewBox="${MARK_VIEWBOX}">${markSvgBody()}</svg>`

/** `<basePath>/icon.svg`: the mark on a transparent square, for a Portal's menu. */
export const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MARK_VIEWBOX}" role="img" aria-label="deskset">${markSvgBody(MONITOR)}</svg>`

/**
 * `<basePath>/favicon.svg`: the small cut for a 16 pt browser tab, by the same rules as the Local tools Portal's tab
 * icons: the head, eyes, peeking hands and monitor of the mark at half size on a 32 grid, nudged up one unit; arms,
 * feet and the stand are dropped. The screen keeps `>_`, the forehead stays bare.
 */
export const FAVICON_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" role="img" aria-label="deskset">` +
  `<g transform="translate(0 -1) scale(.5)">` +
  `<g stroke="${INK}" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round">` +
  `<path d="M12 37 C12 27 17 23 25 23 H39 C47 23 52 27 52 37 C52 48 45 53 32 53 C19 53 12 48 12 37 Z" fill="${BODY}"/>` +
  `<g stroke="none"><ellipse cx="22" cy="32" rx="4" ry="5" fill="${INK}"/><ellipse cx="42" cy="32" rx="4" ry="5" fill="${INK}"/>` +
  `<ellipse cx="20.8" cy="30.4" rx="1.5" ry="1.8" fill="${LIGHT}"/><ellipse cx="40.8" cy="30.4" rx="1.5" ry="1.8" fill="${LIGHT}"/></g>` +
  `<rect x="8" y="38" width="48" height="18" rx="3" fill="${MONITOR}"/>` +
  `<path d="M16 43 L21 46 L16 49" fill="none" stroke="${LIGHT}" stroke-width="2.5"/><path d="M24 50 H31" fill="none" stroke="${LIGHT}" stroke-width="2.5"/>` +
  `<path d="M16 38 Q16 35 19 35 Q21 35 21 38 M43 38 Q43 35 45 35 Q48 35 48 38" fill="${BODY}"/></g></g></svg>`
