/**
 * Optional Google Drive Storage adapter (uses `drive.file` non-sensitive OAuth scope).
 * Files are uploaded into a dedicated `Folio Reader` folder in the signed-in user's
 * own Google Drive — completely exempt from the 10 MB Supabase Storage quota!
 */

const TOKEN_STORAGE_KEY = 'folio-gdrive-token'
const FOLDER_ID_KEY = 'folio-gdrive-folder-id'
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3'
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3'

export const GDRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'

export function saveGoogleProviderToken(token: string | null | undefined): void {
  if (!token) return
  try {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token)
  } catch {
    // ignore
  }
}

export function getGoogleProviderToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export function clearGoogleProviderToken(): void {
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY)
    sessionStorage.removeItem(FOLDER_ID_KEY)
  } catch {
    // ignore
  }
}

export function hasGoogleDriveToken(): boolean {
  return Boolean(getGoogleProviderToken())
}

async function readDriveError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: { message?: string; status?: string } }
    const msg = data.error?.message
    if (msg) {
      if (msg.toLowerCase().includes('has not been used') || msg.toLowerCase().includes('disabled')) {
        return 'Google Drive API is not enabled yet in Google Cloud Console (enable drive.googleapis.com on project folio-reader-rk26).'
      }
      if (msg.toLowerCase().includes('insufficient')) {
        return 'Missing Google Drive permission. Click "Reconnect Google Drive" in Account & Storage to allow access.'
      }
      return `${fallback} ${msg}`
    }
  } catch {
    // ignore json parse failure
  }
  return `${fallback} (HTTP ${res.status}).`
}

async function getOrCreateFolioFolder(token: string): Promise<string> {
  try {
    const cached = sessionStorage.getItem(FOLDER_ID_KEY)
    if (cached) return cached
  } catch {
    // ignore
  }

  const q = encodeURIComponent(
    "name = 'Folio Reader' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
  )
  const listRes = await fetch(`${DRIVE_API_BASE}/files?q=${q}&fields=files(id,name)&pageSize=1`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (listRes.status === 401) {
    clearGoogleProviderToken()
    throw new Error('Google Drive session expired. Click "Reconnect Google Drive" in Account & Storage.')
  }
  if (!listRes.ok) {
    throw new Error(await readDriveError(listRes, 'Google Drive folder lookup failed:'))
  }
  const listData = (await listRes.json()) as { files?: Array<{ id: string }> }
  if (listData.files?.[0]?.id) {
    const id = listData.files[0].id
    try {
      sessionStorage.setItem(FOLDER_ID_KEY, id)
    } catch {
      // ignore
    }
    return id
  }

  const createRes = await fetch(`${DRIVE_API_BASE}/files?fields=id`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: 'Folio Reader',
      mimeType: 'application/vnd.google-apps.folder',
    }),
  })
  if (!createRes.ok) {
    throw new Error(
      await readDriveError(createRes, 'Unable to create "Folio Reader" folder in Google Drive:')
    )
  }
  const created = (await createRes.json()) as { id: string }
  try {
    sessionStorage.setItem(FOLDER_ID_KEY, created.id)
  } catch {
    // ignore
  }
  return created.id
}

/**
 * Uploads a book file into the user's `Folio Reader` Google Drive folder with progress reporting.
 * Returns the Google Drive file URI (`gdrive://<fileId>`).
 */
export async function uploadFileToGoogleDrive(
  fileName: string,
  file: Blob,
  mimeType: string,
  onProgress?: (pct: number) => void
): Promise<string> {
  const token = getGoogleProviderToken()
  if (!token) {
    throw new Error('Google Drive is not connected. Reconnect Google Drive in Account & Storage.')
  }

  const folderId = await getOrCreateFolioFolder(token)
  const boundary = `-------folio-${Date.now()}`
  const metadata = JSON.stringify({
    name: fileName,
    parents: [folderId],
    mimeType,
  })

  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`,
    `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    file,
    `\r\n--${boundary}--`,
  ])

  const fileId = await new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id`, true)
    xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.setRequestHeader('Content-Type', `multipart/related; boundary=${boundary}`)

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress?.(Math.round((ev.loaded / ev.total) * 100))
      }
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as { id?: string }
          if (!parsed.id) throw new Error('Missing file ID from Google Drive.')
          onProgress?.(100)
          resolve(parsed.id)
        } catch {
          reject(new Error('Invalid response from Google Drive upload.'))
        }
      } else if (xhr.status === 401) {
        clearGoogleProviderToken()
        reject(new Error('Google Drive session expired. Reconnect Google Drive in Account & Storage.'))
      } else {
        reject(new Error(`Google Drive upload failed (HTTP ${xhr.status}).`))
      }
    }

    xhr.onerror = () => reject(new Error('Network error while uploading to Google Drive.'))
    xhr.send(body)
  })

  return `gdrive://${fileId}`
}

export async function downloadBlobFromGoogleDrive(storagePath: string): Promise<Blob> {
  const token = getGoogleProviderToken()
  if (!token) {
    throw new Error(
      'This book is stored in your Google Drive. Click "Reconnect Google Drive" in Account & Storage to download it on this device.'
    )
  }

  const fileId = storagePath.replace(/^gdrive:\/\//, '')
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 401) {
    clearGoogleProviderToken()
    throw new Error('Google Drive session expired. Reconnect Google Drive in Account & Storage.')
  }
  if (!res.ok) {
    throw new Error(`Google Drive download failed (HTTP ${res.status}).`)
  }
  return await res.blob()
}

export async function deleteFileFromGoogleDrive(storagePath: string): Promise<void> {
  const token = getGoogleProviderToken()
  if (!token) return
  const fileId = storagePath.replace(/^gdrive:\/\//, '')
  await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => undefined)
}
