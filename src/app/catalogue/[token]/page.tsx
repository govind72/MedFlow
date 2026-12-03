import { cache } from 'react'
import type { Metadata } from 'next'
import { createClient } from '@supabase/supabase-js'
import { PackageX } from 'lucide-react'
import type { PublicCatalogue } from '@/lib/catalogue'
import { CatalogueView } from '@/components/catalogue/CatalogueView'

export const dynamic = 'force-dynamic'

/** The live list behind a share link, with short-lived photo links. Null when the link is wrong or the list is off. */
const getList = cache(async (token: string): Promise<PublicCatalogue | null> => {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await sb.rpc('public_catalogue', { p_token: token })
  if (error || !data) return null
  const list = data as PublicCatalogue
  const paths = [...new Set(list.items.flatMap(i => {
    const img = i.images?.[0]
    return img ? [img.path, img.thumb].filter((p): p is string => !!p) : []
  }))]
  if (paths.length) {
    const { data: signed } = await sb.storage.from('product-images').createSignedUrls(paths, 60 * 60 * 6)
    const url = new Map((signed ?? []).filter(s => s.signedUrl && s.path).map(s => [s.path as string, s.signedUrl]))
    for (const i of list.items) {
      const img = i.images?.[0]
      i.image_url = img ? url.get(img.path) ?? null : null
      i.thumb_url = img ? url.get(img.thumb ?? img.path) ?? i.image_url : null
    }
  }
  return list
})

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params
  const list = await getList(token)
  return {
    title: list ? `${list.title} | ${list.business.name}` : 'Product list',
    description: list ? `${list.items.length} products from ${list.business.name}` : undefined,
    robots: { index: false, follow: false },
  }
}

export default async function PublicProductListPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const list = await getList(token)
  if (!list) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-6" style={{ background: 'var(--bg-subtle)' }}>
        <div className="max-w-sm text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl" style={{ background: 'var(--teal-50)', color: 'var(--teal-500)' }}>
            <PackageX size={26} aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-xl font-bold" style={{ color: 'var(--text-primary)' }}>This product list isn’t available</h1>
          <p className="mt-2 text-[14px]" style={{ color: 'var(--text-secondary)' }}>The link may be old, or the list is switched off for now. Ask the person who sent it for a new link.</p>
        </div>
      </main>
    )
  }
  return <CatalogueView list={list} />
}
