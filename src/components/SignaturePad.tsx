import { useEffect, useRef, useState } from 'react'
import { Eraser } from 'lucide-react'

/**
 * Mouse/touch signature pad · draws on a canvas and reports the signature as
 * a PNG data URL via onChange. Empty string is emitted after Clear.
 */
export default function SignaturePad({
  label,
  value,
  onChange,
  height = 110,
}: {
  label: string
  value: string
  onChange: (dataUrl: string) => void
  height?: number
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const hasInk = useRef(false)
  const [empty, setEmpty] = useState(!value)

  // restore a saved signature (e.g. editing a draft)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !value) return
    const img = new Image()
    img.onload = () => {
      const ctx = canvas.getContext('2d')
      if (ctx) ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      hasInk.current = true
      setEmpty(false)
    }
    img.src = value
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pos = (e: React.PointerEvent) => {
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    }
  }

  const ctx2d = () => {
    const ctx = canvasRef.current?.getContext('2d')
    if (ctx) {
      ctx.strokeStyle = '#1c2434'
      ctx.lineWidth = 2.6
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
    }
    return ctx
  }

  const down = (e: React.PointerEvent) => {
    const ctx = ctx2d()
    if (!ctx) return
    drawing.current = true
    hasInk.current = true
    setEmpty(false)
    canvasRef.current?.setPointerCapture(e.pointerId)
    const { x, y } = pos(e)
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + 0.01, y + 0.01)
    ctx.stroke()
  }

  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return
    const ctx = ctx2d()
    if (!ctx) return
    const { x, y } = pos(e)
    ctx.lineTo(x, y)
    ctx.stroke()
  }

  const up = () => {
    if (!drawing.current) return
    drawing.current = false
    const canvas = canvasRef.current
    if (canvas && hasInk.current) onChange(canvas.toDataURL('image/png'))
  }

  const clear = () => {
    const canvas = canvasRef.current
    const ctx = ctx2d()
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height)
    hasInk.current = false
    setEmpty(true)
    onChange('')
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <div className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-muted">{label}</div>
        <button type="button" onClick={clear} className="flex items-center gap-1 text-[10.5px] text-muted hover:text-brick transition-colors">
          <Eraser size={11} /> Clear
        </button>
      </div>
      <div className="relative rounded-md border border-line bg-white overflow-hidden" style={{ height }}>
        <canvas
          ref={canvasRef}
          width={600}
          height={Math.round(height * 2)}
          className="absolute inset-0 w-full h-full cursor-crosshair touch-none"
          style={{ aspectRatio: 'auto' }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        />
        {/* signature guide line */}
        <div className="absolute left-4 right-4 bottom-6 border-b border-dashed border-line pointer-events-none" />
        {empty && (
          <div className="absolute inset-0 flex items-end justify-center pb-8 pointer-events-none">
            <span className="font-serif italic text-[15px] text-muted/60 select-none">Sign here</span>
          </div>
        )}
      </div>
    </div>
  )
}
