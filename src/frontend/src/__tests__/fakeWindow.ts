/**
 * Test-only: hang a partial fake off `window`.
 *
 * Vitest runs most suites in Node, which has no `window` at all, so a suite
 * stands one up and attaches only what the code under test reads, such as a
 * `localStorage` with the two methods it calls, or a `matchMedia` a test can
 * flip. The fakes are partial on purpose. This is the one place that lets them
 * stand in for the real type, so no suite has to cast.
 */

type Scope = { window?: Record<string, unknown> }

/** Make sure there is a `window`, as an empty object if the environment has
 * none. */
export function ensureWindow(): Record<string, unknown> {
  const scope = globalThis as unknown as Scope
  scope.window ??= {}
  return scope.window
}

/** Install `fake` as `window[name]`, creating `window` if there is none. */
export function fakeOnWindow(name: keyof Window, fake: unknown): void {
  ensureWindow()[name] = fake
}

/** Remove what `fakeOnWindow` installed under `name`. */
export function removeFromWindow(name: keyof Window): void {
  delete (globalThis as unknown as Scope).window?.[name]
}

/** The `localStorage` fake the suites share the shape of: the two methods the
 * code calls, plus `broken()`, which makes both throw the way a browser with
 * storage disabled does. */
export interface FakeStorage extends Pick<Storage, 'getItem' | 'setItem'> {
  broken(): void
}
