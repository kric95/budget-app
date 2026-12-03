import { describe, expect, it } from 'vitest'
import { formatKr, fromOre, parseDanishNumber, roundKrOre, toOre } from '../money'

describe('money', () => {
  it('toOre/fromOre undgår float-støj', () => {
    expect(toOre(0.1 + 0.2)).toBe(30)
    expect(toOre(2539.32)).toBe(253932)
    expect(toOre(-61973.48)).toBe(-6197348)
    expect(fromOre(253932)).toBe(2539.32)
    expect(Object.is(toOre(-0), 0)).toBe(true)
  })

  it('roundKrOre runder halvt væk fra nul', () => {
    expect(roundKrOre(3750)).toBe(3800)
    expect(roundKrOre(-3750)).toBe(-3800)
    expect(roundKrOre(3749)).toBe(3700)
    expect(roundKrOre(-68772)).toBe(-68800)
    expect(roundKrOre(0)).toBe(0)
  })

  it('formatKr', () => {
    expect(formatKr(19611)).toBe('19.611 kr.')
    expect(formatKr(2539.32)).toBe('2.539,32 kr.')
    expect(formatKr(0)).toBe('0 kr.')
    expect(formatKr(-35)).toBe('−35 kr.')
    expect(formatKr(35, { sign: true })).toBe('+35 kr.')
    expect(formatKr(-35, { sign: true })).toBe('−35 kr.')
    expect(formatKr(1234.5, { noUnit: true })).toBe('1.234,50')
  })

  it('parseDanishNumber', () => {
    expect(parseDanishNumber('1.234,56')).toBe(1234.56)
    expect(parseDanishNumber('1234,56')).toBe(1234.56)
    expect(parseDanishNumber('1234.56')).toBe(1234.56)
    expect(parseDanishNumber('−12')).toBe(-12)
    expect(parseDanishNumber('-12')).toBe(-12)
    expect(parseDanishNumber('1.234')).toBe(1234)
    expect(parseDanishNumber(' 19 611 kr.')).toBe(19611)
    expect(parseDanishNumber('abc')).toBeNull()
    expect(parseDanishNumber('')).toBeNull()
    expect(parseDanishNumber('1,2,3')).toBeNull()
  })
})
