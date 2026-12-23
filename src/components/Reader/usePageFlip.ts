import { useCallback, useEffect, useRef, useState } from 'react'
import type { FlipDirection, FlipState } from './BookFlipOverlay'

interface UsePageFlipOptions {
  enabled: boolean
  isSpread: boolean
  onTurn: (dir: FlipDirection) => void
}

/**
 * Natural physical book-turn timing:
 * Slow enough to savor the lift, curve, and settle onto the stack (~780ms).
 */
const FLIP_DURATION_MS = 780
const SNAP_BACK_MS = 380
const COMMIT_PROGRESS = 0.16
const FLICK_VELOCITY = 0.42 // px / ms

/**
 * Custom paper-page ease curve:
 * Gentle lift off the page stack, smooth sweeping arc across the center,
 * soft cushioned settle onto the opposite side.
 */
function easePaperTurn(t: number): number {
  return t < 0.5
    ? 4 * t * t * t
    : 1 - Math.pow(-2 * t + 2, 3) / 2
}

export function usePageFlip({ enabled, isSpread, onTurn }: UsePageFlipOptions) {
  const [flipMeta, setFlipMeta] = useState<Pick<FlipState, 'dir' | 'snapshotUrl'> | null>(null)
  const progressRef = useRef(0)
  const progressListenersRef = useRef<Set<(p: number, dir: FlipDirection) => void>>(new Set())

  const rafRef = useRef<number | null>(null)
  const turningRef = useRef(false)
  const hasTurnedUnderlyingRef = useRef(false)
  const activeDirRef = useRef<FlipDirection>('next')

  const dragRef = useRef<{
    dir: FlipDirection
    startX: number
    lastX: number
    lastT: number
    vx: number
    moved: boolean
    snapshotUrl?: string | null
  } | null>(null)
  const suppressClickRef = useRef(false)

  const onTurnRef = useRef(onTurn)
  onTurnRef.current = onTurn
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled
  const isSpreadRef = useRef(isSpread)
  isSpreadRef.current = isSpread

  const subscribeProgress = useCallback((fn: (p: number, dir: FlipDirection) => void) => {
    progressListenersRef.current.add(fn)
    fn(progressRef.current, activeDirRef.current)
    return () => {
      progressListenersRef.current.delete(fn)
    }
  }, [])

  const emitProgress = useCallback((p: number, dir: FlipDirection) => {
    progressRef.current = p
    activeDirRef.current = dir
    for (const fn of progressListenersRef.current) {
      fn(p, dir)
    }
  }, [])

  const cancelRaf = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }

  useEffect(() => () => cancelRaf(), [])

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const animateProgress = useCallback(
    (
      dir: FlipDirection,
      from: number,
      to: number,
      durationMs: number,
      shouldTurnUnderlying: boolean,
      onDone?: () => void
    ) => {
      cancelRaf()
      const startTime = performance.now()

      const tick = (now: number) => {
        const rawT = Math.min(1, (now - startTime) / durationMs)
        const eased = easePaperTurn(rawT)
        const p = from + (to - from) * eased

        // Trigger the actual underlying EPUB/PDF page change once the leaf
        // has clearly lifted (~10% turned for forward/back) so the eye sees the page peel away.
        if (shouldTurnUnderlying && !hasTurnedUnderlyingRef.current && rawT >= 0.1) {
          hasTurnedUnderlyingRef.current = true
          onTurnRef.current(dir)
        }

        emitProgress(p, dir)

        if (rawT < 1) {
          rafRef.current = requestAnimationFrame(tick)
        } else {
          rafRef.current = null
          if (shouldTurnUnderlying && !hasTurnedUnderlyingRef.current) {
            hasTurnedUnderlyingRef.current = true
            onTurnRef.current(dir)
          }
          onDone?.()
        }
      }

      rafRef.current = requestAnimationFrame(tick)
    },
    [emitProgress]
  )

  const triggerFlip = useCallback(
    (dir: FlipDirection, snapshotUrl?: string | null) => {
      if (!enabledRef.current || prefersReducedMotion()) {
        onTurnRef.current(dir)
        return
      }
      if (turningRef.current) {
        // Finish immediately if user spams keys/clicks fast
        cancelRaf()
        if (!hasTurnedUnderlyingRef.current) onTurnRef.current(dir)
        turningRef.current = false
        setFlipMeta(null)
      }

      turningRef.current = true
      hasTurnedUnderlyingRef.current = false
      activeDirRef.current = dir

      // If we have a real outgoing PDF snapshot, swap immediately underneath!
      if (snapshotUrl) {
        hasTurnedUnderlyingRef.current = true
        onTurnRef.current(dir)
      }

      setFlipMeta({ dir, snapshotUrl })
      emitProgress(0, dir)

      // Wait one rAF so BookFlipOverlay mounts its DOM refs before the sweep starts
      requestAnimationFrame(() => {
        animateProgress(
          dir,
          0,
          1,
          FLIP_DURATION_MS,
          !snapshotUrl,
          () => {
            setFlipMeta(null)
            turningRef.current = false
          }
        )
      })
    },
    [animateProgress, emitProgress]
  )

  const startDrag = useCallback(
    (dir: FlipDirection, clientX: number, snapshotUrl?: string | null) => {
      if (!enabledRef.current || prefersReducedMotion()) return
      cancelRaf()
      turningRef.current = false
      hasTurnedUnderlyingRef.current = false
      dragRef.current = {
        dir,
        startX: clientX,
        lastX: clientX,
        lastT: performance.now(),
        vx: 0,
        moved: false,
        snapshotUrl,
      }
      suppressClickRef.current = false
    },
    []
  )

  const moveDrag = useCallback(
    (clientX: number) => {
      const drag = dragRef.current
      if (!drag) return
      const now = performance.now()
      const dt = Math.max(1, now - drag.lastT)
      drag.vx = (drag.lastX - clientX) / dt
      drag.lastX = clientX
      drag.lastT = now

      const rawDelta = drag.startX - clientX
      if (!drag.moved && Math.abs(rawDelta) > 6) {
        drag.moved = true
        const dir: FlipDirection = rawDelta >= 0 ? 'next' : 'prev'
        drag.dir = dir
        activeDirRef.current = dir
        setFlipMeta({ dir, snapshotUrl: drag.snapshotUrl })
      }
      if (!drag.moved) return

      const dir: FlipDirection = rawDelta >= 0 ? 'next' : 'prev'
      if (dir !== drag.dir) {
        drag.dir = dir
        activeDirRef.current = dir
        setFlipMeta({ dir, snapshotUrl: drag.snapshotUrl })
      }

      const span = isSpreadRef.current
        ? Math.max(240, window.innerWidth * 0.45)
        : Math.max(220, window.innerWidth * 0.72)
      const progress = Math.min(0.95, Math.max(0, Math.abs(rawDelta) / span))
      emitProgress(progress, dir)
    },
    [emitProgress]
  )

  const endDrag = useCallback(() => {
    const drag = dragRef.current
    if (!drag) return
    dragRef.current = null

    if (!drag.moved) return

    suppressClickRef.current = true
    window.setTimeout(() => {
      suppressClickRef.current = false
    }, 200)

    const rawDelta = drag.startX - drag.lastX
    const span = isSpreadRef.current
      ? Math.max(240, window.innerWidth * 0.45)
      : Math.max(220, window.innerWidth * 0.72)
    const progress = Math.min(0.95, Math.max(0, Math.abs(rawDelta) / span))
    const dir = drag.dir
    const flicked =
      (dir === 'next' && drag.vx > FLICK_VELOCITY) ||
      (dir === 'prev' && drag.vx < -FLICK_VELOCITY)

    const shouldCommit = progress >= COMMIT_PROGRESS || flicked
    turningRef.current = true
    hasTurnedUnderlyingRef.current = false

    if (shouldCommit) {
      if (drag.snapshotUrl) {
        hasTurnedUnderlyingRef.current = true
        onTurnRef.current(dir)
      }
      const remaining = Math.max(240, Math.round((1 - progress) * FLIP_DURATION_MS))
      animateProgress(dir, progress, 1, remaining, !drag.snapshotUrl, () => {
        setFlipMeta(null)
        turningRef.current = false
      })
    } else {
      const returnMs = Math.max(180, Math.round(progress * SNAP_BACK_MS))
      animateProgress(dir, progress, 0, returnMs, false, () => {
        setFlipMeta(null)
        turningRef.current = false
      })
    }
  }, [animateProgress])

  const consumeSuppressedClick = useCallback(() => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      return true
    }
    return false
  }, [])

  return {
    flipMeta,
    subscribeProgress,
    triggerFlip,
    startDrag,
    moveDrag,
    endDrag,
    consumeSuppressedClick,
  }
}
