import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ensureWindow, fakeOnWindow } from '../../__tests__/fakeWindow'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function fakeStorage({ broken = false } = {}): Pick<Storage, 'getItem' | 'setItem'> {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => {
      if (broken) throw new Error('storage disabled')
      return data.get(key) ?? null
    },
    setItem: (key: string, value: string) => {
      if (broken) throw new Error('storage disabled')
      data.set(key, String(value))
    },
  }
}

// A fresh module each time: the in-memory fallback is module state.
async function load() {
  vi.resetModules()
  return (await import('../clientId')).clientId
}

beforeEach(() => {
  ensureWindow()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the browser client id', () => {
  it('is a UUID, made once and kept', async () => {
    fakeOnWindow('localStorage', fakeStorage())
    const clientId = await load()

    const first = clientId()

    expect(first).toMatch(UUID)
    expect(clientId()).toBe(first)
    expect(window.localStorage.getItem('typelearn.clientId')).toBe(first)
  })

  it('survives a reload', async () => {
    fakeOnWindow('localStorage', fakeStorage())
    const first = (await load())()

    expect((await load())()).toBe(first)
  })

  it('replaces a stored value that is not a UUID', async () => {
    fakeOnWindow('localStorage', fakeStorage())
    window.localStorage.setItem('typelearn.clientId', 'tampered')

    expect((await load())()).toMatch(UUID)
  })

  it('lasts the visit when storage is refused', async () => {
    fakeOnWindow('localStorage', fakeStorage({ broken: true }))
    const clientId = await load()

    const first = clientId()

    expect(first).toMatch(UUID)
    expect(clientId()).toBe(first)
  })
})
