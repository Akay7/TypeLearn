import { effectScope } from 'vue'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { useIsPhone } from '../device'
import { ensureWindow, fakeOnWindow, removeFromWindow } from '../../__tests__/fakeWindow'

/** A fake `MediaQueryList`, keyed by query string, whose `matches` a test can
 * flip and whose listeners a test can fire — standing in for the browser API
 * vitest's node environment does not provide. */
function fakeMatchMedia(initial: Record<string, boolean>) {
  type Listener = () => void
  const lists = new Map<string, { matches: boolean; listeners: Set<Listener> }>()

  const matchMedia = (query: string) => {
    let state = lists.get(query)
    if (!state) {
      state = { matches: Boolean(initial[query]), listeners: new Set() }
      lists.set(query, state)
    }
    const list = state

    return {
      get matches() {
        return list.matches
      },
      addEventListener: (_event: string, listener: Listener) => list.listeners.add(listener),
      removeEventListener: (_event: string, listener: Listener) => list.listeners.delete(listener),
    }
  }

  /** Flips a query's `matches` and fires its listeners, the way the browser
   * would when the viewport or input mode changes. */
  matchMedia.set = (query: string, matches: boolean) => {
    const state = lists.get(query)
    if (!state) throw new Error(`nothing has asked for ${query}`)
    state.matches = matches
    state.listeners.forEach((listener) => listener())
  }

  matchMedia.listenerCount = (query: string) => lists.get(query)?.listeners.size ?? 0

  return matchMedia
}

const SMALL_SCREEN = '(max-width: 640px)'
const TOUCH_PRIMARY = '(hover: none) and (pointer: coarse)'

beforeEach(() => {
  ensureWindow()
})

afterEach(() => {
  removeFromWindow('matchMedia')
})

describe('phone classification', () => {
  it('is a phone when the screen is small and the pointer is touch-primary', () => {
    fakeOnWindow('matchMedia', fakeMatchMedia({ [SMALL_SCREEN]: true, [TOUCH_PRIMARY]: true }))

    expect(useIsPhone().value).toBe(true)
  })

  it('is not a phone when the screen is small but a hover-capable pointer is present', () => {
    fakeOnWindow('matchMedia', fakeMatchMedia({ [SMALL_SCREEN]: true, [TOUCH_PRIMARY]: false }))

    expect(useIsPhone().value).toBe(false)
  })

  it('is not a phone when the pointer is touch-primary but the screen is not small', () => {
    fakeOnWindow('matchMedia', fakeMatchMedia({ [SMALL_SCREEN]: false, [TOUCH_PRIMARY]: true }))

    expect(useIsPhone().value).toBe(false)
  })

  it('falls back to not-a-phone when matchMedia is unavailable', () => {
    expect(useIsPhone().value).toBe(false)
  })

  it('follows a change to either media query live', () => {
    const matchMedia = fakeMatchMedia({ [SMALL_SCREEN]: false, [TOUCH_PRIMARY]: true })
    fakeOnWindow('matchMedia', matchMedia)

    const isPhone = useIsPhone()
    expect(isPhone.value).toBe(false)

    matchMedia.set(SMALL_SCREEN, true)
    expect(isPhone.value).toBe(true)

    matchMedia.set(TOUCH_PRIMARY, false)
    expect(isPhone.value).toBe(false)
  })

  it('stops listening once its effect scope is disposed', () => {
    const matchMedia = fakeMatchMedia({ [SMALL_SCREEN]: true, [TOUCH_PRIMARY]: true })
    fakeOnWindow('matchMedia', matchMedia)

    const scope = effectScope()
    scope.run(() => useIsPhone())

    expect(matchMedia.listenerCount(SMALL_SCREEN)).toBe(1)

    scope.stop()

    expect(matchMedia.listenerCount(SMALL_SCREEN)).toBe(0)
    expect(matchMedia.listenerCount(TOUCH_PRIMARY)).toBe(0)
  })
})
