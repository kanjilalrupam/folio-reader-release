import { X } from 'lucide-react'
import { useAppStore } from '../store/useAppStore'

export function ToastHost() {
  const toasts = useAppStore((s) => s.toasts)
  const dismiss = useAppStore((s) => s.dismissToast)

  if (toasts.length === 0) return null

  const colorMap = {
    info: 'bg-paper-900 text-paper-50 border-paper-800',
    success: 'bg-emerald-900 text-emerald-50 border-emerald-800',
    warning: 'bg-amber-900 text-amber-50 border-amber-800',
    error: 'bg-red-900 text-red-50 border-red-800',
  }

  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs shadow-xl ${
            colorMap[t.type ?? 'info']
          }`}
        >
          <span className="leading-snug">{t.text}</span>
          <div className="flex flex-shrink-0 items-center gap-2">
            {t.action && (
              <button
                onClick={() => {
                  t.action?.onClick()
                  dismiss(t.id)
                }}
                className="rounded-lg bg-amber-500 px-2.5 py-1 font-semibold text-paper-950 hover:bg-amber-400"
              >
                {t.action.label}
              </button>
            )}
            <button
              onClick={() => dismiss(t.id)}
              className="opacity-70 hover:opacity-100"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}
