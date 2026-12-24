// The seek bar: the track's own shape, filled up to where you are.
import { useEffect, useRef, useState } from 'react'
import { levels, onFrame, position, seek } from '@/audio/engine'
import { POINTS, waveform } from '@/audio/waveform'
import type { Track } from '@/library'
import { time } from '@/lib/format'
import { useLite, useStore } from '@/store'

export function Waveform({ track, colours }: { track?: Track; colours: [string, string] }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const slider = useRef<HTMLInputElement>(null)
  const clock = useRef<HTMLSpanElement>(null)
  const dragging = useRef(false)
  const redraw = useRef(() => {})
  const [shape, setShape] = useState<Float32Array | null>(null)
  const playing = useStore((s) => s.playing)
  const lite = useLite()
  const [a, b] = colours

  useEffect(() => {
    let gone = false
    setShape(null)
    if (track) void waveform(track).then((s) => !gone && setShape(s))
    return () => void (gone = true)
  }, [track])

  useEffect(() => {
    const el = canvas.current!
    const c = el.getContext('2d')!
    const max = track?.duration || 1
    const draw = () => {
      const input = slider.current!
      if (!dragging.current) input.value = String(track ? position() : 0)
      const at = Number(input.value)
      const text = at < 1 ? '0:00' : time(at)
      if (clock.current!.textContent !== text) clock.current!.textContent = text
      const { width: w, height: h } = el
      c.clearRect(0, 0, w, h)
      // Fewer, thicker bars when there's less room.
      const count = Math.min(POINTS, Math.floor(w / (4 * scale)))
      const gap = w / count
      const done = (at / max) * count
      for (let i = 0; i < count; i++) {
        const v = shape ? shape[Math.floor((i / count) * POINTS)] : 0
        // Around the playhead, the bars jump with the music.
        const near = lite ? 0 : Math.max(0, 1 - Math.abs(i - done) / 7) * levels.bass
        const bar = Math.max(2 * scale, Math.min(h, h * (v * 0.78 + near * 0.35)))
        c.fillStyle = i < done ? (near > 0.35 ? b : a) : 'rgb(255 255 255 / 0.24)'
        c.fillRect(i * gap, (h - bar) / 2, gap * 0.62, bar)
      }
      c.fillStyle = '#fff'
      if (track) c.fillRect(Math.min(w - 2 * scale, done * gap), 0, 2 * scale, h)
    }
    const scale = Math.min(devicePixelRatio, 2)
    const ro = new ResizeObserver(() => {
      el.width = Math.max(1, el.clientWidth * scale)
      el.height = Math.max(1, el.clientHeight * scale)
      draw()
    })
    ro.observe(el)
    redraw.current = draw
    draw()
    // Paused, or in Lite, there's no need to draw every frame.
    let stop = () => {}
    if (playing && lite) {
      const t = setInterval(draw, 1000)
      stop = () => clearInterval(t)
    } else if (playing) stop = onFrame(draw)
    return () => {
      ro.disconnect()
      stop()
    }
  }, [track, shape, playing, lite, a, b])

  const commit = () => {
    if (!dragging.current) return
    dragging.current = false
    seek(Number(slider.current!.value))
    redraw.current()
  }

  return (
    <div className="seek">
      <span ref={clock}>0:00</span>
      <div className="wave">
        <canvas ref={canvas} aria-hidden />
        <input
          ref={slider}
          type="range"
          aria-label="Position"
          min={0}
          max={track?.duration || 1}
          step={0.1}
          defaultValue={0}
          disabled={!track}
          onInput={() => {
            dragging.current = true
            redraw.current()
          }}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
        />
      </div>
      <span>{track ? time(track.duration) : '0:00'}</span>
    </div>
  )
}
