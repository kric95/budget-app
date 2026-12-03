import { Construction } from 'lucide-react'
import { Card, EmptyState } from './Card'

export function ComingSoon({ what }: { what: string }) {
  return (
    <Card>
      <EmptyState icon={<Construction size={22} />} title="Kommer snart">
        {what}
      </EmptyState>
    </Card>
  )
}
