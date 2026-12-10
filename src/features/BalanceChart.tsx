import {
  CartesianGrid, ComposedChart, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis,
} from 'recharts'
import type { ISODate } from '../types'
import { formatKr } from '../engine/money'
import { formatDate } from '../engine/months'
import { dayMs, type ChartRow } from './balanceData'

const BLUE = '#2563EB'
const GRID = '#E3E7ED'
const TEXT2 = '#475467'
const WARN = '#DC6803'
const SHORT = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']

function monthTicks(min: number, max: number): number[] {
  const out: number[] = []
  const d = new Date(min)
  let y = d.getUTCFullYear(), m = d.getUTCMonth() + 1
  if (m > 11) { y++; m = 0 }
  for (let t = Date.UTC(y, m, 1); t <= max; ) {
    out.push(t)
    m++
    if (m > 11) { y++; m = 0 }
    t = Date.UTC(y, m, 1)
  }
  return out
}

const yTick = (v: number) => formatKr(Math.round(v / 1000) * 1000, { noUnit: true })

function TooltipBox({ active, payload }: { active?: boolean; payload?: { payload: ChartRow }[] }) {
  if (!active || !payload?.length) return null
  const r = payload[0].payload
  return (
    <div className="chart-tip">
      <strong>{formatDate(r.date, true)}</strong>
      {r.actual !== undefined && <div><span className="sw sw-solid" />Faktisk saldo <b className="num">{formatKr(r.actual)}</b></div>}
      {r.modelled !== undefined && <div><span className="sw sw-dot" />Beregnet månedsslut <b className="num">{formatKr(r.modelled)}</b></div>}
      {r.forecast !== undefined && r.actual === undefined && <div><span className="sw sw-dash" />Prognose <b className="num">{formatKr(r.forecast)}</b></div>}
      {r.labels && r.labels.length > 0 && <ul>{r.labels.slice(0, 5).map((l, i) => <li key={i}>{l}</li>)}</ul>}
    </div>
  )
}

export function BalanceLegend({ showModelled = true }: { showModelled?: boolean }) {
  return (
    <div className="chart-legend" aria-hidden>
      <span><span className="sw sw-solid" />Faktisk saldo (Nordea)</span>
      {showModelled && <span><span className="sw sw-dot" />Beregnet månedsslut (Excel)</span>}
      <span><span className="sw sw-dash" />Prognose</span>
      <span><span className="sw sw-warn" />Advarselsgrænse</span>
    </div>
  )
}

/** Saldograf: én størrelse i tre tilstande, adskilt med linjestil (ikke farve). */
export function BalanceChart({ rows, warning, today, min, height = 320, compact }: {
  rows: ChartRow[]
  warning: number
  today: ISODate
  min?: { date: ISODate; balance: number }
  height?: number
  compact?: boolean
}) {
  if (rows.length === 0) return null
  const tMin = rows[0].t, tMax = rows[rows.length - 1].t
  const ticks = monthTicks(tMin, tMax)
  const values = rows.flatMap((r) => [r.actual, r.modelled, r.forecast].filter((v): v is number => v !== undefined))
  const lo = Math.min(0, ...values, warning)
  const hi = Math.max(...values, warning)
  const pad = (hi - lo) * 0.08
  return (
    <div style={{ width: '100%', height }} role="img" aria-label="Graf over saldoen: faktisk, beregnet og prognose">
      <ResponsiveContainer>
        <ComposedChart data={rows} margin={{ top: compact ? 8 : 24, right: compact ? 8 : 16, bottom: 0, left: compact ? 0 : 8 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="t" type="number" scale="time" domain={[tMin, tMax]} ticks={ticks}
            tickFormatter={(t: number) => SHORT[new Date(t).getUTCMonth()]} tick={{ fill: TEXT2, fontSize: 12 }} axisLine={{ stroke: GRID }} tickLine={false} />
          <YAxis domain={[Math.floor(lo - pad), Math.ceil(hi + pad)]} tickFormatter={yTick} tick={{ fill: TEXT2, fontSize: 12 }}
            axisLine={false} tickLine={false} width={compact ? 36 : 64} hide={compact} />
          <Tooltip content={<TooltipBox />} cursor={{ stroke: TEXT2, strokeWidth: 1 }} />
          <ReferenceLine y={warning} stroke={WARN} strokeWidth={1.5} strokeDasharray="2 3"
            label={compact ? undefined : { value: 'Advarselsgrænse', position: 'insideBottomRight', fill: TEXT2, fontSize: 12 }} />
          {lo < 0 && <ReferenceLine y={0} stroke={TEXT2} strokeWidth={1} />}
          <ReferenceLine x={dayMs(today)} stroke={TEXT2} strokeWidth={1}
            label={compact ? undefined : { value: 'I dag', position: 'insideTopLeft', fill: TEXT2, fontSize: 12 }} />
          <Line type="stepAfter" dataKey="actual" stroke={BLUE} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} name="Faktisk saldo" />
          <Line type="stepAfter" dataKey="forecast" stroke={BLUE} strokeWidth={2} strokeDasharray="6 4" dot={false} connectNulls isAnimationActive={false} name="Prognose" />
          <Scatter dataKey="modelled" fill="#FFFFFF" stroke={BLUE} strokeWidth={2} isAnimationActive={false} name="Beregnet" shape="circle" />
          {min && (
            <ReferenceDot x={dayMs(min.date)} y={min.balance} r={5} fill={BLUE} stroke="#FFFFFF" strokeWidth={2}
              label={compact ? undefined : {
                value: `Laveste: ${formatKr(min.balance)} (${formatDate(min.date)})`,
                position: dayMs(min.date) > tMin + (tMax - tMin) * 0.75 ? 'left' : 'right',
                fill: '#101828', fontSize: 12,
              }} />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

