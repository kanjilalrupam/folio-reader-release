import { useEffect, useRef, useState } from 'react'
import { READER_THEMES, type ReaderTheme } from '../../types'

export type FlipDirection = 'next' | 'prev'

export interface FlipState {
  dir: FlipDirection
  snapshotUrl?: string | null
}

interface BookFlipOverlayProps {
  theme: ReaderTheme
  enabled: boolean
  isSpread: boolean
  flipMeta: FlipState | null
  subscribeProgress: (fn: (p: number, dir: FlipDirection) => void) => () => void
  onCornerClick?: (dir: FlipDirection) => void
  onEdgeDragStart?: (dir: FlipDirection, clientX: number) => void
  snapshotFilter?: string
}

function getPaperShades(theme: ReaderTheme) {
  const palette = READER_THEMES[theme]
  const isDark = theme === 'dark' || theme === 'oled'
  return {
    isDark,
    front: palette.bg,
    back:
      theme === 'sepia'
        ? '#ece0c9'
        : theme === 'light'
          ? '#f4f1ea'
          : theme === 'dark'
            ? '#24221e'
            : '#0c0c0b',
    edgeLine: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(72,48,22,0.2)',
    edgeRim: isDark ? 'rgba(255,255,255,0.18)' : 'rgba(255,252,245,0.9)',
    bleedLine: isDark ? 'rgba(235,228,215,0.06)' : 'rgba(55,40,22,0.065)',
    bleedTitle: isDark ? 'rgba(235,228,215,0.09)' : 'rgba(55,40,22,0.095)',
    shadowPeak: isDark ? 0.68 : 0.42,
    spineShadow: isDark ? 'rgba(0,0,0,0.58)' : 'rgba(55,36,16,0.2)',
    spineHighlight: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.6)',
    sheen: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.85)',
    curlCornerBg: isDark
      ? 'linear-gradient(225deg, #332f29 0%, #1c1b18 48%, rgba(0,0,0,0.5) 52%, transparent 54%)'
      : 'linear-gradient(225deg, #fffdf9 0%, #ede2cc 46%, rgba(80,55,25,0.26) 52%, transparent 54%)',
    curlCornerBgLeft: isDark
      ? 'linear-gradient(135deg, #332f29 0%, #1c1b18 48%, rgba(0,0,0,0.5) 52%, transparent 54%)'
      : 'linear-gradient(135deg, #fffdf9 0%, #ede2cc 46%, rgba(80,55,25,0.26) 52%, transparent 54%)',
  }
}

/**
 * Renders subtle, authentic faint ink bleed-through lines on the paper leaf
 * (like a real printed page turning in light — never looks like a flat blank rectangle).
 */
function PaperPrintTexture({
  bleedLine,
  bleedTitle,
  mirrored = false,
}: {
  bleedLine: string
  bleedTitle: string
  mirrored?: boolean
}) {
  const widths = [
    92, 86, 95, 78, 91, 88, 94, 62,
    90, 93, 84, 89, 96, 72, 92, 87,
    85, 94, 66,
  ]
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none flex h-full w-full flex-col justify-center gap-3.5 px-[12%] py-[14%]"
      style={{
        transform: mirrored ? 'scaleX(-1)' : undefined,
        opacity: 0.9,
      }}
    >
      <div
        className="mb-3 h-3.5 w-2/5 rounded-sm"
        style={{ backgroundColor: bleedTitle, filter: 'blur(0.6px)' }}
      />
      {widths.map((w, i) => (
        <div
          key={i}
          className={`h-2 rounded-sm ${i === 7 ? 'mb-3' : ''}`}
          style={{
            width: `${w}%`,
            backgroundColor: bleedLine,
            filter: 'blur(0.5px)',
          }}
        />
      ))}
    </div>
  )
}

export function BookFlipOverlay({
  theme,
  enabled,
  isSpread,
  flipMeta,
  subscribeProgress,
  onCornerClick,
  onEdgeDragStart,
  snapshotFilter,
}: BookFlipOverlayProps) {
  const shades = getPaperShades(theme)
  const [hoverSide, setHoverSide] = useState<FlipDirection | null>(null)

  const leafRef = useRef<HTMLDivElement | null>(null)
  const underShadowRef = useRef<HTMLDivElement | null>(null)
  const oppositeShadowRef = useRef<HTMLDivElement | null>(null)
  const frontSheenRef = useRef<HTMLDivElement | null>(null)
  const backSheenRef = useRef<HTMLDivElement | null>(null)

  // Imperatively update 3D transforms inside rAF at 60/120fps — ZERO React re-renders per frame!
  useEffect(() => {
    if (!flipMeta || !enabled) return

    return subscribeProgress((rawP, dir) => {
      const leaf = leafRef.current
      if (!leaf) return

      const p = Math.min(1, Math.max(0, rawP))
      const arc = Math.sin(p * Math.PI) // 0 -> 1 -> 0 peak at mid-turn
      const shadowAlpha = arc * shades.shadowPeak
      const isNext = dir === 'next'

      if (isSpread) {
        // True open-book spine flip (0 -> -180deg or 0 -> +180deg)
        const angle = isNext ? -p * 180 : p * 180
        // Slight vertical lift & diagonal corner-lead tilt as the sheet arches through the air
        const liftScale = 1 + arc * 0.032
        const cornerTilt = (isNext ? -1 : 1) * arc * 1.8

        leaf.style.transform = `translateZ(${arc * 18}px) rotateY(${angle}deg) rotateZ(${cornerTilt}deg) scale(${liftScale})`
        leaf.style.boxShadow = isNext
          ? `${-28 * arc}px ${6 * arc}px ${48 * arc}px rgba(0,0,0,${shadowAlpha})`
          : `${28 * arc}px ${6 * arc}px ${48 * arc}px rgba(0,0,0,${shadowAlpha})`
        leaf.style.opacity = p > 0.94 ? String(Math.max(0, (1 - p) / 0.06)) : '1'

        if (underShadowRef.current) {
          underShadowRef.current.style.background = isNext
            ? `linear-gradient(to right, rgba(0,0,0,${shadowAlpha * 1.05}) 0%, rgba(0,0,0,${shadowAlpha * 0.35}) ${Math.max(12, (1 - p) * 70)}%, transparent 100%)`
            : `linear-gradient(to left, rgba(0,0,0,${shadowAlpha * 1.05}) 0%, rgba(0,0,0,${shadowAlpha * 0.35}) ${Math.max(12, (1 - p) * 70)}%, transparent 100%)`
        }

        if (oppositeShadowRef.current) {
          oppositeShadowRef.current.style.background = isNext
            ? `linear-gradient(to left, rgba(0,0,0,${shadowAlpha * 0.9}) 0%, rgba(0,0,0,${shadowAlpha * 0.25}) ${Math.max(10, p * 65)}%, transparent 100%)`
            : `linear-gradient(to right, rgba(0,0,0,${shadowAlpha * 0.9}) 0%, rgba(0,0,0,${shadowAlpha * 0.25}) ${Math.max(10, p * 65)}%, transparent 100%)`
        }

        const sheenPos = Math.round(18 + p * 64)
        if (frontSheenRef.current) {
          frontSheenRef.current.style.background = isNext
            ? `linear-gradient(to right, rgba(0,0,0,${arc * 0.22}) 0%, transparent ${Math.max(8, sheenPos - 26)}%, ${shades.sheen} ${sheenPos}%, rgba(0,0,0,${arc * 0.14}) ${Math.min(100, sheenPos + 22)}%, rgba(0,0,0,${arc * 0.08}) 100%)`
            : `linear-gradient(to left, rgba(0,0,0,${arc * 0.22}) 0%, transparent ${Math.max(8, sheenPos - 26)}%, ${shades.sheen} ${sheenPos}%, rgba(0,0,0,${arc * 0.14}) ${Math.min(100, sheenPos + 22)}%, rgba(0,0,0,${arc * 0.08}) 100%)`
        }
        if (backSheenRef.current) {
          backSheenRef.current.style.background = isNext
            ? `linear-gradient(to left, rgba(0,0,0,${arc * 0.26}) 0%, rgba(0,0,0,0.03) 35%, ${shades.sheen} ${100 - sheenPos}%, rgba(0,0,0,${arc * 0.1}) 100%)`
            : `linear-gradient(to right, rgba(0,0,0,${arc * 0.26}) 0%, rgba(0,0,0,0.03) 35%, ${shades.sheen} ${100 - sheenPos}%, rgba(0,0,0,${arc * 0.1}) 100%)`
        }
      } else {
        // Single-page mode (phones, portrait tablets, narrow laptop windows)
        // Full majestic sweep across the left spine hinge with corner-lead tilt & travelling shadow!
        const angle = isNext ? -p * 168 : -(1 - p) * 168
        const liftScale = 1 + arc * 0.04
        const cornerTilt = -arc * 2.2
        const edgeX = isNext ? (1 - p) * 100 : p * 100

        // Only fade gently right at the very end so the whole page sweep stays unmistakably visible
        const opacity = isNext
          ? p > 0.88
            ? Math.max(0, (1 - p) / 0.12)
            : 1
          : p < 0.12
            ? Math.max(0, p / 0.12)
            : 1

        leaf.style.transform = `translateZ(${arc * 24}px) rotateY(${angle}deg) rotateZ(${cornerTilt}deg) scale(${liftScale})`
        leaf.style.opacity = String(opacity)
        leaf.style.boxShadow = `${24 * arc}px ${8 * arc}px ${56 * arc}px rgba(0,0,0,${shadowAlpha * 1.25})`

        // Travelling shadow falling across the newly revealed page underneath
        if (underShadowRef.current) {
          underShadowRef.current.style.background = `linear-gradient(to right, rgba(0,0,0,${shadowAlpha * 1.1}) 0%, rgba(0,0,0,${shadowAlpha * 0.42}) ${Math.max(10, edgeX * 0.8)}%, rgba(0,0,0,${shadowAlpha * 0.08}) ${Math.min(100, edgeX + 18)}%, transparent 100%)`
        }

        // Dynamic bending curve sheen sweeping across the paper face
        const sheenPos = Math.round(15 + (isNext ? p : 1 - p) * 65)
        if (frontSheenRef.current) {
          frontSheenRef.current.style.background = `linear-gradient(to right, rgba(0,0,0,${arc * 0.28}) 0%, transparent ${Math.max(8, sheenPos - 28)}%, ${shades.sheen} ${sheenPos}%, rgba(0,0,0,${arc * 0.18}) ${Math.min(100, sheenPos + 18)}%, rgba(0,0,0,${arc * 0.1}) 100%)`
        }
        if (backSheenRef.current) {
          backSheenRef.current.style.background = `linear-gradient(to left, rgba(0,0,0,${arc * 0.3}) 0%, transparent 45%, ${shades.sheen} 78%, rgba(0,0,0,${arc * 0.12}) 100%)`
        }
      }
    })
  }, [flipMeta, enabled, isSpread, subscribeProgress, shades])

  return (
    <>
      {/* Physical book spine crease & layered paper-stack edges */}
      {enabled && (
        <div className="pointer-events-none fixed inset-0 z-10">
          {isSpread && (
            <div
              className="absolute bottom-0 left-1/2 top-0 w-16 -translate-x-1/2"
              style={{
                background: `linear-gradient(to right, transparent 0%, ${shades.spineShadow} 47%, ${shades.spineHighlight} 50%, ${shades.spineShadow} 53%, transparent 100%)`,
                opacity: 0.78,
              }}
            />
          )}

          <div
            className="absolute bottom-0 left-0 top-0 w-4 sm:w-6"
            style={{
              background: `linear-gradient(to right, ${shades.spineShadow}, transparent)`,
              borderLeft: `1px solid ${shades.edgeLine}`,
              opacity: 0.65,
            }}
          />
          <div
            className="absolute bottom-0 right-0 top-0 w-4 sm:w-6"
            style={{
              background: `linear-gradient(to left, ${shades.spineShadow}, transparent)`,
              borderRight: `1px solid ${shades.edgeLine}`,
              opacity: 0.65,
            }}
          />
        </div>
      )}

      {/* Subtle interactive edge drag & hover corner-curl handles (desktop) */}
      {enabled && onEdgeDragStart && (
        <>
          <div
            className="fixed bottom-14 left-0 top-14 z-20 hidden w-8 cursor-grab active:cursor-grabbing sm:block"
            title="Click or drag to previous page"
            onMouseEnter={() => setHoverSide('prev')}
            onMouseLeave={() => setHoverSide(null)}
            onMouseDown={(e) => {
              if (e.button !== 0) return
              onEdgeDragStart('prev', e.clientX)
            }}
            onClick={(e) => {
              e.stopPropagation()
              onCornerClick?.('prev')
            }}
          />
          <div
            className="fixed bottom-14 right-0 top-14 z-20 hidden w-8 cursor-grab active:cursor-grabbing sm:block"
            title="Click or drag to next page"
            onMouseEnter={() => setHoverSide('next')}
            onMouseLeave={() => setHoverSide(null)}
            onMouseDown={(e) => {
              if (e.button !== 0) return
              onEdgeDragStart('next', e.clientX)
            }}
            onClick={(e) => {
              e.stopPropagation()
              onCornerClick?.('next')
            }}
          />

          {/* Tactile bottom-right corner curl peek */}
          <div
            className="book-corner-curl pointer-events-none fixed bottom-14 right-0 z-20 hidden rounded-tl-md sm:block"
            style={{
              width: hoverSide === 'next' ? 62 : 20,
              height: hoverSide === 'next' ? 62 : 20,
              opacity: hoverSide === 'next' ? 0.98 : 0.3,
              background: shades.curlCornerBg,
              boxShadow:
                hoverSide === 'next'
                  ? '-8px -8px 22px rgba(0,0,0,0.28)'
                  : 'none',
            }}
          />
          {/* Tactile bottom-left corner curl peek */}
          <div
            className="book-corner-curl pointer-events-none fixed bottom-14 left-0 z-20 hidden rounded-tr-md sm:block"
            style={{
              width: hoverSide === 'prev' ? 62 : 20,
              height: hoverSide === 'prev' ? 62 : 20,
              opacity: hoverSide === 'prev' ? 0.98 : 0.3,
              background: shades.curlCornerBgLeft,
              boxShadow:
                hoverSide === 'prev'
                  ? '8px -8px 22px rgba(0,0,0,0.28)'
                  : 'none',
            }}
          />
        </>
      )}

      {/* Active 60/120fps 3D Turning Book Leaf */}
      {flipMeta && enabled && (
        <div
          className="book-stage pointer-events-none fixed inset-0 z-20 overflow-hidden"
          style={{ perspective: isSpread ? '2200px' : '1650px' }}
        >
          {/* Cast shadow on the receiving side (2-page spread) */}
          {isSpread && (
            <div
              ref={oppositeShadowRef}
              className="absolute bottom-0 top-0"
              style={{
                left: flipMeta.dir === 'next' ? '0%' : '50%',
                width: '50%',
              }}
            />
          )}

          {/* Cast shadow sweeping across the newly exposed page underneath */}
          <div
            ref={underShadowRef}
            className="absolute bottom-0 top-0"
            style={{
              left: isSpread ? (flipMeta.dir === 'next' ? '50%' : '0%') : '0%',
              width: isSpread ? '50%' : '100%',
            }}
          />

          {/* 3D Turning Paper Sheet */}
          <div
            ref={leafRef}
            className="book-leaf absolute bottom-0 top-0"
            style={{
              left: isSpread ? (flipMeta.dir === 'next' ? '50%' : '0%') : '0%',
              width: isSpread ? '50%' : '100%',
              transformOrigin: isSpread
                ? flipMeta.dir === 'next'
                  ? 'left center'
                  : 'right center'
                : 'left center',
            }}
          >
            {/* Front Face */}
            <div
              className="book-leaf-face absolute inset-0 overflow-hidden"
              style={{
                backgroundColor: shades.front,
                borderRight: `2px solid ${shades.edgeRim}`,
                borderLeft: isSpread && flipMeta.dir === 'next' ? `1px solid ${shades.edgeLine}` : undefined,
                boxShadow: `inset -3px 0 10px rgba(0,0,0,${shades.isDark ? 0.35 : 0.08})`,
              }}
            >
              {flipMeta.snapshotUrl ? (
                <div className="flex h-full w-full items-center justify-center p-4">
                  <img
                    src={flipMeta.snapshotUrl}
                    alt=""
                    className="max-h-full max-w-full object-contain"
                    style={{ filter: snapshotFilter }}
                    draggable={false}
                  />
                </div>
              ) : (
                <PaperPrintTexture
                  bleedLine={shades.bleedLine}
                  bleedTitle={shades.bleedTitle}
                />
              )}
              <div ref={frontSheenRef} className="pointer-events-none absolute inset-0" />
            </div>

            {/* Back Face (underside of the lifting sheet with faint reversed ink bleed) */}
            <div
              className="book-leaf-face book-leaf-back absolute inset-0 overflow-hidden"
              style={{
                backgroundColor: shades.back,
                borderLeft: `2px solid ${shades.edgeRim}`,
                borderRight: `1px solid ${shades.edgeLine}`,
                boxShadow: `inset 4px 0 14px rgba(0,0,0,${shades.isDark ? 0.4 : 0.1})`,
              }}
            >
              {flipMeta.snapshotUrl ? (
                <div className="flex h-full w-full items-center justify-center p-4 opacity-15 blur-[0.8px]" style={{ transform: 'scaleX(-1)' }}>
                  <img
                    src={flipMeta.snapshotUrl}
                    alt=""
                    className="max-h-full max-w-full object-contain"
                    style={{ filter: snapshotFilter }}
                    draggable={false}
                  />
                </div>
              ) : (
                <PaperPrintTexture
                  bleedLine={shades.bleedLine}
                  bleedTitle={shades.bleedTitle}
                  mirrored
                />
              )}
              <div ref={backSheenRef} className="pointer-events-none absolute inset-0" />
            </div>
          </div>
        </div>
      )}
    </>
  )
}
