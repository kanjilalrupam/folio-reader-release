/**
 * Compresses an image blob into a lightweight WebP thumbnail (max 420px wide)
 * so covers upload fast and stay well under Cloud Storage limits.
 */
export async function compressCoverToWebp(blob: Blob, maxWidth = 420): Promise<Blob | null> {
  try {
    const imgUrl = URL.createObjectURL(blob)
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image()
        el.onload = () => resolve(el)
        el.onerror = () => reject(new Error('Cover image failed to decode'))
        el.src = imgUrl
      })

      const scale = img.width > maxWidth ? maxWidth / img.width : 1
      const width = Math.max(1, Math.round(img.width * scale))
      const height = Math.max(1, Math.round(img.height * scale))

      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) return null
      ctx.drawImage(img, 0, 0, width, height)

      return await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((out) => resolve(out), 'image/webp', 0.82)
      })
    } finally {
      URL.revokeObjectURL(imgUrl)
    }
  } catch {
    return null
  }
}
