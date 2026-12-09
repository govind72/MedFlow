import { BusinessProvider } from '@/contexts/BusinessContext'
import { LookupsProvider } from '@/contexts/LookupsContext'
import { getBusinessContext } from '@/lib/server/businessContext'

/** Printable documents (statement, receipt, notes, orders): no sidebar, A4 paper on screen and on print. */
export default async function PrintLayout({ children }: { children: React.ReactNode }) {
  const contextValue = await getBusinessContext()
  return <BusinessProvider value={contextValue}><LookupsProvider>{children}</LookupsProvider></BusinessProvider>
}
