import { supabase, SUPABASE_BUCKET, getSupabaseKey, getSupabaseUrl, isSupabaseConfigured } from './supabase'

export { SUPABASE_BUCKET, isSupabaseConfigured }

// Keep the original path for the first part and all existing single-object books.
const PART_BYTES = 50 * 1024 * 1024
function objectPaths(path: string, size: number): string[] {
  return size > PART_BYTES ? [path, `${path}.part2`] : [path]
}

/**
 * Uploads a file to Supabase Storage with live progress reporting (0–100%).
 * Authenticates every upload with the signed-in Supabase user's JWT so strict
 * Postgres `auth.uid()` RLS policies on `storage.objects` are enforced.
 */
export async function uploadFileToStorage(
  path: string,
  file: Blob,
  contentType: string,
  onProgress?: (pct: number) => void
): Promise<void> {
  const paths = objectPaths(path, file.size)
  if (paths.length === 1) return uploadObject(path, file, contentType, onProgress)

  try {
    for (const [index, objectPath] of paths.entries()) {
      const start = index * PART_BYTES
      const part = file.slice(start, start + PART_BYTES, contentType)
      await uploadObject(objectPath, part, contentType, (pct) => {
        onProgress?.(Math.min(99, Math.floor((start * 100 + part.size * pct) / file.size)))
      })
    }
  } catch (error) {
    await deleteFileFromStorage(path, file.size)
    throw error
  }
  onProgress?.(100)
}

async function uploadObject(
  path: string,
  file: Blob,
  contentType: string,
  onProgress?: (pct: number) => void
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Cloud file storage is not configured.')
  }

  const { data: sessionData } = await supabase.auth.getSession()
  const accessToken = sessionData.session?.access_token
  if (!accessToken) {
    throw new Error('Please sign in to upload files.')
  }

  const baseUrl = getSupabaseUrl().replace(/\/$/, '')
  const apiKey = getSupabaseKey()
  const cleanPath = path.split('/').map(encodeURIComponent).join('/')
  const endpoint = `${baseUrl}/storage/v1/object/${encodeURIComponent(SUPABASE_BUCKET)}/${cleanPath}`

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', endpoint, true)
    xhr.setRequestHeader('apikey', apiKey)
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`)
    xhr.setRequestHeader('Content-Type', contentType)
    xhr.setRequestHeader('x-upsert', 'true')
    xhr.setRequestHeader('cache-control', '31536000')

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress?.(Math.round((ev.loaded / ev.total) * 100))
      }
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100)
        resolve()
      } else {
        let detail = `Upload failed (HTTP ${xhr.status})`
        try {
          const parsed = JSON.parse(xhr.responseText) as { message?: string; error?: string }
          if (parsed.message || parsed.error) detail = parsed.message || parsed.error || detail
        } catch {
          // keep default
        }
        reject(new Error(detail))
      }
    }

    xhr.onerror = () => reject(new Error('Network error while uploading file to cloud storage.'))
    xhr.send(file)
  })
}

/**
 * Downloads a file blob from Supabase Storage using the signed-in user's JWT.
 */
export async function downloadBlobFromStorage(path: string, size?: number): Promise<Blob> {
  const first = await downloadObject(path)
  if (size === undefined || first.size === size) return first
  const [, secondPath] = objectPaths(path, size)
  if (!secondPath || first.size !== PART_BYTES) throw new Error('Incomplete cloud file.')
  const second = await downloadObject(secondPath)
  if (first.size + second.size !== size) throw new Error('Incomplete cloud file.')
  return new Blob([first, second], { type: first.type })
}

async function downloadObject(path: string): Promise<Blob> {
  if (!supabase) {
    throw new Error('Cloud file storage is not configured.')
  }

  const { data, error } = await supabase.storage.from(SUPABASE_BUCKET).download(path)
  if (error || !data) {
    throw new Error(error?.message || 'Failed to download file from cloud storage.')
  }
  return data
}

/**
 * Deletes a file from Supabase Storage (enforced by uploader-only RLS).
 */
export async function deleteFileFromStorage(path: string, size = 0): Promise<void> {
  if (!supabase) return
  await supabase.storage.from(SUPABASE_BUCKET).remove(objectPaths(path, size)).catch(() => undefined)
}
