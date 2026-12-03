import { BusinessProvider } from '@/contexts/BusinessContext'
import { LookupsProvider } from '@/contexts/LookupsContext'
import { AppShell } from '@/components/layout/AppShell'
import { NumberScrollFix } from '@/components/ui/NumberScrollFix'
import { getBusinessContext } from '@/lib/server/businessContext'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const contextValue = await getBusinessContext()

  return (
    <BusinessProvider value={contextValue}>
      <LookupsProvider>
      <NumberScrollFix />
      <AppShell>{children}</AppShell>
      </LookupsProvider>
    </BusinessProvider>
  )
}
