import { CheckCircle2, Loader2, AlertCircle, X, Copy } from 'lucide-react'
import { useAppStore } from '../store/useAppStore'

export function UploadQueue() {
  const tasks = useAppStore((s) => s.uploadTasks)
  const removeTask = useAppStore((s) => s.removeUploadTask)

  if (tasks.length === 0) return null

  return (
    <div className="fixed bottom-4 right-4 z-40 w-[calc(100vw-2rem)] max-w-sm space-y-2">
      {tasks.map((task) => (
        <div
          key={task.id}
          className="rounded-xl border border-paper-200 bg-white p-3 shadow-lg"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              {task.status === 'parsing' || task.status === 'uploading' ? (
                <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin text-amber-600" />
              ) : task.status === 'done' ? (
                <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-emerald-600" />
              ) : task.status === 'duplicate' ? (
                <Copy className="h-4 w-4 flex-shrink-0 text-blue-600" />
              ) : (
                <AlertCircle className="h-4 w-4 flex-shrink-0 text-red-600" />
              )}
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-paper-900">{task.fileName}</p>
                <p className="text-[11px] text-paper-700">
                  {task.status === 'parsing'
                    ? 'Extracting cover & metadata…'
                    : task.status === 'uploading'
                      ? `Uploading to cloud… ${task.progress}%`
                      : task.status === 'done'
                        ? 'Ready on all your devices'
                        : task.status === 'duplicate'
                          ? 'Already in your library'
                          : task.error || 'Upload failed'}
                </p>
              </div>
            </div>
            {(task.status === 'done' || task.status === 'error' || task.status === 'duplicate') && (
              <button
                onClick={() => removeTask(task.id)}
                className="rounded p-0.5 text-paper-700 hover:bg-paper-100"
                aria-label="Dismiss upload item"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {(task.status === 'parsing' || task.status === 'uploading') && (
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-paper-100">
              <div
                className="h-full rounded-full bg-amber-600 transition-all duration-200"
                style={{ width: `${task.status === 'parsing' ? 15 : Math.max(8, task.progress)}%` }}
              />
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
