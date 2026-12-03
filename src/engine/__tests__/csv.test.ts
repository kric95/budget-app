import { describe, expect, it } from 'vitest'
import { combineText, decodeCsvBytes, parseCsvDate, parseNordeaCsv, NOT_NORDEA } from '../csv'

const HEAD = 'Bogføringsdato;Beløb;Afsender;Modtager;Navn;Beskrivelse;Saldo;Valuta;Afstemt;'

describe('csv', () => {
  it('BOM, tusindtal, negativt beløb og Navn/Beskrivelse', () => {
    const text = '﻿' + [
      HEAD,
      '2030/12/03;-1.234,56;0;;FIRMA;FIRMA;10.000,00;DKK;;',
      '2030/12/02;99,00;;0;;Fra konto;11.234,56;DKK;;',
      '2030/12/01;-5,00;0;;Navn A;Tekst B;11.135,56;DKK;;',
    ].join('\r\n') + '\r\n'
    const r = parseNordeaCsv(text)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.rows).toEqual([
      { date: '2030-12-03', amount: -1234.56, text: 'FIRMA', balance: 10000 },
      { date: '2030-12-02', amount: 99, text: 'Fra konto', balance: 11234.56 },
      { date: '2030-12-01', amount: -5, text: 'Navn A · Tekst B', balance: 11135.56 },
    ])
  })

  it('"Reserveret" springes over og tælles som ikke bogført; fremmed valuta er fejl', () => {
    const r = parseNordeaCsv([HEAD, 'Reserveret;-10,00;;;;X;;DKK;;', '2030/12/01;-10,00;;;;Y;100,00;EUR;;'].join('\n'))
    expect(r.ok && r.notBooked).toBe(1)
    expect(r.ok && r.rows.length).toBe(0)
    expect(r.ok && r.errors[0].message).toContain('EUR')
  })

  it('forkert fil giver dansk fejl', () => {
    expect(parseNordeaCsv('a;b;c\n1;2;3')).toEqual({ ok: false, error: NOT_NORDEA })
  })

  it('datoformater', () => {
    expect(parseCsvDate('2030/1/5')).toBe('2030-01-05')
    expect(parseCsvDate('2030-12-03')).toBe('2030-12-03')
    expect(parseCsvDate('03-12-2030')).toBe('2030-12-03')
    expect(parseCsvDate('Reserveret')).toBeNull()
  })

  it('windows-1252 som fallback', () => {
    const latin1 = new Uint8Array([...(HEAD + '\n')].map((c) => c.charCodeAt(0)))
    expect(decodeCsvBytes(latin1).startsWith('Bogføringsdato')).toBe(true)
  })

  it('combineText', () => {
    expect(combineText(' A ', 'A')).toBe('A')
    expect(combineText('', 'B')).toBe('B')
    expect(combineText('A', '')).toBe('A')
  })
})
