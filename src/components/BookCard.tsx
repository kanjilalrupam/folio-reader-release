import { useState } from 'react'
import {
  CheckCircle2,
  Cloud,
  Download,
  Globe,
  HardDrive,
  Loader2,
  Lock,
  MoreVertical,
  Trash2,
  AlertCircle,
  BookOpen,
} from 'lucide-react'
import { formatBytes } from '../lib/crypto'
import type { BookRecord } from '../types'

interface BookCardProps {
  book: BookRecord
  currentUid: string
  layout: 'grid' | 'list'
  onOpen: (book: BookRecord) => void
  onDownload: (book: BookRecord) => void
  onRemoveCache: (book: BookRecord) => void
  onToggleVisibility: (book: BookRecord) => void
  onDelete: (book: BookRecord) => void
}

function getCoverGradient(seed: string): string {
  const gradients = [
    'from-amber-800 via-amber-700 to-stone-900',
    'from-emerald-900 via-teal-800 to-stone-900',
    'from-slate-800 via-indigo-900 to-zinc-950',
    'from-rose-900 via-stone-800 to-neutral-950',
    'from-stone-700 via-amber-900 to-neutral-950',
  ]
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0
  return gradients[Math.abs(hash) % gradients.length]
}

export function BookCard({
  book,
  currentUid,
  layout,
  onOpen,
  onDownload,
  onRemoveCache,
  onToggleVisibility,
  onDelete,
}: BookCardProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [failedCoverUrl, setFailedCoverUrl] = useState<string | null>(null)
  const showCover = Boolean(book.coverUrl && failedCoverUrl !== book.coverUrl)
  const pct = Math.round(book.progress.fraction * 100)
  const isUploader = book.uploadedBy === currentUid || currentUid === 'local-guest'

  const renderBadge = () => {
    if (book.uploadStatus === 'uploading') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/90 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
          <Loader2 className="h-2.5 w-2.5 animate-spin" />
          Uploading
        </span>
      )
    }
    if (book.uploadStatus === 'failed') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-600/90 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
          <AlertCircle className="h-2.5 w-2.5" />
          Failed
        </span>
      )
    }
    if (book.cachedLocally) {
      return (
        <span
          className="inline-flex items-center gap-1 rounded-full bg-emerald-700/90 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm"
          title="Available offline on this device"
        >
          <CheckCircle2 className="h-2.5 w-2.5" />
          Available offline
        </span>
      )
    }
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full bg-paper-900/80 px-2 py-0.5 text-[10px] font-semibold text-paper-50 backdrop-blur-sm"
        title="Stored in cloud library — tap to download & read"
      >
        <Cloud className="h-2.5 w-2.5" />
        Cloud
      </span>
    )
  }

  const downloadAction = !book.cachedLocally && book.storagePath && (
    <button type="button" className="mt-1 text-left text-xs font-medium text-amber-800 hover:underline"
      onClick={(event) => { event.stopPropagation(); onDownload(book) }}>
      Download to this device
    </button>
  )

  const menu = menuOpen && (
    <>
      <div
        className="fixed inset-0 z-10"
        onClick={(e) => {
          e.stopPropagation()
          setMenuOpen(false)
        }}
      />
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute right-0 top-8 z-20 w-52 rounded-xl border border-paper-200 bg-white p-1.5 shadow-xl"
      >
        <button
          onClick={() => {
            setMenuOpen(false)
            onOpen(book)
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-paper-900 hover:bg-paper-100"
        >
          <BookOpen className="h-3.5 w-3.5" />
          Read Now
        </button>
        {!book.cachedLocally && book.storagePath && (
          <button
            onClick={() => {
              setMenuOpen(false)
              onDownload(book)
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-paper-900 hover:bg-paper-100"
          >
            <Download className="h-3.5 w-3.5" />
            Download to this device
          </button>
        )}
        {book.cachedLocally && book.storagePath && (
          <button
            onClick={() => {
              setMenuOpen(false)
              onRemoveCache(book)
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-paper-800 hover:bg-paper-100"
          >
            <HardDrive className="h-3.5 w-3.5" />
            Remove Local Copy
          </button>
        )}
        {isUploader && (book.storageProvider ?? 'supabase') !== 'gdrive' && (
          <button
            onClick={() => {
              setMenuOpen(false)
              onToggleVisibility(book)
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-paper-800 hover:bg-paper-100"
          >
            {book.visibility === 'shared' ? (
              <>
                <Lock className="h-3.5 w-3.5" />
                Make Private
              </>
            ) : (
              <>
                <Globe className="h-3.5 w-3.5" />
                Share to Catalog
              </>
            )}
          </button>
        )}
        <div className="my-1 border-t border-paper-200" />
        <button
          onClick={() => {
            setMenuOpen(false)
            onDelete(book)
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50"
        >
          <Trash2 className="h-3.5 w-3.5" />
          {isUploader ? 'Delete Book' : 'Remove from My Library'}
        </button>
      </div>
    </>
  )

  if (layout === 'list') {
    return (
      <div
        onClick={() => onOpen(book)}
        className="group flex cursor-pointer items-center gap-4 rounded-2xl border border-paper-200/80 bg-white p-3 transition hover:border-paper-300 hover:shadow-md"
      >
        <div className="h-20 w-14 flex-shrink-0 overflow-hidden rounded-lg bg-paper-200 shadow-sm">
          {showCover ? (
            <img
              src={book.coverUrl!}
              alt={book.title}
              onError={() => setFailedCoverUrl(book.coverUrl ?? null)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div
              className={`flex h-full w-full items-center justify-center bg-gradient-to-br p-1 text-center text-[9px] font-semibold text-white/90 ${getCoverGradient(book.id)}`}
            >
              {book.format.toUpperCase()}
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-paper-900 group-hover:text-amber-800">
                {book.title}
              </h3>
              <p className="truncate text-xs text-paper-700">{book.author}</p>
            </div>
            <div className="flex items-center gap-2">
              {renderBadge()}
              <div className="relative">
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    setMenuOpen((v) => !v)
                  }}
                  className="rounded-lg p-1 text-paper-700 hover:bg-paper-100"
                  aria-label="Book options"
                >
                  <MoreVertical className="h-4 w-4" />
                </button>
                {menu}
              </div>
            </div>
          </div>

          {downloadAction}
          <div className="mt-3 flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper-100">
              <div
                className="h-full rounded-full bg-amber-600 transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="text-[11px] font-medium tabular-nums text-paper-700">{pct}%</span>
            <span className="hidden items-center gap-1 text-[11px] uppercase text-paper-700/70 sm:inline-flex">
              {book.visibility === 'shared' ? (
                <Globe className="h-3 w-3" />
              ) : (
                <Lock className="h-3 w-3" />
              )}
              {book.format} · {formatBytes(book.fileSizeBytes)}
            </span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      onClick={() => onOpen(book)}
      className="group relative flex cursor-pointer flex-col rounded-2xl border border-paper-200/70 bg-white p-2.5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-paper-300 hover:shadow-lg"
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-paper-100">
        {showCover ? (
          <img
            src={book.coverUrl!}
            alt={book.title}
            onError={() => setFailedCoverUrl(book.coverUrl ?? null)}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
            loading="lazy"
          />
        ) : (
          <div
            className={`flex h-full w-full flex-col justify-between bg-gradient-to-br p-4 text-white ${getCoverGradient(book.id)}`}
          >
            <span className="self-start rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider">
              {book.format}
            </span>
            <div>
              <h4 className="line-clamp-3 font-serif text-sm font-semibold leading-snug">
                {book.title}
              </h4>
              <p className="mt-1 line-clamp-1 text-[11px] text-white/75">{book.author}</p>
            </div>
          </div>
        )}

        <div className="absolute left-2 top-2">{renderBadge()}</div>

        <div className="absolute right-1.5 top-1.5">
          <button
            onClick={(e) => {
              e.stopPropagation()
              setMenuOpen((v) => !v)
            }}
            className="rounded-lg bg-black/45 p-1 text-white opacity-90 backdrop-blur-sm transition hover:bg-black/70 sm:opacity-0 sm:group-hover:opacity-100"
            aria-label="Book options"
          >
            <MoreVertical className="h-3.5 w-3.5" />
          </button>
          {menu}
        </div>
      </div>

      <div className="mt-2.5 flex flex-1 flex-col px-0.5">
        <h3 className="line-clamp-2 text-xs font-semibold leading-snug text-paper-900 group-hover:text-amber-800 sm:text-[13px]">
          {book.title}
        </h3>
        <p className="mt-0.5 line-clamp-1 text-[11px] text-paper-700">{book.author}</p>

        {downloadAction}
        <div className="mt-auto pt-2.5">
          <div className="h-1 w-full overflow-hidden rounded-full bg-paper-100">
            <div
              className="h-full rounded-full bg-amber-600 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] text-paper-700/80">
            <span className="font-medium tabular-nums">
              {pct > 0 ? `${pct}% read` : book.status === 'finished' ? 'Finished' : 'New'}
            </span>
            <span className="inline-flex items-center gap-0.5 uppercase">
              {book.storageProvider === 'gdrive' ? (
                <span className="mr-0.5 rounded bg-blue-50 px-1 py-px text-[9px] font-semibold text-blue-700">
                  Drive
                </span>
              ) : book.visibility === 'shared' ? (
                <Globe className="h-2.5 w-2.5" />
              ) : (
                <Lock className="h-2.5 w-2.5" />
              )}
              {book.format}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
