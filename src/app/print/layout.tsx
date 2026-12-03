import { BusinessProvider } from '@/contexts/BusinessContext'
import { getBusinessContext } from '@/lib/server/businessContext'

/** Printable documents (statement, receipt, notes): no sidebar, A4 paper on screen and on print. */
export default async function PrintLayout({ children }: { children: React.ReactNode }) {
  const contextValue = await getBusinessContext()
  return <BusinessProvider value={contextValue}>{children}</BusinessProvider>
}
