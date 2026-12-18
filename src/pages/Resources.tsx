import { PageHeader } from '../components/ui'
import ResourceGuide from '../components/ResourceGuide'

export default function Resources() {
  return (
    <div>
      <PageHeader
        eyebrow="Department"
        title="Resource Guide"
        sub="Field reference for officers — landmark case law, penal codes, 10-codes, Miranda rights, speed limits, use-of-force levels, and radio signals."
      />
      <ResourceGuide />
    </div>
  )
}
