import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import '../motion.css'

export function Popover ({ trigger, children, align = 'left', width = 240, dismissOnClick = false }: {
  trigger: (open: boolean) => ReactNode
  children: ReactNode
  align?: 'left' | 'right'
  width?: number
  /** Close after a click inside, except on inputs or elements marked data-keep-open. */
  dismissOnClick?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ style: CSSProperties; isUp: boolean } | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const restoreTriggerFocus = () => {
      const btn = triggerRef.current
      if (!btn || !btn.isConnected) return
      btn.focus({ preventScroll: true })
      requestAnimationFrame(() => {
        if (document.activeElement === document.body && btn.isConnected) {
          btn.focus({ preventScroll: true })
        }
      })
    }
    const onDown = (event: MouseEvent) => {
      const node = event.target as Node
      if (ref.current?.contains(node) || menuRef.current?.contains(node)) return
      setOpen(false)
      const target = event.target as HTMLElement | null
      const clickedFocusable = target?.closest('button, a[href], input, textarea, select, [tabindex]:not([tabindex="-1"])')
      if (!clickedFocusable) restoreTriggerFocus()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        restoreTriggerFocus()
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // Position in viewport via fixed portal so pane overflow:hidden never clips popovers.
  useLayoutEffect(() => {
    if (!open) {
      setPos(null)
      return
    }
    const updatePosition = () => {
      const wrap = ref.current
      const menu = menuRef.current
      if (!wrap || !menu) return
      const rect = wrap.getBoundingClientRect()
      const vw = window.innerWidth
      const vh = window.innerHeight
      const pad = 10
      const effectiveWidth = Math.min(width, Math.max(180, vw - pad * 2))
      const menuHeight = menu.offsetHeight || 260
      const spaceBelow = vh - rect.bottom
      const spaceAbove = rect.top
      const isUp = spaceBelow < menuHeight + 12 && spaceAbove > spaceBelow

      let left = align === 'right' ? rect.right - effectiveWidth : rect.left
      left = Math.max(pad, Math.min(vw - effectiveWidth - pad, left))

      const maxHeight = Math.min(440, Math.max(160, (isUp ? spaceAbove : spaceBelow) - 14))
      const style: CSSProperties = {
        width: effectiveWidth,
        left,
        maxHeight,
        ...(isUp
          ? { top: 'auto', bottom: Math.max(pad, vh - rect.top + 6) }
          : { top: Math.max(pad, rect.bottom + 6), bottom: 'auto' })
      }
      setPos({ style, isUp })
    }
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return
      updatePosition()
    }
    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open, align, width])

  return (
    <div className="popover-wrap" ref={ref}>
      <button
        ref={triggerRef}
        type="button"
        className="popover-trigger"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {trigger(open)}
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          className={`popover popover-portal popover-${align}${pos?.isUp ? ' is-up' : ''}`}
          style={pos ? pos.style : { width, visibility: 'hidden' }}
          role="menu"
          onClick={(event) => {
            if (!dismissOnClick) return
            const target = event.target as HTMLElement
            if (target.closest('input, textarea, [data-keep-open]')) return
            // Defer so the row's own click handler runs before the menu unmounts.
            setTimeout(() => setOpen(false), 0)
          }}
        >
          {children}
        </div>,
        document.body
      )}
    </div>
  )
}
