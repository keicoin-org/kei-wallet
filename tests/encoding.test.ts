/**
 * Every source file is UTF-8.
 *
 * An editor that saves one file as CP1252 does not fail loudly: `tsc` reads it,
 * vitest reads it, and the only symptom is a replacement character in whatever
 * string the bad byte landed in. `vite build` is the one step that refuses
 * ("stream did not contain valid UTF-8"), which makes this a defect that ships
 * green tests and a broken bundle.
 */
import { describe, expect, test } from 'vitest'

const sources = import.meta.glob('../src/**/*', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

describe('source encoding', () => {
  test('every file under src/ decodes as UTF-8', () => {
    const decoded = Object.entries(sources).filter(([, text]) => text.includes('�'))
    expect(Object.keys(sources).length).toBeGreaterThan(0)
    expect(decoded.map(([path]) => path)).toEqual([])
  })
})
