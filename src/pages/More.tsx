import { ChevronRight } from 'lucide-react'
import { useData } from '../state/DataContext'
import { BOTTOM_ADMIN, BOTTOM_VIEWER, routesFor } from '../layout/routes'
import { Card } from '../ui'

/** "Mere" på mobil: resten af siderne. */
export default function More() {
  const { connection } = useData()
  const viewer = connection.role === 'viewer'
  const inBottom = viewer ? BOTTOM_VIEWER : BOTTOM_ADMIN
  const rest = routesFor(viewer).filter((r) => !inBottom.includes(r.path))
  return (
    <Card>
      <nav className="link-list" aria-label="Flere sider">
        {rest.map((r) => (
          <a key={r.path} href={`#${r.path}`}>
            <r.icon size={20} aria-hidden />
            {r.title}
            <ChevronRight size={18} aria-hidden />
          </a>
        ))}
      </nav>
    </Card>
  )
}
