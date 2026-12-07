const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
const TOKEN_KEY = 'brg_session_token'

export function getStoredToken(): string | null {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) window.sessionStorage.setItem(TOKEN_KEY, token)
    else window.sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    // Ignore storage restriction; HttpOnly cookie remains primary.
  }
}

export function resolveApiUrl(pathname: string): string {
  if (pathname.startsWith('http://') || pathname.startsWith('https://')) return pathname
  return `${API_BASE}${pathname}`
}

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export async function apiRequest<T>(
  pathname: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getStoredToken()
  const headers: Record<string, string> = {
    ...(options.body && !(options.body instanceof FormData)
      ? { 'Content-Type': 'application/json' }
      : {}),
    ...(options.headers as Record<string, string> | undefined),
  }
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`
  }

  const res = await fetch(resolveApiUrl(pathname), {
    ...options,
    credentials: 'include',
    headers,
  })

  const text = await res.text()
  let payload: any = null
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    payload = text
  }

  if (!res.ok) {
    const message = payload?.error || payload?.message || `Request failed (${res.status})`
    throw new ApiError(message, res.status)
  }

  return payload as T
}

export async function downloadAuthorizedFile(pathname: string, fallbackFilename: string): Promise<void> {
  const token = getStoredToken()
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(resolveApiUrl(pathname), {
    credentials: 'include',
    headers,
  })
  if (!res.ok) {
    let msg = `Download failed (${res.status})`
    try {
      const data = await res.json()
      if (data?.error) msg = data.error
    } catch {
      // ignore non-JSON error
    }
    throw new ApiError(msg, res.status)
  }
  const blob = await res.blob()
  const disposition = res.headers.get('content-disposition') || ''
  const match = /filename="?([^";]+)"?/i.exec(disposition)
  const filename = match?.[1] || fallbackFilename
  const objectUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(objectUrl)
}

export interface StoredBusinessDocument {
  id: string
  business_id: string
  uploaded_by: string
  document_type: string
  file_name: string
  mime_type: string
  file_size: number
  storage_path: string
  review_status: 'pending' | 'approved' | 'rejected'
  review_notes?: string
  created_at: string
}

export interface StoredBusinessMedia {
  kind: 'logo' | 'cover'
  url: string
  file_name: string
  mime_type: string
  file_size: number
  committed: boolean
}

function uploadBinaryWithProgress<T>(params: {
  pathname: string
  file: File
  headers?: Record<string, string>
  onProgress: (percent: number) => void
  signal?: AbortSignal
  extractResult: (payload: any) => T | null
  errorContext: string
}): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', resolveApiUrl(params.pathname), true)
    xhr.withCredentials = true

    const token = getStoredToken()
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    }
    xhr.setRequestHeader('Content-Type', params.file.type || 'application/octet-stream')
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(params.file.name))
    if (params.headers) {
      for (const [k, v] of Object.entries(params.headers)) {
        xhr.setRequestHeader(k, v)
      }
    }

    const onAbort = () => {
      xhr.abort()
    }
    if (params.signal) {
      if (params.signal.aborted) {
        reject(new ApiError('Upload cancelled.', 499))
        return
      }
      params.signal.addEventListener('abort', onAbort, { once: true })
    }

    const cleanup = () => {
      params.signal?.removeEventListener('abort', onAbort)
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(99, Math.max(1, Math.round((event.loaded / event.total) * 100)))
        params.onProgress(pct)
      }
    }

    xhr.onload = () => {
      cleanup()
      let payload: any = null
      try {
        payload = xhr.responseText ? JSON.parse(xhr.responseText) : null
      } catch {
        payload = null
      }
      const extracted = xhr.status >= 200 && xhr.status < 300 ? params.extractResult(payload) : null
      if (extracted) {
        params.onProgress(100)
        resolve(extracted)
      } else {
        const message = payload?.error || payload?.message || `Upload failed (${xhr.status})`
        reject(new ApiError(message, xhr.status))
      }
    }

    xhr.onerror = () => {
      cleanup()
      reject(new ApiError(`Network error while uploading ${params.errorContext}.`, 0))
    }

    xhr.onabort = () => {
      cleanup()
      reject(new ApiError('Upload cancelled.', 499))
    }

    xhr.send(params.file)
  })
}

export function uploadBusinessDocumentWithProgress(params: {
  businessId: string
  file: File
  documentType: string
  onProgress: (percent: number) => void
  signal?: AbortSignal
}): Promise<StoredBusinessDocument> {
  return uploadBinaryWithProgress<StoredBusinessDocument>({
    pathname: `/api/dashboard/businesses/${encodeURIComponent(params.businessId)}/documents/upload`,
    file: params.file,
    headers: { 'X-Document-Type': encodeURIComponent(params.documentType) },
    onProgress: params.onProgress,
    signal: params.signal,
    extractResult: (payload) => payload?.document || null,
    errorContext: 'verification document',
  })
}

export function uploadBusinessMediaWithProgress(params: {
  businessId: string
  kind: 'logo' | 'cover'
  file: File
  apply?: boolean
  onProgress: (percent: number) => void
  signal?: AbortSignal
}): Promise<StoredBusinessMedia> {
  const applyParam = params.apply ? 'true' : 'false'
  return uploadBinaryWithProgress<StoredBusinessMedia>({
    pathname: `/api/dashboard/businesses/${encodeURIComponent(params.businessId)}/media/${params.kind}/upload?apply=${applyParam}`,
    file: params.file,
    onProgress: params.onProgress,
    signal: params.signal,
    extractResult: (payload) => payload?.media || null,
    errorContext: params.kind === 'logo' ? 'company logo' : 'company banner',
  })
}

export function commitBusinessMedia(businessId: string, kind: 'logo' | 'cover', fileUrl: string) {
  return apiRequest<{ business: any; committedUrl: string }>(
    `/api/dashboard/businesses/${encodeURIComponent(businessId)}/media/${kind}/commit`,
    {
      method: 'POST',
      body: JSON.stringify({ fileUrl }),
    },
  )
}

export function removeBusinessMedia(
  businessId: string,
  kind: 'logo' | 'cover',
  stagedUrl?: string,
  permanent = false,
) {
  const params = new URLSearchParams()
  if (stagedUrl) params.set('stagedUrl', stagedUrl)
  if (permanent) params.set('permanent', 'true')
  const qs = params.toString() ? `?${params.toString()}` : ''
  return apiRequest<{ ok: boolean; softDeleted?: boolean; permanent?: boolean; deletedAt?: string; expiresAt?: string }>(
    `/api/dashboard/businesses/${encodeURIComponent(businessId)}/media/${kind}${qs}`,
    { method: 'DELETE' },
  )
}

export function restoreBusinessMedia(businessId: string, kind: 'logo' | 'cover') {
  return apiRequest<{ ok: boolean; committedUrl: string; business: any }>(
    `/api/dashboard/businesses/${encodeURIComponent(businessId)}/media/${kind}/restore`,
    { method: 'POST', body: JSON.stringify({}) },
  )
}

export function softRemoveBusinessDocument(businessId: string, docId: string) {
  return apiRequest<{
    ok: boolean
    softDeleted?: boolean
    deletedId: string
    deletedAt?: string
    expiresAt?: string
  }>(
    `/api/dashboard/businesses/${encodeURIComponent(businessId)}/documents/${encodeURIComponent(docId)}`,
    { method: 'DELETE' },
  )
}

export function permanentlyDeleteBusinessDocument(businessId: string, docId: string) {
  return apiRequest<{ ok: boolean; permanent: boolean; deletedId: string }>(
    `/api/dashboard/businesses/${encodeURIComponent(businessId)}/documents/${encodeURIComponent(docId)}?permanent=true`,
    { method: 'DELETE' },
  )
}

export function restoreBusinessDocument(businessId: string, docId: string) {
  return apiRequest<{ ok: boolean; document: StoredBusinessDocument }>(
    `/api/dashboard/businesses/${encodeURIComponent(businessId)}/documents/${encodeURIComponent(docId)}/restore`,
    { method: 'POST', body: JSON.stringify({}) },
  )
}
