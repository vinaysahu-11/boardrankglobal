import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import {
  commitBusinessMedia,
  permanentlyDeleteBusinessDocument,
  removeBusinessMedia,
  resolveApiUrl,
  restoreBusinessDocument,
  restoreBusinessMedia,
  softRemoveBusinessDocument,
  uploadBusinessDocumentWithProgress,
  uploadBusinessMediaWithProgress,
  type StoredBusinessDocument,
  type StoredBusinessMedia,
} from '../../lib/api'
import {
  BRGCertificateShredderTheater,
  type ShredderDocumentSnapshot,
  type ShredderPhase,
} from './BRGCertificateShredderTheater'
import './BRGCertificateUpload.css'
import { formatBytes, renderPdfFirstPagePreview } from './pdfPreview'

export type UploadMode = 'certificate' | 'logo' | 'banner'

export type UploadStage =
  | 'idle'
  | 'dragover'
  | 'uploading'
  | 'completing_pill'
  | 'stage_brand_preview'
  | 'stage2_certificate'
  | 'stage2_folder_open'
  | 'stage2_inserting'
  | 'stage2_stored'
  | 'stage2_shredding'
  | 'stage2_removed'
  | 'stage2_restoring'
  | 'error'

const DEFAULT_DOCUMENT_TYPES = [
  'Company Registration Certificate',
  'Business License',
  'GST Certificate',
  'Tax Registration / EIN',
  'Executive Authorization Letter',
  'Other Supporting Document',
] as const

const MAX_CERT_BYTES = 10 * 1024 * 1024
const MAX_MEDIA_BYTES = 8 * 1024 * 1024

interface PreviewAsset {
  kind: 'pdf' | 'image'
  badge: 'PDF' | 'JPG' | 'JPEG' | 'PNG' | 'WEBP'
  previewUrl: string | null
  pageCount: number | null
  dimensions?: string | null
}

interface RecoverableDocumentState {
  selectedFile: File | null
  previewAsset: PreviewAsset | null
  storedDoc: StoredBusinessDocument | null
  stagedMedia: StoredBusinessMedia | null
  committedMediaUrl: string | null
  categoryLabel: string
  objectUrl: string | null
  shredderSnapshot: ShredderDocumentSnapshot
  expiresAt: string | null
}

type ValidationResult =
  | { ok: true; kind: 'pdf' | 'image'; badge: PreviewAsset['badge'] }
  | { ok: false; error: string }

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.')
  return idx >= 0 ? name.slice(idx).toLowerCase() : ''
}

function validateFileForMode(file: File, mode: UploadMode): ValidationResult {
  const ext = getFileExtension(file.name)
  const mime = (file.type || '').toLowerCase()

  const isBrandImageMode = mode === 'logo' || mode === 'banner'
  const allowedExts = isBrandImageMode
    ? new Set(['.png', '.jpg', '.jpeg', '.webp'])
    : new Set(['.pdf', '.jpg', '.jpeg', '.png'])
  const allowedMimes = isBrandImageMode
    ? new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp'])
    : new Set(['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'])
  const maxBytes = isBrandImageMode ? MAX_MEDIA_BYTES : MAX_CERT_BYTES

  const extAllowed = allowedExts.has(ext)
  const mimeAllowed = mime === '' || allowedMimes.has(mime)

  if (!extAllowed || !mimeAllowed) {
    return {
      ok: false,
      error: isBrandImageMode
        ? `Unsupported image "${file.name}". Please upload a PNG, JPG, JPEG, or WEBP file.`
        : `Unsupported file "${file.name}". Please upload a PDF, JPG, JPEG, or PNG certificate.`,
    }
  }
  if (file.size <= 0) {
    return { ok: false, error: 'Selected file appears empty (0 bytes).' }
  }
  if (file.size > maxBytes) {
    return {
      ok: false,
      error: `File size (${formatBytes(file.size)}) exceeds the ${Math.floor(maxBytes / (1024 * 1024))} MB upload limit.`,
    }
  }

  const isPdf = !isBrandImageMode && (mime === 'application/pdf' || ext === '.pdf')
  let badge: PreviewAsset['badge'] = 'PDF'
  if (!isPdf) {
    if (ext === '.png' || mime === 'image/png') badge = 'PNG'
    else if (ext === '.webp' || mime === 'image/webp') badge = 'WEBP'
    else if (ext === '.jpeg') badge = 'JPEG'
    else badge = 'JPG'
  }
  return { ok: true, kind: isPdf ? 'pdf' : 'image', badge }
}

/**
 * Generates a continuous C1-smooth closed stadium hull path with an optional
 * traveling Gaussian bulge and left-shoulder drag pocket pull.
 */
function buildMorphingHullPath(params: {
  leftX: number
  rightX: number
  centerY: number
  baseRadius: number
  bulgeCenterX: number
  bulgeAmp: number
  dragCollarAmp: number
}): string {
  const { leftX, rightX, centerY, baseRadius, bulgeCenterX, bulgeAmp, dragCollarAmp } = params
  const points: Array<[number, number]> = []

  const bulgeAt = (x: number) =>
    bulgeAmp > 0.05 ? bulgeAmp * Math.exp(-Math.pow(x - bulgeCenterX, 2) / (2 * 32 * 32)) : 0

  const collarAt = (x: number) =>
    dragCollarAmp > 0.05 ? dragCollarAmp * Math.exp(-Math.pow(x - (leftX + 4), 2) / (2 * 22 * 22)) : 0

  const flatSteps = 18
  for (let i = 0; i <= flatSteps; i++) {
    const t = i / flatSteps
    const x = leftX + (rightX - leftX) * t
    const r = baseRadius + bulgeAt(x) + collarAt(x)
    points.push([x, centerY - r])
  }

  const capSteps = 12
  for (let i = 1; i < capSteps; i++) {
    const angle = -Math.PI / 2 + (Math.PI * i) / capSteps
    const roughX = rightX + baseRadius * Math.cos(angle)
    const r = baseRadius + bulgeAt(roughX) * 0.72
    points.push([rightX + r * Math.cos(angle), centerY + r * Math.sin(angle)])
  }

  for (let i = 0; i <= flatSteps; i++) {
    const t = i / flatSteps
    const x = rightX - (rightX - leftX) * t
    const r = baseRadius + bulgeAt(x)
    points.push([x, centerY + r])
  }

  for (let i = 1; i < capSteps; i++) {
    const angle = Math.PI / 2 + (Math.PI * i) / capSteps
    const roughX = leftX + baseRadius * Math.cos(angle)
    const topBias = Math.sin(angle) < 0 ? collarAt(roughX) * 0.45 : 0
    const r = baseRadius + bulgeAt(roughX) * 0.72 + topBias
    points.push([leftX + r * Math.cos(angle), centerY + r * Math.sin(angle)])
  }

  if (points.length < 3) return ''
  const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const start = mid(points[points.length - 1], points[0])
  let d = `M ${start[0].toFixed(2)} ${start[1].toFixed(2)}`
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    const next = points[(i + 1) % points.length]
    const m = mid(p, next)
    d += ` Q ${p[0].toFixed(2)} ${p[1].toFixed(2)} ${m[0].toFixed(2)} ${m[1].toFixed(2)}`
  }
  return `${d} Z`
}

export interface BRGCertificateUploadProps {
  businessId: string
  mode?: UploadMode
  disabled?: boolean
  defaultDocumentType?: string
  existingAssetUrl?: string | null
  businessName?: string
  onDocumentStored?: (doc: StoredBusinessDocument) => void
  onDocumentRemoved?: (docId: string) => void
  onMediaCommitted?: (committedUrl: string) => void
  onMediaRemoved?: () => void
}

export function BRGCertificateUpload({
  businessId,
  mode = 'certificate',
  disabled = false,
  defaultDocumentType = 'Company Registration Certificate',
  existingAssetUrl = null,
  businessName = '',
  onDocumentStored,
  onDocumentRemoved,
  onMediaCommitted,
  onMediaRemoved,
}: BRGCertificateUploadProps) {
  const clipId = useId().replace(/:/g, '')
  const inputRef = useRef<HTMLInputElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const rafRef = useRef<number | null>(null)
  const timersRef = useRef<number[]>([])
  const dragDepthRef = useRef(0)

  const networkProgressRef = useRef(0)
  const serverDoneRef = useRef(false)
  const serverFailedRef = useRef(false)
  const storedDocRef = useRef<StoredBusinessDocument | null>(null)
  const stagedMediaRef = useRef<StoredBusinessMedia | null>(null)
  const objectUrlRef = useRef<string | null>(null)

  const isBrandMode = mode === 'logo' || mode === 'banner'
  const mediaKind: 'logo' | 'cover' = mode === 'logo' ? 'logo' : 'cover'

  const [selectedDocType, setSelectedDocType] = useState<string>(defaultDocumentType)
  const [customDocLabel, setCustomDocLabel] = useState('')
  const [stage, setStage] = useState<UploadStage>('idle')
  const [isHovering, setIsHovering] = useState(false)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewAsset, setPreviewAsset] = useState<PreviewAsset | null>(null)
  const [visualProgress, setVisualProgress] = useState(0)
  const [pillSubStep, setPillSubStep] = useState<'sweep' | 'spin' | 'checked'>('sweep')
  const [storedDoc, setStoredDoc] = useState<StoredBusinessDocument | null>(null)
  const [stagedMedia, setStagedMedia] = useState<StoredBusinessMedia | null>(null)
  const [committedMediaUrl, setCommittedMediaUrl] = useState<string | null>(null)
  const [committing, setCommitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [shredderPhase, setShredderPhase] = useState<ShredderPhase>('entering')
  const [recoverableDoc, setRecoverableDoc] = useState<RecoverableDocumentState | null>(null)
  const [restoredNotice, setRestoredNotice] = useState(false)
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState(false)
  const [permanentDeleting, setPermanentDeleting] = useState(false)
  const [recoveryExpired, setRecoveryExpired] = useState(false)
  const [showInspectModal, setShowInspectModal] = useState(false)

  const categoryLabel =
    mode === 'logo'
      ? 'Company Logo'
      : mode === 'banner'
        ? 'Company Cover Banner'
        : selectedDocType === 'Other Supporting Document' && customDocLabel.trim()
          ? customDocLabel.trim()
          : selectedDocType

  const clearScheduledTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id)
    }
    timersRef.current = []
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }, [])

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms)
    timersRef.current.push(id)
    return id
  }, [])

  const revokePreviewUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current)
      objectUrlRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => {
      clearScheduledTimers()
      abortRef.current?.abort()
      revokePreviewUrl()
    }
  }, [clearScheduledTimers, revokePreviewUrl])

  const beginStageTwoSequence = useCallback(() => {
    setStage('stage2_certificate')
    scheduleTimeout(() => {
      setStage('stage2_folder_open')
      scheduleTimeout(() => {
        setStage('stage2_inserting')
        scheduleTimeout(() => {
          setStage('stage2_stored')
        }, 1050)
      }, 650)
    }, 820)
  }, [scheduleTimeout])

  const beginStageOneCompletionMorph = useCallback(() => {
    setStage('completing_pill')
    setPillSubStep('sweep')
    scheduleTimeout(() => setPillSubStep('spin'), 280)
    scheduleTimeout(() => setPillSubStep('checked'), 640)
    scheduleTimeout(() => {
      if (isBrandMode) {
        setStage('stage_brand_preview')
      } else {
        beginStageTwoSequence()
      }
    }, 1520)
  }, [beginStageTwoSequence, isBrandMode, scheduleTimeout])

  const startRealUpload = useCallback(
    (file: File, validation: { kind: 'pdf' | 'image'; badge: PreviewAsset['badge'] }) => {
      clearScheduledTimers()
      abortRef.current?.abort()
      revokePreviewUrl()

      setErrorMessage(null)
      setRecoverableDoc(null)
      setRestoredNotice(false)
      setConfirmPermanentDelete(false)
      setRecoveryExpired(false)
      setSelectedFile(file)
      setStoredDoc(null)
      setStagedMedia(null)
      setCommittedMediaUrl(null)
      storedDocRef.current = null
      stagedMediaRef.current = null
      networkProgressRef.current = 0
      serverDoneRef.current = false
      serverFailedRef.current = false
      setVisualProgress(0)
      setPillSubStep('sweep')
      setStage('uploading')

      // Generate preview asynchronously while Stage 1 stays strictly true to the reference button.
      if (validation.kind === 'image') {
        const url = URL.createObjectURL(file)
        objectUrlRef.current = url
        setPreviewAsset({
          kind: 'image',
          badge: validation.badge,
          previewUrl: url,
          pageCount: null,
          dimensions: null,
        })
        const probe = new Image()
        probe.onload = () => {
          setPreviewAsset((prev) =>
            prev ? { ...prev, dimensions: `${probe.naturalWidth} × ${probe.naturalHeight} px` } : prev,
          )
        }
        probe.src = url
      } else {
        setPreviewAsset({
          kind: 'pdf',
          badge: validation.badge,
          previewUrl: null,
          pageCount: null,
        })
        void renderPdfFirstPagePreview(file).then((rendered) => {
          if (rendered) {
            setPreviewAsset({
              kind: 'pdf',
              badge: validation.badge,
              previewUrl: rendered.dataUrl,
              pageCount: rendered.pageCount,
            })
          }
        })
      }

      const controller = new AbortController()
      abortRef.current = controller

      const uploadPromise = isBrandMode
        ? uploadBusinessMediaWithProgress({
            businessId,
            kind: mediaKind,
            file,
            apply: false,
            onProgress: (pct) => {
              networkProgressRef.current = pct
            },
            signal: controller.signal,
          }).then((media) => {
            stagedMediaRef.current = media
            serverDoneRef.current = true
            networkProgressRef.current = 100
          })
        : uploadBusinessDocumentWithProgress({
            businessId,
            file,
            documentType: categoryLabel,
            onProgress: (pct) => {
              networkProgressRef.current = pct
            },
            signal: controller.signal,
          }).then((doc) => {
            storedDocRef.current = doc
            serverDoneRef.current = true
            networkProgressRef.current = 100
          })

      uploadPromise.catch((err: any) => {
        serverFailedRef.current = true
        clearScheduledTimers()
        if (err?.status === 499) {
          setStage('idle')
          setVisualProgress(0)
          setErrorMessage(`Upload cancelled for "${file.name}". Select a file or retry whenever ready.`)
        } else {
          setStage('error')
          setVisualProgress(0)
          setErrorMessage(err?.message || 'Upload failed. Verify your connection and retry.')
        }
      })

      const startTime = performance.now()
      const minCycleMs = 1350
      let shown = 0

      const step = (now: number) => {
        if (serverFailedRef.current) return

        const elapsed = now - startTime
        const net = networkProgressRef.current
        const isServerFinished = serverDoneRef.current

        const ceiling = isServerFinished ? 100 : Math.min(99, Math.max(shown, net))
        const pacingLimit = isServerFinished
          ? Math.min(100, (elapsed / minCycleMs) * 100)
          : Math.min(99, (elapsed / minCycleMs) * 100)

        const target = Math.min(ceiling, Math.max(pacingLimit, net >= 99 && !isServerFinished ? 99 : pacingLimit))

        shown += (target - shown) * 0.24
        if (Math.abs(target - shown) < 0.35) {
          shown = target
        }

        const clamped = Math.min(isServerFinished ? 100 : 99, Math.max(0, shown))
        setVisualProgress(clamped)

        if (isServerFinished && clamped >= 99.6 && elapsed >= minCycleMs) {
          setVisualProgress(100)
          if (isBrandMode && stagedMediaRef.current) {
            setStagedMedia(stagedMediaRef.current)
          } else if (storedDocRef.current) {
            const confirmedDoc = storedDocRef.current
            setStoredDoc(confirmedDoc)
            onDocumentStored?.(confirmedDoc)
          }
          beginStageOneCompletionMorph()
          return
        }

        rafRef.current = window.requestAnimationFrame(step)
      }

      rafRef.current = window.requestAnimationFrame(step)
    },
    [beginStageOneCompletionMorph, businessId, categoryLabel, clearScheduledTimers, isBrandMode, mediaKind, onDocumentStored, revokePreviewUrl],
  )

  const acceptIncomingFile = useCallback(
    (file: File | undefined | null) => {
      if (!file || disabled) return
      const validation = validateFileForMode(file, mode)
      if (!validation.ok || !('kind' in validation)) {
        setSelectedFile(file)
        setErrorMessage('error' in validation ? validation.error : 'Invalid file.')
        setStage('error')
        return
      }
      startRealUpload(file, validation)
    },
    [disabled, mode, startRealUpload],
  )

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    acceptIncomingFile(file)
  }

  const handleDragEnter = (e: DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (disabled || (stage !== 'idle' && stage !== 'dragover' && stage !== 'error')) return
    dragDepthRef.current += 1
    setStage('dragover')
  }

  const handleDragOver = (e: DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (disabled) return
    if (stage === 'idle' || stage === 'error') {
      setStage('dragover')
    }
  }

  const handleDragLeave = (e: DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0 && stage === 'dragover') {
      setStage('idle')
    }
  }

  const handleDrop = (e: DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragDepthRef.current = 0
    if (disabled) return
    if (stage !== 'idle' && stage !== 'dragover' && stage !== 'error') return
    const droppedFile = e.dataTransfer?.files?.[0]
    if (!droppedFile) {
      setStage('idle')
      return
    }
    acceptIncomingFile(droppedFile)
  }

  const handleCancelUpload = () => {
    abortRef.current?.abort()
  }

  const handleRetry = () => {
    if (!selectedFile) return
    const validation = validateFileForMode(selectedFile, mode)
    if (!validation.ok || !('kind' in validation)) {
      setErrorMessage('error' in validation ? validation.error : 'Invalid file.')
      return
    }
    startRealUpload(selectedFile, validation)
  }

  const handleReset = useCallback(() => {
    clearScheduledTimers()
    abortRef.current?.abort()
    revokePreviewUrl()
    setSelectedFile(null)
    setPreviewAsset(null)
    setStoredDoc(null)
    setStagedMedia(null)
    setCommittedMediaUrl(null)
    setRecoverableDoc(null)
    setRestoredNotice(false)
    setConfirmPermanentDelete(false)
    setRecoveryExpired(false)
    setRemoving(false)
    setRestoring(false)
    setPermanentDeleting(false)
    setVisualProgress(0)
    setErrorMessage(null)
    setShowInspectModal(false)
    setStage('idle')
  }, [clearScheduledTimers, revokePreviewUrl])

  const handleConfirmBrandAssetDone = async () => {
    if (!stagedMedia) return
    setCommitting(true)
    setErrorMessage(null)
    try {
      const res = await commitBusinessMedia(businessId, mediaKind, stagedMedia.url)
      setCommittedMediaUrl(res.committedUrl)
      onMediaCommitted?.(res.committedUrl)
      beginStageTwoSequence()
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to save brand asset.')
    } finally {
      setCommitting(false)
    }
  }

  const handleDiscardBrandPreview = async () => {
    if (stagedMedia && !committedMediaUrl) {
      try {
        await removeBusinessMedia(businessId, mediaKind, stagedMedia.url)
      } catch {
        // Ignore cleanup failure for abandoned draft.
      }
    }
    handleReset()
  }

  useEffect(() => {
    if (!recoverableDoc?.expiresAt) return
    const msLeft = Math.max(0, new Date(recoverableDoc.expiresAt).getTime() - Date.now())
    const timer = window.setTimeout(() => {
      setRecoveryExpired(true)
    }, msLeft)
    return () => window.clearTimeout(timer)
  }, [recoverableDoc?.expiresAt])

  const beginShredderRemoval = useCallback(
    async (snapshotOverride?: {
      selectedFile: File | null
      previewAsset: PreviewAsset | null
      storedDoc: StoredBusinessDocument | null
      stagedMedia: StoredBusinessMedia | null
      committedMediaUrl: string | null
      displayName: string
      displaySize: string
      docBadgeLabel: string
      isPdfDoc: boolean
      previewImgSrc: string | null
    }) => {
      if (removing || restoring || permanentDeleting || disabled) return

      const activeFile = snapshotOverride ? snapshotOverride.selectedFile : selectedFile
      const activePreview = snapshotOverride ? snapshotOverride.previewAsset : previewAsset
      const activeDoc = snapshotOverride ? snapshotOverride.storedDoc : storedDoc
      const activeStagedMedia = snapshotOverride ? snapshotOverride.stagedMedia : stagedMedia
      const activeCommittedUrl = snapshotOverride ? snapshotOverride.committedMediaUrl : committedMediaUrl

      const activeBadge =
        snapshotOverride?.docBadgeLabel ||
        activePreview?.badge ||
        (activeFile
          ? getFileExtension(activeFile.name).slice(1).toUpperCase() || (isBrandMode ? 'IMG' : 'PDF')
          : isBrandMode
            ? 'IMG'
            : 'PDF')
      const activeIsPdf = snapshotOverride ? snapshotOverride.isPdfDoc : activePreview?.kind === 'pdf'
      const activeName =
        snapshotOverride?.displayName ||
        activeDoc?.file_name ||
        activeStagedMedia?.file_name ||
        activeFile?.name ||
        (activeCommittedUrl ? activeCommittedUrl.split('/').pop() || 'brand-asset' : 'certificate.pdf')
      const rawBytes = activeDoc?.file_size || activeStagedMedia?.file_size || activeFile?.size || 0
      const activeSize = snapshotOverride?.displaySize || (rawBytes > 0 ? formatBytes(rawBytes) : 'Saved Asset')
      const activeUrl =
        snapshotOverride?.previewImgSrc ??
        (activePreview?.previewUrl ||
          (!activeIsPdf &&
          (activeDoc?.storage_path || activeCommittedUrl || activeStagedMedia?.url)
            ? resolveApiUrl(activeDoc?.storage_path || activeCommittedUrl || activeStagedMedia?.url || '')
            : null))

      const snapshot: RecoverableDocumentState = {
        selectedFile: activeFile,
        previewAsset: activePreview,
        storedDoc: activeDoc,
        stagedMedia: activeStagedMedia,
        committedMediaUrl: activeCommittedUrl,
        categoryLabel,
        objectUrl: objectUrlRef.current,
        expiresAt: null,
        shredderSnapshot: {
          displayName: activeName,
          displaySize: activeSize,
          categoryLabel,
          docBadgeLabel: activeBadge,
          isPdfDoc: activeIsPdf,
          isBrandMode,
          isLogoMode: mode === 'logo',
          previewImgSrc: activeUrl,
          pageCount: activePreview?.pageCount ?? null,
        },
      }

      clearScheduledTimers()
      setShowInspectModal(false)
      setErrorMessage(null)
      setRestoredNotice(false)
      setConfirmPermanentDelete(false)
      setRecoveryExpired(false)
      setRecoverableDoc(snapshot)
      setRemoving(true)
      setStage('stage2_shredding')
      setShredderPhase('entering')

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

      const finalizeSoftDeleteOnBackend = async () => {
        let expiresAt: string | null = null
        if (isBrandMode) {
          const res = await removeBusinessMedia(businessId, mediaKind)
          expiresAt = res.expiresAt || null
        } else if (activeDoc) {
          const res = await softRemoveBusinessDocument(businessId, activeDoc.id)
          expiresAt = res.expiresAt || null
        }

        // Preserve objectUrl inside recoverableDoc so Undo restores the exact original preview.
        objectUrlRef.current = null
        setSelectedFile(null)
        setPreviewAsset(null)
        setStoredDoc(null)
        setStagedMedia(null)
        setCommittedMediaUrl(null)
        setRecoverableDoc((prev) => (prev ? { ...prev, expiresAt } : prev))

        if (isBrandMode) {
          onMediaRemoved?.()
        } else if (activeDoc) {
          onDocumentRemoved?.(activeDoc.id)
        }

        setShredderPhase('removed')
        setStage('stage2_removed')
        setRemoving(false)
      }

      if (prefersReduced) {
        scheduleTimeout(() => {
          void finalizeSoftDeleteOnBackend().catch((err: any) => {
            setErrorMessage(err?.message || 'Unable to remove stored file.')
            setRemoving(false)
            setRecoverableDoc(null)
            setStage(snapshotOverride ? 'idle' : 'stage2_stored')
          })
        }, 180)
        return
      }

      scheduleTimeout(() => setShredderPhase('cutting'), 520)
      scheduleTimeout(() => setShredderPhase('dumping'), 1480)
      scheduleTimeout(() => setShredderPhase('closing_bin'), 2280)
      scheduleTimeout(() => {
        void finalizeSoftDeleteOnBackend().catch((err: any) => {
          setErrorMessage(err?.message || 'Unable to remove stored file.')
          setRemoving(false)
          setRecoverableDoc(null)
          setStage(snapshotOverride ? 'idle' : 'stage2_stored')
        })
      }, 2680)
    },
    [
      businessId,
      categoryLabel,
      clearScheduledTimers,
      committedMediaUrl,
      disabled,
      isBrandMode,
      mediaKind,
      mode,
      onDocumentRemoved,
      onMediaRemoved,
      permanentDeleting,
      previewAsset,
      removing,
      restoring,
      scheduleTimeout,
      selectedFile,
      stagedMedia,
      storedDoc,
    ],
  )

  const handleRemoveUploaded = () => {
    void beginShredderRemoval()
  }

  const handleRemoveExistingSavedMedia = () => {
    if (!isBrandMode || !existingAssetUrl) return
    const assetName = existingAssetUrl.split('/').pop() || (mode === 'logo' ? 'company-logo.png' : 'company-banner.png')
    const ext = getFileExtension(assetName).slice(1).toUpperCase()
    const badge: PreviewAsset['badge'] =
      ext === 'JPG' || ext === 'JPEG' || ext === 'WEBP' ? ext : 'PNG'

    setCommittedMediaUrl(existingAssetUrl)
    void beginShredderRemoval({
      selectedFile: null,
      previewAsset: {
        kind: 'image',
        badge,
        previewUrl: resolveApiUrl(existingAssetUrl),
        pageCount: null,
      },
      storedDoc: null,
      stagedMedia: null,
      committedMediaUrl: existingAssetUrl,
      displayName: assetName,
      displaySize: 'Published Asset',
      docBadgeLabel: badge,
      isPdfDoc: false,
      previewImgSrc: resolveApiUrl(existingAssetUrl),
    })
  }

  const handleUndoRemove = async () => {
    if (stage !== 'stage2_removed' || !recoverableDoc || restoring || removing || permanentDeleting || disabled || recoveryExpired) {
      return
    }

    clearScheduledTimers()
    setRestoring(true)
    setConfirmPermanentDelete(false)
    setErrorMessage(null)
    setStage('stage2_restoring')
    setShredderPhase('undo_open')

    try {
      let restoredDoc: StoredBusinessDocument | null = recoverableDoc.storedDoc
      let restoredMediaUrl: string | null = recoverableDoc.committedMediaUrl

      if (isBrandMode) {
        const res = await restoreBusinessMedia(businessId, mediaKind)
        restoredMediaUrl = res.committedUrl
      } else if (recoverableDoc.storedDoc) {
        const res = await restoreBusinessDocument(businessId, recoverableDoc.storedDoc.id)
        restoredDoc = res.document
      }

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

      const finishRestore = () => {
        objectUrlRef.current = recoverableDoc.objectUrl
        setSelectedFile(recoverableDoc.selectedFile)
        setPreviewAsset(recoverableDoc.previewAsset)
        setStoredDoc(restoredDoc)
        setStagedMedia(recoverableDoc.stagedMedia)
        setCommittedMediaUrl(restoredMediaUrl)
        setRecoverableDoc(null)
        setRestoredNotice(true)
        setRestoring(false)
        setStage('stage2_stored')

        if (isBrandMode && restoredMediaUrl) {
          onMediaCommitted?.(restoredMediaUrl)
        } else if (restoredDoc) {
          onDocumentStored?.(restoredDoc)
        }
      }

      if (prefersReduced) {
        scheduleTimeout(finishRestore, 180)
        return
      }

      scheduleTimeout(() => setShredderPhase('undo_rise'), 380)
      scheduleTimeout(() => setShredderPhase('undo_reconstruct'), 1160)
      scheduleTimeout(() => setShredderPhase('undo_exit'), 1940)
      scheduleTimeout(finishRestore, 2400)
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to restore removed document.')
      setRestoring(false)
      setShredderPhase('removed')
      setStage('stage2_removed')
    }
  }

  const handlePermanentDelete = async () => {
    if (!recoverableDoc || permanentDeleting || restoring || removing) return
    setPermanentDeleting(true)
    setErrorMessage(null)
    try {
      if (isBrandMode) {
        await removeBusinessMedia(businessId, mediaKind, undefined, true)
      } else if (recoverableDoc.storedDoc) {
        await permanentlyDeleteBusinessDocument(businessId, recoverableDoc.storedDoc.id)
      }
      if (recoverableDoc.objectUrl) {
        URL.revokeObjectURL(recoverableDoc.objectUrl)
      }
      handleReset()
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to permanently delete document.')
    } finally {
      setPermanentDeleting(false)
    }
  }

  // Stage 1 continuous SVG morphing geometry
  const stageOneGeometry = useMemo(() => {
    const pct = Math.max(0, Math.min(100, visualProgress))
    const bulgeCenterX = 78 + (pct / 100) * 204
    const rampIn = Math.min(1, pct / 6)
    const rampOut = pct > 91 ? Math.max(0, (100 - pct) / 9) : 1
    const activeBulge = stage === 'uploading' ? 14.5 * rampIn * rampOut : 0
    const dragPull = stage === 'dragover' ? 20 : isHovering && stage === 'idle' ? 3.5 : 0

    const outerPath = buildMorphingHullPath({
      leftX: 63,
      rightX: 297,
      centerY: 74,
      baseRadius: 36,
      bulgeCenterX,
      bulgeAmp: activeBulge,
      dragCollarAmp: dragPull,
    })

    const innerPath = buildMorphingHullPath({
      leftX: 63,
      rightX: 297,
      centerY: 74,
      baseRadius: 29,
      bulgeCenterX,
      bulgeAmp: activeBulge,
      dragCollarAmp: dragPull,
    })

    const dashPath = buildMorphingHullPath({
      leftX: 63,
      rightX: 297,
      centerY: 74,
      baseRadius: 32.5,
      bulgeCenterX,
      bulgeAmp: 0,
      dragCollarAmp: dragPull,
    })

    const percentColor = pct >= 93 ? '#178F4A' : pct >= 58 ? '#9E6E14' : '#5A5E58'
    const centerProximity = 1 - Math.min(1, Math.abs(pct - 50) / 36)
    const miniDocOpacity = stage === 'uploading' ? 0.94 - centerProximity * 0.34 : 0.95

    return {
      outerPath,
      innerPath,
      dashPath,
      bulgeCenterX,
      bulgeLeftPercent: `${(bulgeCenterX / 360) * 100}%`,
      percentColor,
      miniDocOpacity,
    }
  }, [isHovering, stage, visualProgress])

  const isStageOne =
    stage === 'idle' || stage === 'dragover' || stage === 'uploading' || stage === 'completing_pill' || stage === 'error'
  const isStageTwo =
    stage === 'stage2_certificate' ||
    stage === 'stage2_folder_open' ||
    stage === 'stage2_inserting' ||
    stage === 'stage2_stored'
  const isShredderStage =
    stage === 'stage2_shredding' ||
    stage === 'stage2_removed' ||
    stage === 'stage2_restoring'
  const isActionBusy =
    removing || restoring || permanentDeleting || stage === 'stage2_shredding' || stage === 'stage2_restoring'

  const docBadgeLabel =
    previewAsset?.badge ||
    (selectedFile ? getFileExtension(selectedFile.name).slice(1).toUpperCase() || (isBrandMode ? 'IMG' : 'PDF') : isBrandMode ? 'PNG' : 'PDF')
  const isPdfDoc = previewAsset?.kind === 'pdf'
  const displayName =
    storedDoc?.file_name ||
    stagedMedia?.file_name ||
    selectedFile?.name ||
    (committedMediaUrl ? committedMediaUrl.split('/').pop() || 'brand-asset' : 'certificate.pdf')
  const rawDisplayBytes = storedDoc?.file_size || stagedMedia?.file_size || selectedFile?.size || 0
  const displaySize = rawDisplayBytes > 0 ? formatBytes(rawDisplayBytes) : 'Saved Asset'
  const serverPreviewUrl = storedDoc?.storage_path
    ? resolveApiUrl(storedDoc.storage_path)
    : committedMediaUrl
      ? resolveApiUrl(committedMediaUrl)
      : stagedMedia?.url
        ? resolveApiUrl(stagedMedia.url)
        : null
  const activePreviewImgSrc =
    previewAsset?.previewUrl || (!isPdfDoc && serverPreviewUrl ? serverPreviewUrl : null)

  const acceptAttr = isBrandMode
    ? '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp'
    : '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png'

  const stageClassNames = [
    'brg-cert-stage',
    stage === 'dragover' ? 'is-dragover' : '',
    isBrandMode && isStageOne ? 'is-compact' : '',
    isStageTwo || isShredderStage ? 'is-stage2' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className="brg-cert-uploader">
      {!isBrandMode ? (
        <div className="brg-cert-controls">
          <div className="brg-field" style={{ marginBottom: 0 }}>
            <label className="brg-label" htmlFor={`doc-type-${clipId}`}>Verification Document Category</label>
            <select
              id={`doc-type-${clipId}`}
              className="brg-select"
              value={selectedDocType}
              disabled={disabled || isActionBusy || stage === 'uploading' || stage === 'completing_pill' || stage === 'stage2_certificate' || stage === 'stage2_folder_open' || stage === 'stage2_inserting'}
              onChange={(e) => setSelectedDocType(e.target.value)}
            >
              {DEFAULT_DOCUMENT_TYPES.map((typeName) => (
                <option key={typeName} value={typeName}>{typeName}</option>
              ))}
            </select>
          </div>
          {selectedDocType === 'Other Supporting Document' && (
            <div className="brg-field" style={{ marginBottom: 0 }}>
              <label className="brg-label" htmlFor={`doc-custom-${clipId}`}>Document Title / Specification</label>
              <input
                id={`doc-custom-${clipId}`}
                className="brg-input"
                placeholder="e.g. Board Resolution / ISO Certificate"
                value={customDocLabel}
                disabled={disabled || isActionBusy || stage === 'uploading'}
                onChange={(e) => setCustomDocLabel(e.target.value)}
              />
            </div>
          )}
        </div>
      ) : (
        existingAssetUrl &&
        stage === 'idle' && (
          <div className="brg-saved-asset-bar">
            <div className="brg-saved-asset-info">
              <img
                src={resolveApiUrl(existingAssetUrl)}
                alt={mode === 'logo' ? 'Saved company logo' : 'Saved company banner'}
                className={mode === 'logo' ? 'brg-saved-thumb-logo' : 'brg-saved-thumb-banner'}
              />
              <div>
                <div className="brg-mono" style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#167a42' }}>
                  Active Saved {mode === 'logo' ? 'Logo' : 'Banner'}
                </div>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>Published on business profile</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.45rem' }}>
              <a
                href={resolveApiUrl(existingAssetUrl)}
                target="_blank"
                rel="noreferrer"
                className="brg-btn brg-btn-secondary brg-btn-sm"
              >
                View
              </a>
              <button
                type="button"
                className="brg-btn brg-btn-danger brg-btn-sm"
                disabled={isActionBusy || disabled}
                onClick={handleRemoveExistingSavedMedia}
              >
                {removing ? 'Removing...' : 'Remove'}
              </button>
            </div>
          </div>
        )
      )}

      <input
        ref={inputRef}
        type="file"
        accept={acceptAttr}
        onChange={handleFileInput}
        style={{ display: 'none' }}
        aria-label={isBrandMode ? `Select ${categoryLabel}` : 'Select business verification certificate'}
      />

      {errorMessage && (
        <div className="brg-alert is-error" role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <span>{errorMessage}</span>
          <div style={{ display: 'flex', gap: '0.45rem' }}>
            {selectedFile && validateFileForMode(selectedFile, mode).ok && (
              <button type="button" className="brg-btn brg-btn-accent brg-btn-sm" onClick={handleRetry}>
                Retry Upload
              </button>
            )}
            {selectedFile && (
              <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" onClick={handleReset}>
                Remove Selected File
              </button>
            )}
          </div>
        </div>
      )}

      <div
        className={stageClassNames}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <AnimatePresence mode="wait">
          {isStageOne && (
            <motion.div
              key="stage-1"
              className={`brg-s1-wrap${stage === 'dragover' ? ' is-dragover' : ''}`}
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.25 } }}
            >
              {stage === 'completing_pill' ? (
                <motion.div
                  className="brg-s1-done-bezel"
                  initial={{ width: 312 }}
                  animate={{ width: pillSubStep === 'checked' ? 186 : 312 }}
                  transition={{ type: 'spring', stiffness: 310, damping: 26 }}
                >
                  {pillSubStep === 'checked' && (
                    <>
                      <motion.span
                        className="brg-s1-sparkle"
                        style={{ width: 8, height: 8, top: -6, right: 20 }}
                        initial={{ opacity: 0, scale: 0.3, y: 8 }}
                        animate={{ opacity: [0, 1, 0], scale: [0.4, 1.15, 0.8], y: -14 }}
                        transition={{ duration: 0.9, ease: 'easeOut' }}
                      />
                      <motion.span
                        className="brg-s1-sparkle"
                        style={{ width: 5, height: 5, top: -11, right: 11 }}
                        initial={{ opacity: 0, scale: 0.3, y: 6 }}
                        animate={{ opacity: [0, 0.95, 0], scale: [0.4, 1.1, 0.7], y: -20 }}
                        transition={{ duration: 1.0, delay: 0.08, ease: 'easeOut' }}
                      />
                    </>
                  )}
                  <motion.div className="brg-s1-done-pill" style={{ width: '100%', background: '#ECEAE4' }}>
                    <motion.div
                      aria-hidden="true"
                      initial={{ scaleX: 0.2 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                      style={{
                        position: 'absolute',
                        inset: 0,
                        transformOrigin: 'right center',
                        background: 'linear-gradient(135deg, #17944a 0%, #13723d 65%, #123f33 100%)',
                        borderRadius: 'inherit',
                      }}
                    />
                    {pillSubStep === 'sweep' && (
                      <motion.div
                        initial={{ x: -90 }}
                        animate={{ x: 0 }}
                        transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                        style={{ display: 'flex', alignItems: 'center', position: 'relative', zIndex: 2 }}
                      >
                        <CloudUploadGlyph color="#FFFFFF" lift={false} />
                      </motion.div>
                    )}

                    {pillSubStep === 'spin' && (
                      <motion.svg
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        style={{ position: 'relative', zIndex: 2 }}
                        animate={{ rotate: 360 }}
                        transition={{ duration: 0.55, repeat: Infinity, ease: 'linear' }}
                      >
                        <circle
                          cx="12"
                          cy="12"
                          r="8.5"
                          stroke="#FFFFFF"
                          strokeWidth="2.3"
                          strokeLinecap="round"
                          strokeDasharray="34 22"
                        />
                      </motion.svg>
                    )}

                    {pillSubStep === 'checked' && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.22 }}
                        style={{ display: 'flex', alignItems: 'center', gap: 7, position: 'relative', zIndex: 2 }}
                      >
                        <svg width="19" height="19" viewBox="0 0 24 24" fill="none">
                          <motion.path
                            d="M5.5 12.8L10 17.2L18.5 7.5"
                            stroke="#FFFFFF"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            initial={{ pathLength: 0 }}
                            animate={{ pathLength: 1 }}
                            transition={{ duration: 0.28, ease: 'easeOut' }}
                          />
                        </svg>
                        <span>Uploaded</span>
                      </motion.div>
                    )}
                  </motion.div>
                </motion.div>
              ) : (
                <button
                  type="button"
                  className="brg-s1-dropbtn"
                  disabled={disabled || stage === 'uploading'}
                  onMouseEnter={() => setIsHovering(true)}
                  onMouseLeave={() => setIsHovering(false)}
                  onClick={() => {
                    if (stage !== 'uploading' && !disabled) {
                      inputRef.current?.click()
                    }
                  }}
                >
                  {stage === 'uploading' && (
                    <span
                      className="brg-s1-percent-float"
                      style={{
                        left: stageOneGeometry.bulgeLeftPercent,
                        color: stageOneGeometry.percentColor,
                      }}
                    >
                      {Math.round(visualProgress)}%
                    </span>
                  )}

                  <AnimatePresence>
                    {stage === 'dragover' && (
                      <motion.div
                        key="drag-hover-doc"
                        className="brg-s1-mini-doc"
                        style={{ left: '72px', top: '-4px', zIndex: 8 }}
                        initial={{ opacity: 0, y: -14, rotate: -10, scale: 0.92 }}
                        animate={{ opacity: 1, y: 0, rotate: -6, scale: 1 }}
                        exit={{ opacity: 0, y: 24, scale: 0.88 }}
                        transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                      >
                        <div className="brg-s1-mini-lines">
                          <span />
                          <span />
                          <span />
                        </div>
                        <span className={`brg-s1-mini-badge ${isBrandMode ? 'is-img' : 'is-pdf'}`}>
                          {isBrandMode ? 'IMG' : 'CERT'}
                        </span>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <svg className="brg-s1-svg" viewBox="0 0 360 128" aria-hidden="true">
                    <defs>
                      <clipPath id={`clip-${clipId}`}>
                        <path d={stageOneGeometry.innerPath} />
                      </clipPath>
                    </defs>

                    <path className="brg-s1-svg-outer" d={stageOneGeometry.outerPath} />

                    <path
                      className="brg-s1-svg-inner"
                      d={stageOneGeometry.innerPath}
                      fill={
                        stage === 'dragover'
                          ? '#DCEADF'
                          : stage === 'uploading'
                            ? '#EAEBE6'
                            : isHovering
                              ? '#E4EBE6'
                              : '#ECEAE4'
                      }
                    />

                    {stage === 'uploading' && (
                      <rect
                        x="28"
                        y="18"
                        width={(304 * visualProgress) / 100}
                        height="104"
                        clipPath={`url(#clip-${clipId})`}
                        fill="rgba(23, 148, 74, 0.13)"
                      />
                    )}

                    <path
                      className="brg-s1-dash"
                      d={stageOneGeometry.dashPath}
                      opacity={stage === 'dragover' ? 1 : isHovering && stage === 'idle' ? 0.55 : 0}
                    />

                    {stage === 'uploading' && (
                      <g clipPath={`url(#clip-${clipId})`} opacity={stageOneGeometry.miniDocOpacity}>
                        <g transform={`translate(${stageOneGeometry.bulgeCenterX - 17}, 53)`}>
                          <rect
                            x="0"
                            y="0"
                            width="34"
                            height="42"
                            rx="3.5"
                            fill="#FFFFFF"
                            stroke="rgba(18, 63, 51, 0.12)"
                            strokeWidth="1"
                          />
                          <path d="M 26 0 L 34 8 L 26 8 Z" fill="#E3E1DA" />
                          <rect x="6" y="10" width="16" height="2.4" rx="1" fill="#D5D3CC" />
                          <rect x="6" y="15" width="19" height="2.4" rx="1" fill="#D5D3CC" />
                          <rect x="6" y="20" width="12" height="2.4" rx="1" fill="#D5D3CC" />
                          <rect
                            x="5"
                            y="28"
                            width="24"
                            height="9"
                            rx="2"
                            fill={isPdfDoc ? '#B74735' : '#123F33'}
                          />
                          <text
                            x="17"
                            y="34.8"
                            textAnchor="middle"
                            fill="#FFFFFF"
                            fontSize="6.2"
                            fontWeight="800"
                            fontFamily="Manrope, sans-serif"
                          >
                            {docBadgeLabel}
                          </text>
                        </g>
                      </g>
                    )}
                  </svg>

                  <div className="brg-s1-overlay">
                    <div className="brg-s1-pill-content">
                      <div className={`brg-s1-slot-icon${stage === 'uploading' ? ' no-divider' : ''}`}>
                        <CloudUploadGlyph
                          color="#20211F"
                          lift={stage === 'dragover' || (isHovering && stage === 'idle')}
                        />
                      </div>
                      <div className="brg-s1-slot-label">
                        {stage === 'uploading' ? (
                          <span className="brg-s1-filename-text" title={displayName}>
                            {displayName}
                          </span>
                        ) : stage === 'dragover' ? (
                          <span>Release to upload</span>
                        ) : (
                          <span>
                            {mode === 'logo'
                              ? 'Drop company logo'
                              : mode === 'banner'
                                ? 'Drop cover banner'
                                : 'Drop file to upload'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              )}

              <div className="brg-s1-meta-bar">
                {stage === 'uploading' ? (
                  <>
                    <span className="brg-mono">
                      Uploading {displayName} ({displaySize})
                    </span>
                    <button
                      type="button"
                      className="brg-btn brg-btn-secondary brg-btn-sm"
                      onClick={handleCancelUpload}
                    >
                      Cancel upload
                    </button>
                  </>
                ) : stage === 'completing_pill' ? (
                  <span className="brg-mono" style={{ color: '#167a42' }}>
                    {isBrandMode
                      ? 'Upload verified • Preparing brand preview...'
                      : 'Transfer verified • Preparing BRG archival dossier...'}
                  </span>
                ) : isBrandMode ? (
                  <span>
                    Click capsule or drag &amp; drop {mode === 'logo' ? 'logo mark' : 'cover banner'} •{' '}
                    <strong>PNG, JPG, JPEG, WEBP</strong> up to 8 MB
                  </span>
                ) : (
                  <span>
                    Click capsule or drag &amp; drop certificate • <strong>PDF, JPG, JPEG, PNG</strong> up to 10 MB
                  </span>
                )}
              </div>
            </motion.div>
          )}

          {stage === 'stage_brand_preview' && stagedMedia && (
            <motion.div
              key="brand-preview"
              className="brg-brand-preview-wrap"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8, transition: { duration: 0.25 } }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="brg-brand-preview-header">
                <div>
                  <div className="brg-stored-kicker" style={{ color: '#123F33' }}>
                    <span className="brg-stored-dot" />
                    <span>LIVE {mode === 'logo' ? 'LOGO' : 'BANNER'} PREVIEW</span>
                  </div>
                  <p style={{ fontSize: 12.5, color: 'var(--p-muted)', marginTop: 2 }}>
                    Inspect how your uploaded {mode === 'logo' ? 'company logo' : 'cover banner'} appears, then click{' '}
                    <strong>Done</strong> to archive and publish it into your BRG folder.
                  </p>
                </div>
                <span className="brg-badge is-warn">Ready to Confirm</span>
              </div>

              {mode === 'logo' ? (
                <div className="brg-brand-lockup-grid">
                  <div className="brg-brand-lockup-box is-light">
                    {activePreviewImgSrc && (
                      <img src={activePreviewImgSrc} alt={`${businessName || 'Company'} logo on light`} className="brg-brand-lockup-logo" />
                    )}
                    <span className="brg-mono" style={{ fontSize: 10, opacity: 0.65 }}>LIGHT EDITORIAL SURFACE</span>
                  </div>
                  <div className="brg-brand-lockup-box is-forest">
                    {activePreviewImgSrc && (
                      <img src={activePreviewImgSrc} alt={`${businessName || 'Company'} logo on dark`} className="brg-brand-lockup-logo" />
                    )}
                    <span className="brg-mono" style={{ fontSize: 10, color: '#9ec0b1' }}>DARK FOREST SURFACE</span>
                  </div>
                </div>
              ) : (
                <div className="brg-banner-frame">
                  {activePreviewImgSrc && (
                    <img src={activePreviewImgSrc} alt={`${businessName || 'Company'} banner preview`} />
                  )}
                  <span className="brg-banner-frame-tag">
                    {businessName ? `${businessName} • ` : ''}Profile Header Preview
                  </span>
                </div>
              )}

              <div className="brg-brand-preview-meta">
                <span className="brg-stored-row-value" style={{ textAlign: 'left' }}>{displayName}</span>
                <span className="brg-mono" style={{ color: 'var(--p-muted)' }}>
                  {docBadgeLabel} • {displaySize}
                  {previewAsset?.dimensions ? ` • ${previewAsset.dimensions}` : ''}
                </span>
              </div>

              <div className="brg-brand-preview-actions">
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="brg-btn brg-btn-secondary brg-btn-sm"
                    disabled={committing}
                    onClick={() => inputRef.current?.click()}
                  >
                    Replace Image
                  </button>
                  <button
                    type="button"
                    className="brg-btn brg-btn-danger brg-btn-sm"
                    disabled={committing}
                    onClick={() => void handleDiscardBrandPreview()}
                  >
                    Discard
                  </button>
                </div>
                <button
                  type="button"
                  className="brg-btn brg-btn-primary"
                  disabled={committing}
                  onClick={() => void handleConfirmBrandAssetDone()}
                >
                  {committing ? 'Saving...' : 'Done — Save & Store in File'}
                </button>
              </div>
            </motion.div>
          )}

          {isStageTwo && (
            <motion.div
              key="stage-2"
              className={`brg-s2-theater${stage === 'stage2_stored' ? '' : ' is-solo'}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="brg-folder-stage">
                <motion.div
                  className="brg-folder-back"
                  initial={{ opacity: 0, y: 34, scale: 0.94 }}
                  animate={
                    stage === 'stage2_certificate'
                      ? { opacity: 0, y: 34, scale: 0.94 }
                      : { opacity: 1, y: 0, scale: 1 }
                  }
                  transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className="brg-folder-tab">
                    {isBrandMode ? 'BRG // BRAND ASSETS' : 'BRG // KYB DOSSIER'}
                  </div>
                  <div className="brg-folder-liner" />
                </motion.div>

                <div className="brg-paper-pocket-clip">
                  <motion.div
                    className="brg-physical-sheet"
                    initial={{ opacity: 0, y: 20, scale: 0.72, rotateX: 14, rotateY: -8 }}
                    animate={
                      stage === 'stage2_certificate'
                        ? { opacity: 1, y: -48, scale: 1, rotateX: 6, rotateY: -4 }
                        : stage === 'stage2_folder_open'
                          ? { opacity: 1, y: -116, scale: 0.96, rotateX: 4, rotateY: -2 }
                          : stage === 'stage2_inserting'
                            ? { opacity: 1, y: 34, scale: 0.93, rotateX: 1, rotateY: 0 }
                            : { opacity: 1, y: 40, scale: 0.93, rotateX: 0, rotateY: 0 }
                    }
                    transition={{
                      duration: stage === 'stage2_inserting' ? 0.72 : 0.62,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                  >
                    <div className="brg-sheet-head">
                      <span className="brg-sheet-brand">BOARDRANK GLOBAL</span>
                      <span className={`brg-sheet-type-pill ${isPdfDoc ? 'is-pdf' : 'is-img'}`}>
                        {docBadgeLabel}
                      </span>
                    </div>

                    <div className="brg-sheet-preview-box">
                      {activePreviewImgSrc ? (
                        <img
                          src={activePreviewImgSrc}
                          alt={`Preview of ${displayName}`}
                          className={`brg-sheet-preview-img${mode === 'logo' ? ' is-contain' : ''}`}
                        />
                      ) : (
                        <div className="brg-sheet-fallback">
                          <div>
                            <div style={{ fontSize: 9, fontWeight: 700, color: '#123F33', marginBottom: 4 }}>
                              {categoryLabel.toUpperCase()}
                            </div>
                            <div style={{ fontSize: 8.5, color: '#62645F', marginBottom: 10 }}>
                              {displayName}
                            </div>
                            <div className="brg-sheet-fallback-lines">
                              <span style={{ width: '92%' }} />
                              <span style={{ width: '78%' }} />
                              <span style={{ width: '86%' }} />
                              <span style={{ width: '64%' }} />
                            </div>
                          </div>
                          <div className="brg-sheet-seal">{docBadgeLabel}</div>
                        </div>
                      )}
                    </div>

                    <div className="brg-sheet-footer">
                      <span className="brg-sheet-footer-name" title={displayName}>
                        {displayName}
                      </span>
                      <span>
                        {displaySize}
                        {previewAsset?.pageCount ? ` • ${previewAsset.pageCount}p` : ''}
                      </span>
                    </div>
                  </motion.div>
                </div>

                <motion.div
                  className="brg-folder-front"
                  onClick={() => stage === 'stage2_stored' && setShowInspectModal(true)}
                  title={stage === 'stage2_stored' ? 'Click folder to inspect file preview' : undefined}
                  initial={{ opacity: 0, y: 34, rotateX: -26 }}
                  animate={
                    stage === 'stage2_certificate'
                      ? { opacity: 0, y: 34, rotateX: -26 }
                      : stage === 'stage2_folder_open' || stage === 'stage2_inserting'
                        ? { opacity: 1, y: 0, rotateX: -24 }
                        : { opacity: 1, y: 0, rotateX: 0 }
                  }
                  transition={{
                    duration: stage === 'stage2_stored' ? 0.52 : 0.55,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                >
                  <div className="brg-folder-crest-row">
                    <div className="brg-folder-wordmark">
                      <span className="brg-folder-emblem">BRG</span>
                      <div>
                        <div className="brg-folder-title">BoardRank Global</div>
                        <div className="brg-folder-subtitle">
                          {isBrandMode ? 'Corporate Brand Identity Vault' : 'Corporate Verification Vault'}
                        </div>
                      </div>
                    </div>
                    <span className="brg-folder-seal-chip">{docBadgeLabel}</span>
                  </div>

                  <div className="brg-folder-brass-rule" />

                  <div className="brg-folder-bottom-meta">
                    <div style={{ minWidth: 0 }}>
                      <div className="brg-folder-subtitle" style={{ marginBottom: 2 }}>
                        {categoryLabel}
                      </div>
                      <div className="brg-folder-pocket-label" title={displayName}>
                        {displayName}
                      </div>
                    </div>
                    <span className="brg-folder-notch-cue">
                      {stage === 'stage2_stored' ? 'Inspect ↗' : 'Filing...'}
                    </span>
                  </div>
                </motion.div>
              </div>

              {stage === 'stage2_stored' && (
                <motion.div
                  className="brg-stored-card"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
                >
                  {restoredNotice && (
                    <div className="brg-restored-banner" role="status">
                      <span aria-hidden="true">✓</span>
                      <span>Document Restored Successfully</span>
                    </div>
                  )}

                  <div className="brg-stored-kicker">
                    <span className="brg-stored-dot" />
                    <span>
                      {mode === 'logo'
                        ? 'COMPANY LOGO PUBLISHED & STORED'
                        : mode === 'banner'
                          ? 'COMPANY BANNER PUBLISHED & STORED'
                          : 'CERTIFICATE SUCCESSFULLY UPLOADED'}
                    </span>
                  </div>

                  <div className="brg-stored-grid">
                    <div className="brg-stored-row">
                      <span className="brg-stored-row-label">Filename</span>
                      <span className="brg-stored-row-value">{displayName}</span>
                    </div>
                    <div className="brg-stored-row">
                      <span className="brg-stored-row-label">Category</span>
                      <span className="brg-stored-row-value">{categoryLabel}</span>
                    </div>
                    <div className="brg-stored-row">
                      <span className="brg-stored-row-label">File Details</span>
                      <span className="brg-mono" style={{ fontSize: 12 }}>
                        {docBadgeLabel} • {displaySize}
                        {previewAsset?.dimensions ? ` • ${previewAsset.dimensions}` : ''}
                        {previewAsset?.pageCount ? ` • ${previewAsset.pageCount} page(s)` : ''}
                      </span>
                    </div>
                    <div className="brg-stored-row">
                      <span className="brg-stored-row-label">Status</span>
                      <span className="brg-badge is-success">
                        {isBrandMode ? 'BRAND ASSET STORED SUCCESSFULLY' : 'DOCUMENT STORED SUCCESSFULLY'}
                      </span>
                    </div>
                  </div>

                  <div className="brg-stored-note">
                    {isBrandMode
                      ? `Published onto your public BRG business profile and filed securely in Brand Assets.`
                      : `Stored against this business verification record. File storage does not verify the business automatically—corporate verification approval remains a separate admin review process.`}
                  </div>

                  <div className="brg-stored-actions">
                    <button
                      type="button"
                      className="brg-btn brg-btn-primary brg-btn-sm"
                      onClick={handleReset}
                      disabled={disabled || isActionBusy}
                    >
                      {mode === 'logo'
                        ? 'Upload New Logo'
                        : mode === 'banner'
                          ? 'Upload New Banner'
                          : 'Upload Another Certificate'}
                    </button>
                    <button
                      type="button"
                      className="brg-btn brg-btn-secondary brg-btn-sm"
                      onClick={() => setShowInspectModal(true)}
                      disabled={isActionBusy}
                    >
                      {isBrandMode ? 'Inspect Preview' : 'Inspect Certificate'}
                    </button>
                    <button
                      type="button"
                      className="brg-btn brg-btn-danger brg-btn-sm"
                      onClick={handleRemoveUploaded}
                      disabled={isActionBusy || disabled}
                    >
                      {removing ? 'Removing...' : 'Remove File'}
                    </button>
                  </div>
                </motion.div>
              )}
            </motion.div>
          )}

          {isShredderStage && recoverableDoc && (
            <motion.div
              key="stage-shredder"
              className="brg-s2-theater"
              initial={{ opacity: 0.95 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.2 } }}
            >
              <BRGCertificateShredderTheater
                phase={shredderPhase}
                snapshot={recoverableDoc.shredderSnapshot}
              />

              <motion.div
                className={`brg-stored-card${stage === 'stage2_removed' ? ' is-removed' : ''}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className={`brg-stored-kicker${stage === 'stage2_removed' ? ' is-removed' : ''}`}>
                  <span className={`brg-stored-dot${stage === 'stage2_removed' ? ' is-removed' : ''}`} />
                  <span>
                    {stage === 'stage2_shredding'
                      ? 'PROCESSING DOCUMENT REMOVAL...'
                      : stage === 'stage2_restoring'
                        ? 'RESTORING ORIGINAL DOCUMENT...'
                        : 'DOCUMENT REMOVED'}
                  </span>
                </div>

                {stage === 'stage2_removed' ? (
                  <>
                    <div className="brg-stored-grid">
                      <div className="brg-stored-row">
                        <span className="brg-stored-row-label">Removed File</span>
                        <span className="brg-stored-row-value">{recoverableDoc.shredderSnapshot.displayName}</span>
                      </div>
                      <div className="brg-stored-row">
                        <span className="brg-stored-row-label">Category</span>
                        <span className="brg-stored-row-value">{recoverableDoc.categoryLabel}</span>
                      </div>
                      <div className="brg-stored-row">
                        <span className="brg-stored-row-label">Status</span>
                        <span className="brg-badge is-removed">Document Removed</span>
                      </div>
                    </div>

                    <div className="brg-stored-note">
                      {recoveryExpired
                        ? 'The temporary recovery window has expired. Upload a new file to continue.'
                        : 'The original uploaded file is temporarily preserved in your BRG recovery bin. Click Undo to reconstruct and restore the exact original document.'}
                    </div>

                    <div className="brg-stored-actions">
                      <button
                        type="button"
                        className="brg-btn brg-btn-primary brg-btn-sm"
                        onClick={() => void handleUndoRemove()}
                        disabled={isActionBusy || disabled || recoveryExpired}
                      >
                        Undo
                      </button>
                      <button
                        type="button"
                        className="brg-btn brg-btn-secondary brg-btn-sm"
                        onClick={handleReset}
                        disabled={isActionBusy || disabled}
                      >
                        {mode === 'logo'
                          ? 'Upload New Logo'
                          : mode === 'banner'
                            ? 'Upload New Banner'
                            : 'Upload Another Certificate'}
                      </button>

                      {!confirmPermanentDelete ? (
                        <button
                          type="button"
                          className="brg-btn brg-btn-danger brg-btn-sm"
                          onClick={() => setConfirmPermanentDelete(true)}
                          disabled={isActionBusy || disabled}
                        >
                          Delete Permanently
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="brg-btn brg-btn-danger brg-btn-sm"
                            onClick={() => void handlePermanentDelete()}
                            disabled={isActionBusy || disabled}
                          >
                            {permanentDeleting ? 'Deleting...' : 'Confirm Permanent Delete'}
                          </button>
                          <button
                            type="button"
                            className="brg-btn brg-btn-secondary brg-btn-sm"
                            onClick={() => setConfirmPermanentDelete(false)}
                            disabled={isActionBusy}
                          >
                            Cancel
                          </button>
                        </>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="brg-stored-grid">
                      <div className="brg-stored-row">
                        <span className="brg-stored-row-label">Document</span>
                        <span className="brg-stored-row-value">{recoverableDoc.shredderSnapshot.displayName}</span>
                      </div>
                      <div className="brg-stored-row">
                        <span className="brg-stored-row-label">Operation</span>
                        <span className="brg-mono" style={{ fontSize: 12 }}>
                          {stage === 'stage2_restoring'
                            ? 'Reconstructing original certificate...'
                            : 'Shredding preview into archival strips...'}
                        </span>
                      </div>
                    </div>

                    <div className="brg-stored-note">
                      {stage === 'stage2_restoring'
                        ? 'Reversing trimmer rollers and restoring your exact original document record.'
                        : 'Other document actions are paused while the document moves into the recoverable disposal bin.'}
                    </div>

                    <div className="brg-stored-actions">
                      <button type="button" className="brg-btn brg-btn-secondary brg-btn-sm" disabled>
                        {stage === 'stage2_restoring' ? 'Restoring...' : 'Processing...'}
                      </button>
                    </div>
                  </>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {showInspectModal && (
        <div
          className="brg-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Asset Preview"
          onClick={() => setShowInspectModal(false)}
        >
          <div className="brg-modal" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', gap: '1rem', flexWrap: 'wrap' }}>
              <div style={{ minWidth: 0 }}>
                <div className="brg-page-kicker">{categoryLabel}</div>
                <h3 className="brg-card-title" style={{ overflowWrap: 'anywhere' }}>{displayName}</h3>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                {serverPreviewUrl && (
                  <a
                    href={serverPreviewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="brg-btn brg-btn-secondary brg-btn-sm"
                  >
                    Open Original
                  </a>
                )}
                <button
                  type="button"
                  className="brg-btn brg-btn-primary brg-btn-sm"
                  onClick={() => setShowInspectModal(false)}
                >
                  Close
                </button>
              </div>
            </div>

            <div className="brg-preview-modal-body">
              {activePreviewImgSrc ? (
                <img
                  src={activePreviewImgSrc}
                  alt={displayName}
                  style={{ maxWidth: '100%', maxHeight: '62vh', objectFit: 'contain', border: '1px solid #DAD9D2', background: '#FFFFFF' }}
                />
              ) : serverPreviewUrl && isPdfDoc ? (
                <iframe
                  src={serverPreviewUrl}
                  title={displayName}
                  style={{ width: '100%', height: '62vh', border: '1px solid #DAD9D2', background: '#FFFFFF' }}
                />
              ) : (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--p-muted)' }}>
                  File stored securely ({displayName}, {displaySize}).
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function CloudUploadGlyph({ color, lift }: { color: string; lift: boolean }) {
  return (
    <motion.svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      animate={{ y: lift ? -2 : 0 }}
      transition={{ type: 'spring', stiffness: 360, damping: 22 }}
    >
      <path
        d="M7 18.2H17.2C19.3 18.2 21 16.5 21 14.4C21 12.5 19.6 10.9 17.7 10.6C17.1 7.8 14.7 5.8 11.8 5.8C8.5 5.8 5.9 8.4 5.8 11.7C4.2 12.1 3 13.5 3 15.2C3 16.9 4.5 18.2 7 18.2Z"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <motion.g animate={{ y: lift ? -1.5 : 0 }} transition={{ type: 'spring', stiffness: 380, damping: 20 }}>
        <path
          d="M12 16V10.5M12 10.5L9.6 12.9M12 10.5L14.4 12.9"
          stroke={color}
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </motion.g>
    </motion.svg>
  )
}
