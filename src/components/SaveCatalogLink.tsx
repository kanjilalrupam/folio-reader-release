import { useState } from 'react'
import type { CatalogLink } from '../lib/storeEditions'

export function SaveCatalogLink({ onSave }: { onSave: (link: CatalogLink) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  if (!open) return <button className="my-2 text-sm font-medium text-amber-800 hover:underline"
    onClick={() => setOpen(true)}>Add a book link</button>

  return <form className="mb-4 grid max-w-lg gap-2 rounded-xl border border-paper-200 bg-white p-3 text-sm"
    onSubmit={async event => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      const title = String(data.get('title')).trim()
      try {
        const url = new URL(String(data.get('url')).trim())
        if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Use an HTTPS book link without sign-in details.')
        if (!title) throw new Error('Enter the book title.')
        await onSave({
          key: url.href, title, author: String(data.get('author')).trim() || 'Unknown author',
          url: url.href, site: url.hostname, access: 'catalog',
        })
        setError('')
        setOpen(false)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not save this book link.')
      }
    }}>
    <label>Book title<input required name="title" className="mt-1 block w-full rounded border p-2" /></label>
    <label>Author (optional)<input name="author" className="mt-1 block w-full rounded border p-2" /></label>
    <label>Book link<input required type="url" name="url" placeholder="https://" className="mt-1 block w-full rounded border p-2" /></label>
    {error && <p role="alert">{error}</p>}
    <div className="flex gap-4"><button className="font-semibold">Save link</button>
      <button type="button" onClick={() => { setError(''); setOpen(false) }}>Cancel</button></div>
  </form>
}
