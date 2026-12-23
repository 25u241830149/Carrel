import { useEffect, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../store'
import { IconClose, IconNotice } from './Icons'

function Message ({ id, text, tone, action }: { id: string; text: string; tone: 'info' | 'error'; action?: { label: string; onClick: () => void } }) {
  const dismiss = useStore((s) => s.dismissToast)
  const [hover, setHover] = useState(false)
  const [focused, setFocused] = useState(false)
  const error = tone === 'error'
  useEffect(() => {
    if (hover || focused) return
    const timer = window.setTimeout(() => dismiss(id), error ? 6000 : action ? 5200 : 2800)
    return () => window.clearTimeout(timer)
  }, [id, error, action, hover, focused, dismiss])

  return (
    <div
      className={`toast${error ? ' is-error' : ''}`}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    >
      <IconNotice error={error} size={17} />
      <span role={error ? 'alert' : 'status'}>{text}</span>
      {action ? (
        <button
          type="button"
          className="link toast-action"
          onClick={() => {
            action.onClick()
            dismiss(id)
          }}
        >
          {action.label}
        </button>
      ) : null}
      <button type="button" className="icon-btn" aria-label="关闭提示" title="关闭提示" onMouseDown={(e) => e.preventDefault()} onClick={() => dismiss(id)}>
        <IconClose size={14} />
      </button>
    </div>
  )
}

export function Toasts () {
  const toasts = useStore((s) => s.toasts)
  const visible = toasts.length > 0
  const [layer] = useState(() => {
    const el = document.createElement('div')
    el.className = 'toasts'
    el.popover = 'manual'
    return el
  })

  useLayoutEffect(() => {
    if (!visible) return

    // A modal makes everything outside it inert, including other top-layer
    // elements. Move the same portal host so message timers survive the move.
    const sync = () => {
      // Action dialogs are appended to the body in opening order.
      const host = document.activeElement?.closest('dialog:modal')
        ?? Array.from(document.querySelectorAll('dialog:modal')).at(-1)
        ?? document.body
      if (layer.parentElement !== host) host.appendChild(layer)
      if (!layer.matches(':popover-open')) layer.showPopover()

      // Keep both the bottom notice and an overlapping edit/recovery menu usable.
      layer.style.bottom = ''
      const box = layer.getBoundingClientRect()
      for (const menu of document.querySelectorAll<HTMLElement>('.popover:popover-open')) {
        const rect = menu.getBoundingClientRect()
        if (rect.left < box.right && rect.right > box.left && rect.bottom > box.top - 8) {
          layer.style.bottom = Math.max(26, Math.min(innerHeight - rect.top + 10, innerHeight - box.height - 10)) + 'px'
        }
      }
    }
    // A portal can unmount before its closing toggle reaches the document.
    const hosts = new MutationObserver(sync)
    hosts.observe(document.body, { childList: true })
    const resize = new ResizeObserver(sync)
    resize.observe(layer)
    const onToggle = (event: Event) => {
      if (event.target instanceof HTMLElement && event.target.matches('dialog, .popover')) sync()
    }
    document.addEventListener('toggle', onToggle, true)
    window.addEventListener('resize', sync)
    sync()
    return () => {
      hosts.disconnect()
      resize.disconnect()
      document.removeEventListener('toggle', onToggle, true)
      window.removeEventListener('resize', sync)
      layer.hidePopover()
      layer.remove()
    }
  }, [visible, layer])

  return createPortal(
    toasts.slice(0, 3).map((toast) => <Message key={toast.id} {...toast} />),
    layer
  )
}
