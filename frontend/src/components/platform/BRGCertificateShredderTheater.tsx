import { motion, useReducedMotion } from 'framer-motion'
import { useMemo } from 'react'

export type ShredderPhase =
  | 'entering'
  | 'cutting'
  | 'dumping'
  | 'closing_bin'
  | 'removed'
  | 'undo_open'
  | 'undo_rise'
  | 'undo_reconstruct'
  | 'undo_exit'

export interface ShredderDocumentSnapshot {
  displayName: string
  displaySize: string
  categoryLabel: string
  docBadgeLabel: string
  isPdfDoc: boolean
  isBrandMode: boolean
  isLogoMode: boolean
  previewImgSrc: string | null
  pageCount: number | null
}

interface BRGCertificateShredderTheaterProps {
  phase: ShredderPhase
  snapshot: ShredderDocumentSnapshot
}

const STRIP_COUNT = 10
const SHEET_LEFT = 12
const SHEET_TOP = 76
const SHEET_WIDTH = 136
const SHEET_HEIGHT = 176
const STRIP_WIDTH = SHEET_WIDTH / STRIP_COUNT

// Trimmer throat is at x = 148 (right edge of initial sheet); exit is ~184; dustbin center is ~268.
const STRIP_CONFIG = Array.from({ length: STRIP_COUNT }, (_, i) => {
  const baseLeft = SHEET_LEFT + i * STRIP_WIDTH
  const centerOffset = i - (STRIP_COUNT - 1) / 2
  const emergeX = 180 + i * 2.2 - baseLeft
  const binX = 262 + centerOffset * 2.1 - baseLeft

  return {
    index: i,
    baseLeft,
    emergeX,
    binX,
    stagger: i * 0.042,
    reverseStagger: (STRIP_COUNT - 1 - i) * 0.038,
    arcLift: -30 - (i % 3) * 12 - Math.abs(centerOffset) * 2.2,
    midTilt: centerOffset * 4.4 + (i % 2 === 0 ? 6 : -5),
    dropDepth: 94 + (i % 4) * 6,
    flutterSkew: (i % 2 === 0 ? 1 : -1) * 3.4,
  }
})

export function CertificateSheetFace({
  snapshot,
  compact = false,
}: {
  snapshot: ShredderDocumentSnapshot
  compact?: boolean
}) {
  return (
    <div className={`brg-physical-sheet${compact ? ' is-shredder-scale' : ''}`}>
      <div className="brg-sheet-head">
        <span className="brg-sheet-brand">BOARDRANK GLOBAL</span>
        <span className={`brg-sheet-type-pill ${snapshot.isPdfDoc ? 'is-pdf' : 'is-img'}`}>
          {snapshot.docBadgeLabel}
        </span>
      </div>

      <div className="brg-sheet-preview-box">
        {snapshot.previewImgSrc ? (
          <img
            src={snapshot.previewImgSrc}
            alt={`Preview of ${snapshot.displayName}`}
            className={`brg-sheet-preview-img${snapshot.isLogoMode ? ' is-contain' : ''}`}
            draggable={false}
          />
        ) : (
          <div className="brg-sheet-fallback">
            <div>
              <div style={{ fontSize: compact ? 7.5 : 9, fontWeight: 700, color: '#123F33', marginBottom: 4 }}>
                {snapshot.categoryLabel.toUpperCase()}
              </div>
              <div
                style={{
                  fontSize: compact ? 7 : 8.5,
                  color: '#62645F',
                  marginBottom: compact ? 6 : 10,
                  overflowWrap: 'anywhere',
                }}
              >
                {snapshot.displayName}
              </div>
              <div className="brg-sheet-fallback-lines">
                <span style={{ width: '92%' }} />
                <span style={{ width: '78%' }} />
                <span style={{ width: '86%' }} />
                <span style={{ width: '64%' }} />
              </div>
            </div>
            <div className="brg-sheet-seal">{snapshot.docBadgeLabel}</div>
          </div>
        )}
      </div>

      <div className="brg-sheet-footer">
        <span className="brg-sheet-footer-name" title={snapshot.displayName}>
          {snapshot.displayName}
        </span>
        <span>
          {snapshot.displaySize}
          {snapshot.pageCount ? ` • ${snapshot.pageCount}p` : ''}
        </span>
      </div>
    </div>
  )
}

export function BRGCertificateShredderTheater({
  phase,
  snapshot,
}: BRGCertificateShredderTheaterProps) {
  const prefersReducedMotion = useReducedMotion()

  const isTrimmerVisible =
    phase === 'entering' ||
    phase === 'cutting' ||
    phase === 'dumping' ||
    phase === 'closing_bin' ||
    phase === 'undo_open' ||
    phase === 'undo_rise' ||
    phase === 'undo_reconstruct'

  const isRollerForward = phase === 'cutting' || phase === 'dumping'
  const isRollerReverse = phase === 'undo_rise' || phase === 'undo_reconstruct'

  const isBinVisible = phase !== 'entering'
  const isBinOpen =
    phase === 'cutting' ||
    phase === 'dumping' ||
    phase === 'undo_open' ||
    phase === 'undo_rise'

  const statusText = useMemo(() => {
    switch (phase) {
      case 'entering':
        return 'ALIGNING BRG ROTARY TRIMMER'
      case 'cutting':
        return 'SLICING CERTIFICATE INTO ARCHIVAL STRIPS'
      case 'dumping':
        return 'TRANSFERRING STRIPS TO DISPOSAL BIN'
      case 'closing_bin':
        return 'SEALING DISPOSAL BIN • RECORD PRESERVED'
      case 'removed':
        return 'DOCUMENT REMOVED • RECOVERY SLOT READY'
      case 'undo_open':
        return 'OPENING DISPOSAL BIN FOR RESTORATION'
      case 'undo_rise':
        return 'RETRIEVING ORIGINAL STRIPS FROM BIN'
      case 'undo_reconstruct':
        return 'REVERSING ROLLERS • RECONSTRUCTING DOCUMENT'
      case 'undo_exit':
        return 'RESTORING ORIGINAL FILE TO BRG VAULT'
    }
  }, [phase])

  if (prefersReducedMotion) {
    return (
      <div className="brg-shredder-stage is-reduced" aria-live="polite">
        {phase === 'removed' ? (
          <div className="brg-empty-slot-placeholder is-visible">
            <div className="brg-empty-slot-icon" aria-hidden="true">
              <RestedDustbinIcon />
            </div>
            <span className="brg-empty-slot-kicker">BRG VAULT SLOT</span>
            <div className="brg-empty-slot-title">No Active Document</div>
            <div className="brg-empty-slot-sub">Original file safely preserved for recovery</div>
          </div>
        ) : (
          <div className="brg-reduced-sheet-wrap">
            <CertificateSheetFace snapshot={snapshot} compact />
          </div>
        )}
        <div className="brg-shredder-telemetry">
          <span className={`brg-shredder-led${phase === 'removed' ? ' is-warn' : ' is-active'}`} />
          <span>{statusText}</span>
        </div>
      </div>
    )
  }

  return (
    <div className="brg-shredder-stage" aria-live="polite">
      <div className="brg-shredder-scene">
        {/* Subtle desk surface shadow & guide rail */}
        <div className="brg-shredder-desk-rail" aria-hidden="true" />

        {/* Empty Document Slot Placeholder (revealed in removed state) */}
        <motion.div
          className="brg-empty-slot-placeholder"
          initial={false}
          animate={{
            opacity: phase === 'removed' ? 1 : 0,
            scale: phase === 'removed' ? 1 : 0.94,
          }}
          transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
          aria-hidden={phase !== 'removed'}
        >
          <div className="brg-empty-slot-corner is-tl" />
          <div className="brg-empty-slot-corner is-tr" />
          <div className="brg-empty-slot-corner is-bl" />
          <div className="brg-empty-slot-corner is-br" />
          <span className="brg-empty-slot-kicker">BRG VAULT SLOT</span>
          <div className="brg-empty-slot-title">No Active Document</div>
          <div className="brg-empty-slot-sub">Original record held in recoverable bin</div>
        </motion.div>

        {/* Left-side Intact Document Preview feeding straight into trimmer throat (x=148) */}
        <div className="brg-shredder-feed-zone" aria-hidden="true">
          <motion.div
            className="brg-shredder-intact-clip"
            initial={false}
            animate={
              phase === 'entering'
                ? { x: 0, opacity: 1, clipPath: 'inset(0 0% 0 0)' }
                : phase === 'cutting'
                  ? { x: SHEET_WIDTH, opacity: 1, clipPath: 'inset(0 100% 0 0)' }
                  : phase === 'dumping' ||
                      phase === 'closing_bin' ||
                      phase === 'removed' ||
                      phase === 'undo_open' ||
                      phase === 'undo_rise'
                    ? { x: SHEET_WIDTH, opacity: 0, clipPath: 'inset(0 100% 0 0)' }
                    : phase === 'undo_reconstruct'
                      ? { x: 0, opacity: 1, clipPath: 'inset(0 0% 0 0)' }
                      : { x: 0, opacity: 1, clipPath: 'inset(0 0% 0 0)' }
            }
            transition={{
              duration: phase === 'cutting' ? 0.95 : phase === 'undo_reconstruct' ? 0.72 : 0.36,
              delay: phase === 'undo_reconstruct' ? 0.14 : 0,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            <CertificateSheetFace snapshot={snapshot} compact />
          </motion.div>
        </div>

        {/* Physical Strips Layer (10 vertical slices of the actual certificate) */}
        <div className="brg-shredder-strips-layer" aria-hidden="true">
          {STRIP_CONFIG.map((strip) => {
            const isActiveFlight =
              phase === 'cutting' ||
              phase === 'dumping' ||
              phase === 'undo_rise' ||
              phase === 'undo_reconstruct'

            let targetAnimate: Record<string, any> = {
              x: 0,
              y: 0,
              rotateZ: 0,
              rotateY: 0,
              skewY: 0,
              scale: 1,
              opacity: 0,
            }

            let transitionConfig: Record<string, any> = {
              duration: 0.32,
              ease: [0.22, 1, 0.36, 1],
            }

            if (phase === 'cutting') {
              targetAnimate = {
                x: strip.emergeX,
                y: -6 + (strip.index % 2 === 0 ? -4 : 5),
                rotateZ: strip.midTilt * 0.4,
                rotateY: (strip.index % 2 === 0 ? 1 : -1) * 14,
                skewY: strip.flutterSkew,
                scale: 0.94,
                opacity: [0, 1, 1],
              }
              transitionConfig = {
                duration: 0.72,
                delay: 0.14 + strip.stagger,
                ease: [0.22, 1, 0.36, 1],
              }
            } else if (phase === 'dumping') {
              targetAnimate = {
                x: [strip.emergeX, (strip.emergeX + strip.binX) * 0.52, strip.binX],
                y: [-6, strip.arcLift, strip.dropDepth],
                rotateZ: [strip.midTilt * 0.4, strip.midTilt, strip.midTilt * 1.45],
                rotateY: [10, -18, 12],
                skewY: [strip.flutterSkew, -strip.flutterSkew, 0],
                scale: [0.94, 0.84, 0.48],
                opacity: [1, 1, 0],
              }
              transitionConfig = {
                duration: 0.76,
                delay: strip.stagger * 0.8,
                times: [0, 0.46, 1],
                ease: [0.24, 0.84, 0.36, 1],
              }
            } else if (phase === 'closing_bin' || phase === 'removed') {
              targetAnimate = {
                x: strip.binX,
                y: strip.dropDepth,
                scale: 0.45,
                opacity: 0,
              }
              transitionConfig = { duration: 0.18 }
            } else if (phase === 'undo_open') {
              targetAnimate = {
                x: strip.binX,
                y: strip.dropDepth,
                rotateZ: strip.midTilt,
                scale: 0.48,
                opacity: 0,
              }
              transitionConfig = { duration: 0.16 }
            } else if (phase === 'undo_rise') {
              targetAnimate = {
                x: [strip.binX, (strip.binX + strip.emergeX) * 0.5, strip.emergeX],
                y: [strip.dropDepth, strip.arcLift - 6, -4],
                rotateZ: [strip.midTilt, strip.midTilt * 0.4, strip.midTilt * 0.16],
                rotateY: [14, -12, 4],
                skewY: [-strip.flutterSkew, strip.flutterSkew * 0.5, 0],
                scale: [0.48, 0.86, 0.96],
                opacity: [0, 1, 1],
              }
              transitionConfig = {
                duration: 0.76,
                delay: strip.reverseStagger * 0.8,
                times: [0, 0.46, 1],
                ease: [0.22, 1, 0.36, 1],
              }
            } else if (phase === 'undo_reconstruct') {
              targetAnimate = {
                x: 0,
                y: 0,
                rotateZ: 0,
                rotateY: 0,
                skewY: 0,
                scale: 1,
                opacity: [1, 1, 0],
              }
              transitionConfig = {
                duration: 0.72,
                delay: strip.reverseStagger * 0.38,
                times: [0, 0.78, 1],
                ease: [0.22, 1, 0.36, 1],
              }
            }

            return (
              <motion.div
                key={strip.index}
                className={`brg-paper-strip${isActiveFlight ? ' has-motion-trail' : ''}`}
                style={{
                  left: strip.baseLeft,
                  top: SHEET_TOP,
                  width: STRIP_WIDTH + 0.6,
                  height: SHEET_HEIGHT,
                }}
                initial={false}
                animate={targetAnimate}
                transition={transitionConfig}
              >
                <div
                  className="brg-paper-strip-inner"
                  style={{
                    width: SHEET_WIDTH,
                    height: SHEET_HEIGHT,
                    transform: `translateX(${-strip.index * STRIP_WIDTH}px)`,
                  }}
                >
                  <CertificateSheetFace snapshot={snapshot} compact />
                </div>
                <div className="brg-paper-strip-edge" />
              </motion.div>
            )
          })}
        </div>

        {/* BRG Metallic & Forest-Green Rotary Paper Trimmer Machine */}
        <motion.div
          className="brg-trimmer-machine"
          initial={{ x: -120, y: -64, opacity: 0, scale: 0.92 }}
          animate={
            isTrimmerVisible
              ? {
                  x: 0,
                  y: phase === 'cutting' || phase === 'undo_reconstruct' ? [0, -1, 0.8, 0] : 0,
                  opacity: 1,
                  scale: 1,
                }
              : { x: -126, y: -66, opacity: 0, scale: 0.92 }
          }
          transition={{
            duration: isTrimmerVisible ? 0.5 : 0.44,
            y:
              phase === 'cutting' || phase === 'undo_reconstruct'
                ? { duration: 0.22, repeat: Infinity, ease: 'easeInOut' }
                : { duration: 0.5, ease: [0.22, 1, 0.36, 1] },
            ease: [0.22, 1, 0.36, 1],
          }}
          aria-hidden="true"
        >
          <div className="brg-trimmer-cap-top">
            <span className="brg-trimmer-brand">BRG // TRIM-01</span>
            <span
              className={`brg-trimmer-status-led${
                isRollerForward ? ' is-cutting' : isRollerReverse ? ' is-reversing' : ''
              }`}
            />
          </div>

          <div className="brg-trimmer-chassis">
            <div className="brg-trimmer-slot-left" />
            <div className="brg-trimmer-slot-right" />

            <div className="brg-trimmer-roller-window">
              <motion.div
                className="brg-trimmer-roller is-upper"
                animate={
                  isRollerForward
                    ? { rotate: 360 }
                    : isRollerReverse
                      ? { rotate: -360 }
                      : { rotate: 0 }
                }
                transition={
                  isRollerForward || isRollerReverse
                    ? { duration: 0.55, repeat: Infinity, ease: 'linear' }
                    : { duration: 0.25 }
                }
              >
                <MetallicCutterRoller />
              </motion.div>

              <div className="brg-trimmer-blade-gap">
                <span
                  className={`brg-trimmer-direction-arrow${
                    isRollerForward ? ' is-forward' : isRollerReverse ? ' is-reverse' : ''
                  }`}
                >
                  {isRollerReverse ? '◀ REV' : 'CUT ▶'}
                </span>
              </div>

              <motion.div
                className="brg-trimmer-roller is-lower"
                animate={
                  isRollerForward
                    ? { rotate: -360 }
                    : isRollerReverse
                      ? { rotate: 360 }
                      : { rotate: 0 }
                }
                transition={
                  isRollerForward || isRollerReverse
                    ? { duration: 0.55, repeat: Infinity, ease: 'linear' }
                    : { duration: 0.25 }
                }
              >
                <MetallicCutterRoller />
              </motion.div>
            </div>

            <div className="brg-trimmer-terracotta-bar" />
          </div>

          <div className="brg-trimmer-cap-bottom">
            <span>ROTARY STEEL CUTTER</span>
          </div>
        </motion.div>

        {/* Physical Right-Side Dustbin with Articulated Hinged Lid & Inner Cavity */}
        <motion.div
          className={`brg-dustbin-assembly${phase === 'removed' ? ' is-resting' : ''}`}
          initial={{ x: 56, opacity: 0, scale: 0.92 }}
          animate={
            phase === 'undo_exit'
              ? { x: 64, opacity: 0, scale: 0.9 }
              : isBinVisible
                ? {
                    x: phase === 'removed' ? -4 : 0,
                    y: phase === 'removed' ? 6 : 0,
                    opacity: 1,
                    scale: phase === 'removed' ? 0.88 : 1,
                  }
                : { x: 56, opacity: 0 }
          }
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          aria-hidden="true"
        >
          <div className="brg-dustbin-cavity" />

          <motion.div
            className="brg-dustbin-lid"
            initial={false}
            animate={{
              rotateZ: isBinOpen ? 62 : 0,
              y: isBinOpen ? -6 : 0,
            }}
            transition={{
              type: 'spring',
              stiffness: 260,
              damping: 22,
            }}
          >
            <div className="brg-dustbin-lid-handle" />
            <div className="brg-dustbin-lid-rim" />
          </motion.div>

          <div className="brg-dustbin-body">
            <div className="brg-dustbin-collar" />
            <div className="brg-dustbin-crest">
              <span>BRG</span>
              <small>DISPOSAL</small>
            </div>
            <div className="brg-dustbin-ribs">
              <span />
              <span />
              <span />
            </div>
            <div className="brg-dustbin-base" />
          </div>
        </motion.div>
      </div>

      {/* Bottom Telemetry Strip */}
      <div className="brg-shredder-telemetry">
        <span
          className={`brg-shredder-led${
            phase === 'removed'
              ? ' is-warn'
              : isRollerReverse || phase === 'undo_open' || phase === 'undo_exit'
                ? ' is-restore'
                : ' is-active'
          }`}
        />
        <span>{statusText}</span>
      </div>
    </div>
  )
}

function MetallicCutterRoller() {
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="brg-steel-grad" x1="0" y1="0" x2="34" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F5F7F6" />
          <stop offset="45%" stopColor="#B8C0BC" />
          <stop offset="100%" stopColor="#5C6662" />
        </linearGradient>
      </defs>
      <circle cx="17" cy="17" r="14.5" fill="url(#brg-steel-grad)" stroke="#3D4642" strokeWidth="1.2" />
      <circle cx="17" cy="17" r="10.2" fill="none" stroke="#4D5753" strokeWidth="1" strokeDasharray="3 2.5" />
      <path
        d="M17 2.5V31.5M2.5 17H31.5M6.7 6.7L27.3 27.3M27.3 6.7L6.7 27.3"
        stroke="#46504C"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      <circle cx="17" cy="17" r="5" fill="#123F33" stroke="#E5DDD0" strokeWidth="1.2" />
      <circle cx="17" cy="17" r="1.8" fill="#CA8B70" />
    </svg>
  )
}

function RestedDustbinIcon() {
  return (
    <svg width="28" height="32" viewBox="0 0 28 32" fill="none" aria-hidden="true">
      <rect x="9" y="2" width="10" height="2.6" rx="1.2" fill="#8C9691" />
      <rect x="4" y="4.8" width="20" height="3.2" rx="1.4" fill="#123F33" stroke="#C5CCC8" strokeWidth="0.9" />
      <path
        d="M5.5 8.5H22.5L20.8 28.5C20.7 29.4 19.9 30 19 30H9C8.1 30 7.3 29.4 7.2 28.5L5.5 8.5Z"
        fill="#0E2C23"
        stroke="#1E4B3E"
        strokeWidth="1"
      />
      <path
        d="M10.5 12.5V25.5M14 12.5V25.5M17.5 12.5V25.5"
        stroke="#80A494"
        strokeWidth="1.1"
        strokeLinecap="round"
        opacity="0.7"
      />
    </svg>
  )
}
