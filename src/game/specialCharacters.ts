import { useEffect, useState } from 'react'
import pharaohBase from '../assets/cub-layers/pharaoh/base.png'
import pharaohSleep from '../assets/cub-layers/pharaoh/face-sleep.png'
import pharaohTired from '../assets/cub-layers/pharaoh/face-tired.png'
import pharaohRoar from '../assets/cub-layers/pharaoh/face-roar.png'
import galaxyBase from '../assets/cub-layers/galaxy/base.png'
import galaxySleep from '../assets/cub-layers/galaxy/face-sleep.png'
import galaxyTired from '../assets/cub-layers/galaxy/face-tired.png'
import galaxyRoar from '../assets/cub-layers/galaxy/face-roar.png'
import sportBase from '../assets/cub-layers/sport/base.png'
import sportSleep from '../assets/cub-layers/sport/face-sleep.png'
import sportTired from '../assets/cub-layers/sport/face-tired.png'
import sportRoar from '../assets/cub-layers/sport/face-roar.png'
import { isDemo } from './demo'
import type { CharacterAge } from './homeScene'
import { supabase } from './supabase'
import { isSpecialCharacterId, type CubSave, type SpecialCharacterId } from './types'

export type SpecialFace = 'sleep' | 'tired' | 'roar'

export type SpecialCharacter = {
  id: SpecialCharacterId
  name: string
  /** Only replaces the cub of this age. */
  age: CharacterAge
  src: string
  /** Face pictures the same size as src, drawn over it. */
  faces: Record<SpecialFace, string>
  /**
   * Where the square picture sits in the 1400px trait-layer frame, so the head matches a layered cub.
   * wardrobeDrop moves it further down on the wardrobe chest only.
   */
  frame: { x: number; y: number; size: number; wardrobeDrop: number }
}

export const SPECIAL_CHARACTERS: Record<SpecialCharacterId, SpecialCharacter> = {
  pharaoh: {
    id: 'pharaoh',
    name: 'Pharaoh',
    age: 'young',
    src: pharaohBase,
    faces: { sleep: pharaohSleep, tired: pharaohTired, roar: pharaohRoar },
    frame: { x: 196.5, y: 442.8, size: 952.3, wardrobeDrop: 8 },
  },
  // Narrower bust + taller hair than Pharaoh — sized for the old cub slot.
  galaxy: {
    id: 'galaxy',
    name: 'Galaxy',
    age: 'old',
    src: galaxyBase,
    faces: { sleep: galaxySleep, tired: galaxyTired, roar: galaxyRoar },
    frame: { x: 200, y: 375, size: 1020, wardrobeDrop: 10 },
  },
  // Bust and hair close to Galaxy, so it uses the old cub slot.
  sport: {
    id: 'sport',
    name: 'Sports',
    age: 'old',
    src: sportBase,
    faces: { sleep: sportSleep, tired: sportTired, roar: sportRoar },
    frame: { x: 190, y: 385, size: 1020, wardrobeDrop: 10 },
  },
}

const images = new Map<string, HTMLImageElement>()

/** The loaded picture for a special character's base (no face) or one of its faces, or null while it loads. */
export function specialImage(id: SpecialCharacterId, face: SpecialFace | null): HTMLImageElement | null {
  const character = SPECIAL_CHARACTERS[id]
  const src = face ? character.faces[face] : character.src
  let image = images.get(src)
  if (!image) {
    image = new Image()
    image.src = src
    images.set(src, image)
  }
  return image.complete && image.naturalWidth > 0 ? image : null
}

/** The special character to draw for this save and age, or null for the usual layered cub. */
export function wornSpecial(
  save: Pick<CubSave, 'specialCharacter'>,
  allowed: readonly SpecialCharacterId[],
  age: CharacterAge,
): SpecialCharacterId | null {
  const id = save.specialCharacter
  if (!id || !allowed.includes(id)) return null
  return SPECIAL_CHARACTERS[id].age === age ? id : null
}

const CACHE_KEY = 'lazy-cub-special-characters'

function readCache(): SpecialCharacterId[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '[]') as unknown
    return Array.isArray(raw) ? raw.filter(isSpecialCharacterId) : []
  } catch {
    return []
  }
}

let allowed: SpecialCharacterId[] = typeof localStorage === 'undefined' ? [] : readCache()
const listeners = new Set<(list: SpecialCharacterId[]) => void>()
let watching = false

function publish(list: SpecialCharacterId[]) {
  allowed = list
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(list))
  } catch {
    // Private mode: the list is fetched again next time.
  }
  for (const listener of listeners) listener(list)
}

function asIdList(data: unknown): SpecialCharacterId[] {
  let value = data
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value) as unknown
    } catch {
      return []
    }
  }
  return Array.isArray(value) ? value.filter(isSpecialCharacterId) : []
}

async function refreshAllowed(signedIn: boolean) {
  if (!supabase || !signedIn) {
    publish([])
    return
  }
  const { data, error } = await supabase.rpc('my_special_characters')
  // Keep the last list if the database update is missing or the network drops.
  if (error) return
  publish(asIdList(data))
}

function watchAllowed() {
  if (watching) return
  watching = true
  const client = supabase
  if (!client) {
    publish([])
    return
  }
  const pull = () => {
    void client.auth.getSession().then(({ data }) => refreshAllowed(Boolean(data.session)))
  }
  pull()
  client.auth.onAuthStateChange((event, session) => {
    if (event === 'TOKEN_REFRESHED') return
    void refreshAllowed(Boolean(session))
  })
  // Admin can grant a character while this tab is open. Pick it up when the player comes back.
  window.addEventListener('focus', pull)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') pull()
  })
}

const OFFERED_KEY = 'lazy-cub-special-offered'

function readOffered(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(OFFERED_KEY) ?? '[]') as unknown
    return new Set(Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : [])
  } catch {
    return new Set()
  }
}

/**
 * The first time a grant shows up, wear it if the player has not chosen a special character.
 * Later grants are remembered, so turning one off does not put it back on.
 */
export function claimNewSpecial(
  allowedIds: readonly SpecialCharacterId[],
  worn: SpecialCharacterId | null,
): SpecialCharacterId | null {
  const offered = readOffered()
  let claim: SpecialCharacterId | null = null
  let dirty = false
  for (const id of allowedIds) {
    if (offered.has(id)) continue
    offered.add(id)
    dirty = true
    if (!worn) claim = id
  }
  if (dirty) {
    try {
      localStorage.setItem(OFFERED_KEY, JSON.stringify([...offered]))
    } catch {
      // Private mode: the next visit can offer it again.
    }
  }
  return claim
}

/** Special characters the signed-in player is allowed to wear. Always empty for guests and demo players. */
export function useSpecialCharacters(): SpecialCharacterId[] {
  const [list, setList] = useState(allowed)
  useEffect(() => {
    watchAllowed()
    listeners.add(setList)
    setList(allowed)
    return () => {
      listeners.delete(setList)
    }
  }, [])
  return isDemo() ? [] : list
}
