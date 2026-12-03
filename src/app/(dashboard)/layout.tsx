import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { BusinessProvider } from '@/contexts/BusinessContext'
import { LookupsProvider } from '@/contexts/LookupsContext'
import { AppShell } from '@/components/layout/AppShell'
import { NumberScrollFix } from '@/components/ui/NumberScrollFix'
import type { BusinessContext as BusinessContextType } from '@/lib/types/database'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()

  // Verified locally from the session token where possible (see middleware).
  const { data: claimsData } = await supabase.auth.getClaims()
  const userId = claimsData?.claims?.sub

  if (!userId) {
    redirect('/login')
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select(`
      id,
      full_name,
      role,
      business:businesses(id, name, slug, logo_url)
    `)
    .eq('id', userId)
    .single()

  // If the profile query failed (e.g. RLS blocking), sign the user out first
  // to prevent an infinite redirect loop between "/" and "/login"
  if (!profile || !profile.business) {
    if (profileError) {
      console.error('Profile query failed (possibly RLS):', profileError.message)
    }
    await supabase.auth.signOut()
    redirect('/login')
  }

  // business is returned as an object (single join)
  const business = Array.isArray(profile.business)
    ? profile.business[0]
    : profile.business

  if (!business) {
    await supabase.auth.signOut()
    redirect('/login')
  }

  const contextValue: BusinessContextType = {
    businessId: business.id as string,
    businessName: business.name as string,
    businessSlug: business.slug as string,
    logoUrl: (business.logo_url as string | null) ?? null,
    userId,
    userRole: profile.role as 'owner' | 'admin' | 'staff',
    fullName: profile.full_name,
  }

  return (
    <BusinessProvider value={contextValue}>
      <LookupsProvider>
      <NumberScrollFix />
      <AppShell>{children}</AppShell>
      </LookupsProvider>
    </BusinessProvider>
  )
}
