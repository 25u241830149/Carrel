import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { IconClose, IconNotice } from './Icons'

function Message ({ id, text, tone }: { id: string; text: string; tone: 'info' | 'error' }) {
  const dismiss = useStore((s) => s.dismissToast)
  const [hover, setHover] = useState(false)
  const [focused, setFocused] = useState(false)
  const error = tone === 'error'
  useEffect(() => {
    if (hover || focused) return
    const timer = window.setTimeout(() => dismiss(id), error ? 6000 : 2800)
    return () => window.clearTimeout(timer)
  }, [id, error, hover, focused, dismiss])

  return (
    <div
      className={`toast${error ? ' is-error' : ''}`}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    >
      <IconNotice error={error} size={17} />
      <span role={error ? 'alert' : 'status'}>{text}</span>
      <button type="button" className="icon-btn" aria-label="关闭提示" title="关闭提示" onClick={() => dismiss(id)}>
        <IconClose size={14} />
      </button>
    </div>
  )
}

export function Toasts () {
  const toasts = useStore((s) => s.toasts)
  return (
    <div className="toasts">
      {toasts.slice(0, 3).map((toast) => <Message key={toast.id} {...toast} />)}
    </div>
  )
}
