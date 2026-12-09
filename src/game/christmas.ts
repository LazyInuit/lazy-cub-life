/**
 * Seasonal home theme. Set this to false to hide the tree and use the
 * original day and night backgrounds again.
 */
export const CHRISTMAS_THEME = true

const LIT_KEY = 'lazy-lion-christmas-tree'

function readLit() {
  try {
    return localStorage.getItem(LIT_KEY) === 'on'
  } catch {
    return false
  }
}

let lit = CHRISTMAS_THEME && readLit()

export function treeLit() {
  return CHRISTMAS_THEME && lit
}

/** Remember a lit or unlit tree for this visit and the next one on this phone. */
export function setTreeLit(on: boolean) {
  if (!CHRISTMAS_THEME) return
  if (lit === on) return
  lit = on
  try {
    if (lit) localStorage.setItem(LIT_KEY, 'on')
    else localStorage.removeItem(LIT_KEY)
  } catch {
    // The choice still applies for this visit.
  }
}

let visitLit: boolean | null = null

/** While visiting another home, draw that player's tree instead of this one. Null puts this one back. */
export function setVisitChristmas(on: boolean | null) {
  visitLit = on
}

/** The tree state for the room on screen: the visited home's, or this player's own. */
export function roomTreeLit() {
  if (!CHRISTMAS_THEME) return false
  return visitLit ?? lit
}

/** Light the tree, or put it out if it is already lit. */
export function toggleTree() {
  setTreeLit(!lit)
}

/** About a fifth of the screen wide, forward on the left of the table. */
export function treePlacement(stageW: number, tableEdge: number, imageW: number, imageH: number) {
  const w = stageW * 0.2
  const h = imageW > 0 ? w * (imageH / imageW) : w
  const x = stageW * 0.035
  // Lower fraction = more of the pot hangs past the table edge (closer to the front).
  const y = tableEdge - h * 0.74
  return { x, y, w, h }
}
