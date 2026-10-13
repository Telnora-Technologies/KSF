import type { View } from 'react-native'

// A small global table of "which real element is this target id right now". TourTarget fills it in.
// Nothing here talks to the server.

export type TargetRect = { x: number; y: number; width: number; height: number }

type ViewRef = { current: View | null }
export type Inset = { top?: number; right?: number; bottom?: number; left?: number }
type Entry = { token: number; ref: ViewRef; inModal: boolean; inset?: Inset }

const entries = new Map<string, Entry[]>()
const listeners = new Set<() => void>()
const tapListeners = new Set<(id: string) => void>()
const screenCounts = new Map<string, number>()
let nextToken = 1

const changed = () =>
  listeners.forEach((l) => {
    try {
      l()
    } catch {
      // a listener must never break a screen
    }
  })

export const onRegistryChange = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

// `inset` trims margins that sit inside the wrapper (a card with its own margin) so the ring hugs the real element.
export const register = (id: string, ref: ViewRef, inModal = false, inset?: Inset): number => {
  const token = nextToken++
  entries.set(id, [...(entries.get(id) ?? []), { token, ref, inModal, inset }])
  changed()
  return token
}

export const unregister = (id: string, token: number) => {
  const left = (entries.get(id) ?? []).filter((e) => e.token !== token)
  if (left.length) entries.set(id, left)
  else entries.delete(id)
  changed()
}

export const isRegistered = (id: string, inModal: boolean) =>
  (entries.get(id) ?? []).some((e) => e.inModal === inModal)

const measureOne = (ref: ViewRef, inset?: Inset) =>
  new Promise<TargetRect | null>((resolve) => {
    const node = ref.current
    if (!node || typeof node.measureInWindow !== 'function') return resolve(null)
    let done = false
    const timer = setTimeout(() => {
      if (!done) {
        done = true
        resolve(null)
      }
    }, 400)
    try {
      node.measureInWindow((x, y, width, height) => {
        if (done) return
        done = true
        clearTimeout(timer)
        if (![x, y, width, height].every((n) => Number.isFinite(n)) || width <= 0 || height <= 0) return resolve(null)
        const l = inset?.left ?? 0
        const t = inset?.top ?? 0
        const w = width - l - (inset?.right ?? 0)
        const h = height - t - (inset?.bottom ?? 0)
        if (w <= 0 || h <= 0) return resolve(null)
        resolve({ x: x + l, y: y + t, width: w, height: h })
      })
    } catch {
      if (!done) {
        done = true
        clearTimeout(timer)
        resolve(null)
      }
    }
  })

const onScreen = (r: TargetRect, win: { width: number; height: number }) =>
  r.x + r.width > 0 && r.x < win.width && r.y + r.height > 0 && r.y < win.height

/**
 * Where is this target right now, in window coordinates? `inModal` picks which layer is asked:
 * the tutor copy inside a pop-up only sees targets inside pop-ups, the main one only the rest.
 * Returns the first copy that is really on screen; if every copy is off screen, the first one measured
 * (with `visible: false`); null when nothing is registered or measurable.
 */
export const measure = async (
  id: string,
  win: { width: number; height: number },
  inModal = false,
): Promise<{ rect: TargetRect; visible: boolean } | null> => {
  const list = (entries.get(id) ?? []).filter((e) => e.inModal === inModal)
  let firstOff: TargetRect | null = null
  for (const e of list) {
    const r = await measureOne(e.ref, e.inset)
    if (!r) continue
    if (onScreen(r, win)) return { rect: r, visible: true }
    if (!firstOff) firstOff = r
  }
  return firstOff ? { rect: firstOff, visible: false } : null
}

// Wait (up to timeoutMs) until the target can be measured and is on screen; resolves null on timeout.
// This is the "re-measure after layout and scroll" helper.
export const waitForTarget = async (
  id: string,
  win: { width: number; height: number },
  inModal = false,
  timeoutMs = 4000,
  everyMs = 300,
): Promise<TargetRect | null> => {
  const end = Date.now() + timeoutMs
  for (;;) {
    const m = await measure(id, win, inModal)
    if (m?.visible) return m.rect
    if (Date.now() >= end) return null
    await new Promise((r) => setTimeout(r, everyMs))
  }
}

// ---- taps: TourTarget reports a real finger tap that ended on it ----
export const onTargetTap = (l: (id: string) => void) => {
  tapListeners.add(l)
  return () => {
    tapListeners.delete(l)
  }
}
export const notifyTargetTap = (id: string) => {
  tapListeners.forEach((l) => {
    try {
      l(id)
    } catch {
      // ignore
    }
  })
}

// ---- screens that are not routes (a pop-up such as the change-password form) ----
export const markScreenPresent = (key: string) => {
  screenCounts.set(key, (screenCounts.get(key) ?? 0) + 1)
  changed()
  return () => {
    const n = (screenCounts.get(key) ?? 1) - 1
    if (n <= 0) screenCounts.delete(key)
    else screenCounts.set(key, n)
    changed()
  }
}
export const presentScreens = (): string[] => Array.from(screenCounts.keys())
