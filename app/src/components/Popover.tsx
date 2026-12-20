import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import '../motion.css'

export function Popover ({ trigger, triggerLabel, children, align = 'left', width = 240, dismissOnClick = false, className, onOpenChange }: {
  trigger: (open: boolean) => ReactNode
  triggerLabel?: string
  children: ReactNode
  align?: 'left' | 'right'
  width?: number
  /** Close after a click inside, except on inputs or elements marked data-keep-open. */
  dismissOnClick?: boolean
  className?: string
  onOpenChange?: (open: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const wasOpen = useRef(false)
  useEffect(() => {
    if (wasOpen.current === open) return
    wasOpen.current = open
    onOpenChange?.(open)
  }, [open, onOpenChange])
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
      if (node instanceof Element && node.closest('[data-popover-portal], .edit-menu')) return
      setOpen(false)
      const target = event.target as HTMLElement | null
      const clickedFocusable = target?.closest('button, a[href], input, textarea, select, [tabindex]:not([tabindex="-1"])')
      if (!clickedFocusable) restoreTriggerFocus()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || document.querySelector('dialog:modal, select:open')) return
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        restoreTriggerFocus()
        return
      }
      if (event.target !== triggerRef.current && !menuRef.current?.contains(event.target as Node)) return
      if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable]')) return
      if (event.key === 'Tab') {
        setOpen(false)
        restoreTriggerFocus()
        return
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
      const items = Array.from(menuRef.current!.querySelectorAll<HTMLButtonElement>('button:enabled'))
        .filter((item) => item.offsetWidth > 0)
      if (!items.length) return
      event.preventDefault()
      const current = items.indexOf(document.activeElement as HTMLButtonElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowDown' ? (current + 1) % items.length
        : current <= 0 ? items.length - 1 : current - 1
      items[next].focus()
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
      if (event.target instanceof Element && event.target.closest('[data-popover-portal]')) return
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
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onKeyDown={(event) => {
          if (open || !['ArrowDown', 'ArrowUp'].includes(event.key)) return
          event.preventDefault()
          setOpen(true)
          requestAnimationFrame(() => {
            const buttons = menuRef.current?.querySelectorAll<HTMLButtonElement>('button:enabled')
            if (buttons?.length) buttons[event.key === 'ArrowDown' ? 0 : buttons.length - 1].focus()
          })
        }}
        onClick={() => setOpen((value) => !value)}
      >
        {trigger(open)}
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          data-popover-portal="true"
          className={`popover popover-portal popover-${align}${pos?.isUp ? ' is-up' : ''}${className ? ` ${className}` : ''}`}
          style={pos ? pos.style : { width, visibility: 'hidden' }}
          role="menu"
          onClick={(event) => {
            if (!dismissOnClick) return
            const target = event.target as HTMLElement
            if (target.closest('input, textarea, [data-keep-open]')) return
            // A confirmation opened by this item should return to the persistent trigger.
            if (menuRef.current?.contains(document.activeElement)) triggerRef.current?.focus({ preventScroll: true })
            setOpen(false)
          }}
        >
          {children}
        </div>,
        document.body
      )}
    </div>
  )
}

export function PopoverSubmenu ({
  open,
  onOpen,
  onCancelClose,
  onScheduleClose,
  width = 248,
  trigger,
  children
}: {
  open: boolean
  onOpen: () => void
  onCancelClose: () => void
  onScheduleClose: () => void
  width?: number
  trigger: ReactNode
  children: ReactNode
}) {
  const rowRef = useRef<HTMLDivElement>(null)
  const subRef = useRef<HTMLDivElement>(null)
  const [style, setStyle] = useState<CSSProperties | null>(null)

  useLayoutEffect(() => {
    if (!open) {
      setStyle(null)
      return
    }
    const update = () => {
      const row = rowRef.current
      const sub = subRef.current
      if (!row || !sub) return
      const rect = row.getBoundingClientRect()
      const vw = window.innerWidth
      const vh = window.innerHeight
      const pad = 10
      const effectiveWidth = Math.min(width, Math.max(180, vw - pad * 2))
      const subHeight = sub.offsetHeight || 200

      const fitsRight = rect.right + 8 + effectiveWidth <= vw - pad
      let left = fitsRight ? rect.right + 8 : rect.left - effectiveWidth - 8
      left = Math.max(pad, Math.min(vw - effectiveWidth - pad, left))

      const maxHeight = Math.min(380, vh - pad * 2)
      let top = rect.top - 8
      if (top + Math.min(subHeight, maxHeight) > vh - pad) {
        top = Math.max(pad, vh - pad - Math.min(subHeight, maxHeight))
      }
      setStyle({ width: effectiveWidth, left, top: Math.max(pad, top), maxHeight })
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [open, width])

  return (
    <div
      ref={rowRef}
      className="cmenu-sub-anchor"
      onMouseEnter={() => {
        onCancelClose()
        onOpen()
      }}
      onMouseLeave={onScheduleClose}
    >
      {trigger}
      {open && createPortal(
        <div
          ref={subRef}
          data-popover-portal="true"
          className="popover popover-portal popover-sub cmenu"
          style={style ?? { width, visibility: 'hidden' }}
          role="menu"
          onMouseEnter={onCancelClose}
          onMouseLeave={onScheduleClose}
        >
          {children}
        </div>,
        document.body
      )}
    </div>
  )
}
