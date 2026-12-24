// The disc in an album's cartridge. Its data surface shows how much you've
// played it (see the tiers in styles.css); the cover is printed in the middle.
import { useEffect, useRef } from 'react'
import { levels, onFrame } from '@/audio/engine'
import type { Palette } from '@/lib/palette'

export function Disc({ cover, spinning, className = '' }: { cover: string; spinning?: boolean; className?: string }) {
  return (
    <div className={`disc ${className}`} data-spinning={spinning || undefined} aria-hidden>
      <div className="platter">
        <div className="surface" />
        <img src={cover} alt="" draggable={false} />
      </div>
      <div className="shine" />
      <div className="hub" />
    </div>
  )
}

const BARS = 72

/** Spectrum bars standing around the playing disc. */
export function SpectrumRing({ palette }: { palette: Palette }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [a, b] = palette
  useEffect(() => {
    const canvas = ref.current!
    const c = canvas.getContext('2d')!
    const ro = new ResizeObserver(() => {
      canvas.width = canvas.height = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 1.5))
    })
    ro.observe(canvas)
    const stop = onFrame(() => {
      const s = canvas.width
      c.clearRect(0, 0, s, s)
      c.lineWidth = Math.max(1, s * 0.0085)
      for (let i = 0; i < BARS; i++) {
        // Mirrored left and right, bass at the bottom.
        const half = Math.min(i, BARS - i) / (BARS / 2)
        const v = levels.bands[Math.floor(half * 27)]
        const angle = Math.PI / 2 + (i / BARS) * Math.PI * 2
        const from = s * 0.395
        const to = from + s * (0.008 + v * 0.095)
        c.strokeStyle = v > 0.6 ? b : a
        c.globalAlpha = 0.45 + v * 0.55
        c.beginPath()
        c.moveTo(s / 2 + Math.cos(angle) * from, s / 2 + Math.sin(angle) * from)
        c.lineTo(s / 2 + Math.cos(angle) * to, s / 2 + Math.sin(angle) * to)
        c.stroke()
      }
    })
    return () => {
      stop()
      ro.disconnect()
    }
  }, [a, b])
  return <canvas ref={ref} className="ring" aria-hidden />
}
