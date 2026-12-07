import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export interface PdfFirstPagePreview {
  dataUrl: string
  pageCount: number
}

export async function renderPdfFirstPagePreview(file: File): Promise<PdfFirstPagePreview | null> {
  try {
    const pdfjs = await import('pdfjs-dist')
    if (pdfjs.GlobalWorkerOptions.workerSrc !== pdfWorkerUrl) {
      pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl
    }

    const buffer = await file.arrayBuffer()
    const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) })
    const pdf = await loadingTask.promise
    const page = await pdf.getPage(1)

    const initialViewport = page.getViewport({ scale: 1 })
    const targetWidth = 520
    const scale = Math.min(2.2, Math.max(0.8, targetWidth / Math.max(1, initialViewport.width)))
    const viewport = page.getViewport({ scale })

    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    const context = canvas.getContext('2d')
    if (!context) {
      await pdf.cleanup()
      await loadingTask.destroy()
      return null
    }

    context.fillStyle = '#FFFFFF'
    context.fillRect(0, 0, canvas.width, canvas.height)

    await page.render({ canvas, canvasContext: context, viewport }).promise
    const dataUrl = canvas.toDataURL('image/png', 0.92)
    const pageCount = pdf.numPages
    page.cleanup()
    await pdf.cleanup()
    await loadingTask.destroy()

    return { dataUrl, pageCount }
  } catch {
    return null
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`
  return `${(kb / 1024).toFixed(2)} MB`
}
