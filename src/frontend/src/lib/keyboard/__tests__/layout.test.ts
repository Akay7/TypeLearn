import { describe, expect, it } from 'vitest'

import { ANSI, type Board, type Modifier } from '../board'
import { KEDMANEE } from '../kedmanee'
import {
  defineLayout,
  keyboardModel,
  keyFor,
  modifierControls,
  modifierFor,
  withoutUntypable,
  type Cell,
  type Layer,
  type LayerDefinition,
  type Layout,
  type LayoutDefinition,
} from '../layout'

/**
 * A row of `count` copies of `char` — enough to fill a board position without a
 * fixture having to spell out 47 characters it does not care about.
 */
const filled = (count: number, char: string) => Array.from({ length: count }, () => char)

/** The shape of a board's rows, which every layer of every layout must match. */
const shapeOf = (board: Board) => board.rows.map((row) => row.fingers.length)

/** What a test calls a cell: a control's id, or the character a key types. */
const nameOf = (cell: Cell | undefined) => (cell?.kind === 'char' ? cell.char : cell?.id)

/**
 * Three layers on the ANSI board, standing in for the layouts that need one —
 * German, French, Spanish, Polish, whose `@`, `€` and diacritics live behind
 * AltGr. Deliberately a fixture and not a real German layout: shipping a board
 * nobody has proof-read against a physical keyboard would repeat the mistake
 * that put `!` on Kedmanee.
 */
function threeLayerFixture(overrides: Partial<LayoutDefinition> = {}) {
  const rowsOf = (char: string) => shapeOf(ANSI).map((count) => filled(count, char))

  const layers: LayerDefinition[] = [
    { modifier: null, rows: rowsOf('a') },
    { modifier: 'shift', rows: rowsOf('A') },
    { modifier: 'altgr', rows: rowsOf('ą') },
  ]

  // One distinguishable key per layer, so a test can ask which layer holds what.
  layers[0].rows[2][0] = 'e'
  layers[1].rows[2][0] = 'E'
  layers[2].rows[2][0] = '€'

  return defineLayout({
    language: 'xx',
    name: 'Fixture',
    board: ANSI,
    layers,
    ...overrides,
  })
}

describe('a layout must fit its board', () => {
  it('accepts a layout whose every layer covers the board', () => {
    const fixture = threeLayerFixture()

    fixture.layers.forEach((layer) => {
      expect(layer.rows.map((keys) => keys.length)).toEqual(shapeOf(ANSI))
    })
  })

  it('refuses a layer with a row of the wrong length', () => {
    // The defect this whole arrangement exists to make unrepresentable: a shift
    // layer one key longer than the base layer, which used to be absorbed by
    // extending the finger table and showed up as a board that reshaped itself.
    expect(() =>
      threeLayerFixture({
        layers: [
          { modifier: null, rows: shapeOf(ANSI).map((count) => filled(count, 'a')) },
          {
            modifier: 'shift',
            rows: shapeOf(ANSI).map((count, row) => filled(row === 3 ? count + 1 : count, 'A')),
          },
        ],
      }),
    ).toThrow(/row 3 has 11 keys, but that row of the ANSI board has 10/)
  })

  it('refuses a layout with the wrong number of rows', () => {
    expect(() =>
      threeLayerFixture({
        layers: [{ modifier: null, rows: [filled(13, 'a')] }],
      }),
    ).toThrow(/has 1 rows, but the ANSI board has 4/)
  })

  it('refuses a layer reached by a modifier the board does not have', () => {
    expect(() =>
      threeLayerFixture({
        layers: [
          { modifier: null, rows: shapeOf(ANSI).map((count) => filled(count, 'a')) },
          // @ts-expect-error -- deliberately not a Modifier: the runtime check is what is under test
          { modifier: 'hyper', rows: shapeOf(ANSI).map((count) => filled(count, 'A')) },
        ],
      }),
    ).toThrow(/no hyper key/)
  })

  it('refuses two layers reached by the same modifier', () => {
    expect(() =>
      threeLayerFixture({
        layers: [
          { modifier: null, rows: shapeOf(ANSI).map((count) => filled(count, 'a')) },
          { modifier: 'shift', rows: shapeOf(ANSI).map((count) => filled(count, 'A')) },
          { modifier: 'shift', rows: shapeOf(ANSI).map((count) => filled(count, 'B')) },
        ],
      }),
    ).toThrow(/same modifier/)
  })

  it('refuses a base layer that claims a modifier', () => {
    expect(() =>
      threeLayerFixture({
        layers: [{ modifier: 'shift', rows: shapeOf(ANSI).map((count) => filled(count, 'a')) }],
      }),
    ).toThrow(/first layer is the base layer/)
  })
})

describe('a layout with a third layer', () => {
  const fixture = threeLayerFixture()

  it('finds a character on whichever layer holds it', () => {
    expect(keyFor(fixture, 'e')?.layer).toBe(0)
    expect(keyFor(fixture, 'E')?.layer).toBe(1)
    expect(keyFor(fixture, '€')?.layer).toBe(2)
  })

  it('names the modifier that reaches it', () => {
    expect(modifierFor(fixture, 'e')).toBeNull()
    expect(modifierFor(fixture, 'E')).toBe('shift')
    expect(modifierFor(fixture, '€')).toBe('altgr')
  })

  it('offers a control for every modifier it declares', () => {
    expect(modifierControls(fixture).map((key) => key.id)).toEqual([
      'shift-left',
      'shift-right',
      'altgr',
    ])
  })

  it('does not offer a control for a modifier it has no layer for', () => {
    // The same board carries this layout and Kedmanee; only this one has AltGr.
    expect(modifierControls(KEDMANEE).map((key) => key.id)).toEqual(['shift-left', 'shift-right'])
  })

  it('answers for its own typable set', () => {
    // Each layout decides what it can be asked for, from the keys it declares.
    expect(withoutUntypable(fixture, 'e€!')).toBe('e€')
    expect(withoutUntypable(KEDMANEE, 'e€ก')).toBe('ก')
  })
})

describe('what the keyboard draws', () => {
  const fixture = threeLayerFixture()

  it('draws the board once per layer, never changing its shape', () => {
    const widths = (modifier: Modifier | null) =>
      keyboardModel(fixture, modifier).rows.map((row) => row.cells.map((cell) => cell.width))

    expect(widths('shift')).toEqual(widths(null))
    expect(widths('altgr')).toEqual(widths(null))
  })

  it('draws the layer the held modifier reaches', () => {
    const homeKey = (modifier: Modifier | null) =>
      nameOf(keyboardModel(fixture, modifier).rows[2].cells[0])

    expect(homeKey(null)).toBe('e')
    expect(homeKey('shift')).toBe('E')
    expect(homeKey('altgr')).toBe('€')
  })

  it('marks the held modifier and only that one', () => {
    const held = (modifier: Modifier | null) =>
      keyboardModel(fixture, modifier)
        .rows.flatMap((row) => row.cells)
        .concat(keyboardModel(fixture, modifier).space.cells)
        .filter((cell) => cell.kind !== 'char' && cell.active)
        .map(nameOf)

    expect(held(null)).toEqual([])
    expect(held('shift')).toEqual(['shift-left', 'shift-right'])
    expect(held('altgr')).toEqual(['altgr'])
  })

  it('puts the AltGr key beside the space bar, where a physical board has it', () => {
    expect(keyboardModel(fixture, null).space.cells.map(nameOf)).toEqual([
      ' ',
      'altgr',
    ])
  })

  it('draws no key without something written on it', () => {
    // A blank key is what a piece of furniture looks like when it is declared
    // on the board but has no label to render — an empty keycap beside the
    // space bar, which a learner can only read as "press me for something".
    for (const layout of [KEDMANEE, fixture]) {
      for (const modifier of [null, 'shift', 'altgr'] as const) {
        const model = keyboardModel(layout, modifier)
        const cells = [...model.rows.flatMap((row) => row.cells), ...model.space.cells]

        expect(cells.filter((cell) => !cell.label).map(nameOf)).toEqual([])
      }
    }
  })

  it('leaves the space row to the space bar for a layout without AltGr', () => {
    expect(keyboardModel(KEDMANEE, null).space.cells.map(nameOf)).toEqual([' '])
  })

  it('keeps Backspace on the number row and Shift around the bottom row', () => {
    const model = keyboardModel(KEDMANEE, null)

    expect(nameOf(model.rows[0].cells.at(-1))).toBe('backspace')
    expect(nameOf(model.rows[3].cells.at(0))).toBe('shift-left')
    expect(nameOf(model.rows[3].cells.at(-1))).toBe('shift-right')
  })

  it('falls back to the base layer for a modifier this layout does not have', () => {
    // Kedmanee has no AltGr layer; asking for one shows the base layer rather
    // than an empty board.
    expect(nameOf(keyboardModel(KEDMANEE, 'altgr').rows[2].cells[1])).toBe(
      nameOf(keyboardModel(KEDMANEE, null).rows[2].cells[1]),
    )
  })
})

describe('a position keeps its finger', () => {
  const fixture = threeLayerFixture()

  it('across every layer of a layout', () => {
    const fingers = (layer: Layer) => layer.rows.map((keys) => keys.map((key) => key.finger))

    fixture.layers.forEach((layer) => {
      expect(fingers(layer)).toEqual(fingers(fixture.layers[0]))
    })
  })

  it('across two layouts on the same board', () => {
    // The finger belongs to the board, so a German layout and a Thai one guide
    // the same finger to the same position.
    const fingers = (layout: Layout) => layout.layers[0].rows.map((keys) => keys.map((key) => key.finger))

    expect(fingers(fixture)).toEqual(fingers(KEDMANEE))
  })
})

describe('the index fingers rest on exactly one key each', () => {
  const fixture = threeLayerFixture()

  /** Every `home` flag of a layout, flattened in the same shape as `shapeOf`. */
  const homes = (layout: Layout, layer = 0) =>
    layout.layers[layer].rows.map((keys) => keys.map((key) => key.home))

  it('marks only the home row keys under the left and right index fingers', () => {
    // Row 2 is the home row on the ANSI board; columns 3 and 6 are F and J —
    // the two positions an index finger rests on, not the two it reaches
    // (columns 4 and 5) while it is pressing something else.
    const flags = homes(fixture)[2]

    expect(flags).toEqual([false, false, false, true, false, false, true, false, false, false, false])
  })

  it('marks no key outside the home row', () => {
    const flags = homes(fixture)

    expect(flags[0].some(Boolean)).toBe(false)
    expect(flags[1].some(Boolean)).toBe(false)
    expect(flags[3].some(Boolean)).toBe(false)
  })

  it('does not depend on the layer', () => {
    fixture.layers.forEach((_, layer) => {
      expect(homes(fixture, layer)).toEqual(homes(fixture, 0))
    })
  })

  it('does not depend on the layout', () => {
    // The home position belongs to the board, exactly like the finger it marks.
    expect(homes(fixture)).toEqual(homes(KEDMANEE))
  })
})
