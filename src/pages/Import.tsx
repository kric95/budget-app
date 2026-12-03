import { useRef, useState, type DragEvent } from 'react'
import { AlertTriangle, CheckCircle2, FileText, UploadCloud } from 'lucide-react'
import { useData } from '../state/DataContext'
import { navigate } from '../router/hashRouter'
import { readCsvFile, type CsvParseResult, type ParsedRow } from '../engine/csv'
import { applyImport, planImport, type ImportPlan } from '../engine/matching'
import { formatDate } from '../engine/months'
import { Amount, Button, Card, CardHeader, StatTile, Table, useToast } from '../ui'
import { AllocationChips } from '../features/AllocationChip'

type Preview = { fileName: string; rows: ParsedRow[]; csv: Extract<CsvParseResult, { ok: true }>; plan: ImportPlan }

export default function Import() {
  const { data, dispatch } = useData()
  const toast = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [done, setDone] = useState<{ new: number; review: number } | null>(null)

  const handle = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    setDone(null)
    try {
      const csv = await readCsvFile(file)
      if (!csv.ok) {
        setError(csv.error)
        return
      }
      setPreview({ fileName: file.name, rows: csv.rows, csv, plan: planImport(data, csv.rows) })
    } catch {
      setError('Filen kunne ikke læses.')
    }
  }

  const save = () => {
    if (!preview) return
    const { rows, fileName, plan } = preview
    const importId = plan.importId
    dispatch({
      message: `Import: Nordea CSV (${rows.length} rækker)`,
      // Planlæg igen mod de nyeste data, så dubletter altid fanges
      apply: (d) => applyImport(d, planImport(d, rows, importId), fileName, new Date().toISOString()),
    })
    const n = plan.summary.new
    const r = plan.summary.needsReview
    setDone({ new: n, review: r })
    setPreview(null)
    toast(
      `${n} posteringer importeret${r ? ` – ${r} mangler kategori` : ''}`,
      r ? { label: 'Gennemgå nu', onClick: () => navigate('/indbakke') } : undefined,
    )
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDrag(false)
    void handle(e.dataTransfer.files?.[0])
  }

  if (preview) {
    const s = preview.plan.summary
    return (
      <div className="stack">
        <div className="row">
          <FileText size={18} className="muted" aria-hidden />
          <strong>{preview.fileName}</strong>
          <div className="spacer" />
          <Button variant="ghost" onClick={() => setPreview(null)}>Annullér</Button>
          <Button variant="primary" onClick={save} disabled={s.new === 0}>Gem import</Button>
        </div>
        <div className="tiles tiles-6">
          <StatTile label="Rækker i filen" value={s.rows} />
          <StatTile label="Nye" value={s.new} />
          <StatTile label="Dubletter" value={s.duplicates} sub="allerede importeret" />
          <StatTile label="Før startdato" value={s.skipped} sub="allerede med fra Excel" />
          <StatTile label="Automatisk kategoriseret" value={s.autoCategorized} />
          <StatTile label="Kræver dig" value={s.needsReview} tone={s.needsReview ? 'warning' : undefined} />
        </div>
        {(preview.csv.notBooked > 0 || preview.csv.errors.length > 0) && (
          <div className="alert alert-warning">
            <AlertTriangle aria-hidden />
            <div>
              {preview.csv.notBooked > 0 && <div>{preview.csv.notBooked} rækker er ikke bogført endnu (fx "Reserveret") og springes over.</div>}
              {preview.csv.errors.map((e) => <div key={e.line}>Linje {e.line}: {e.message} – importeres ikke.</div>)}
            </div>
          </div>
        )}
        <Card>
          <CardHeader title={s.new ? `${s.new} nye posteringer` : 'Ingen nye posteringer'} />
          <Table
            caption="Nye posteringer"
            rows={preview.plan.transactions}
            rowKey={(t) => t.id}
            empty={<p className="card-body muted">Alle rækker er allerede importeret. Overlap er ok – dubletter springes automatisk over.</p>}
            columns={[
              { key: 'date', header: 'Dato', render: (t) => formatDate(t.date, true) },
              { key: 'text', header: 'Tekst', render: (t) => t.text },
              { key: 'amount', header: 'Beløb', align: 'right', render: (t) => <Amount kr={t.amount} /> },
              { key: 'sugg', header: 'Forslag', render: (t) => <AllocationChips data={data} allocations={t.allocations} /> },
            ]}
          />
        </Card>
      </div>
    )
  }

  return (
    <div className="stack">
      {done && (
        <div className="alert alert-ok">
          <CheckCircle2 aria-hidden />
          <div className="row" style={{ flex: 1 }}>
            <span>{done.new} posteringer importeret{done.review ? ` – ${done.review} mangler kategori` : ''}.</span>
            <div className="spacer" />
            {done.review > 0 && <Button size="sm" variant="primary" onClick={() => navigate('/indbakke')}>Gennemgå nu</Button>}
          </div>
        </div>
      )}
      <div className="import-grid">
        <label
          className={`dropzone${drag ? ' drag' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
        >
          <input ref={inputRef} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { void handle(e.target.files?.[0]); e.target.value = '' }} />
          <UploadCloud size={36} aria-hidden />
          <strong>Træk CSV-filen hertil eller klik for at vælge</strong>
          <span className="small muted">Eksport fra Nordea Netbank (.csv)</span>
        </label>
        <Card className="card-pad">
          <h3 style={{ marginBottom: 8 }}>Sådan henter du filen</h3>
          <ol className="guide">
            <li>Log på Nordea Netbank</li>
            <li>Vælg budgetkontoen → posteringer</li>
            <li>Vælg periode (fra sidste import)</li>
            <li>Eksportér som CSV</li>
          </ol>
          <p className="small muted" style={{ marginTop: 8 }}>Overlap er ok – dubletter springes automatisk over.</p>
        </Card>
      </div>
      {error && <div className="alert alert-error" role="alert"><AlertTriangle aria-hidden />{error}</div>}

      <Card>
        <CardHeader title="Tidligere importer" />
        <Table
          caption="Tidligere importer"
          rows={[...data.importLog].reverse()}
          rowKey={(i) => i.id}
          empty={<p className="card-body muted">Ingen importer endnu. Importér din første CSV fra Nordea.</p>}
          columns={[
            { key: 'when', header: 'Importeret', render: (i) => formatDate(i.importedAt.slice(0, 10), true) },
            { key: 'file', header: 'Fil', render: (i) => i.fileName },
            { key: 'period', header: 'Periode', render: (i) => (i.firstDate && i.lastDate ? `${formatDate(i.firstDate)} – ${formatDate(i.lastDate, true)}` : '–') },
            { key: 'new', header: 'Nye', align: 'right', render: (i) => i.new },
            { key: 'auto', header: 'Automatisk', align: 'right', render: (i) => i.autoCategorized },
            { key: 'review', header: 'Kræver dig', align: 'right', render: (i) => i.needsReview },
          ]}
        />
      </Card>
    </div>
  )
}

