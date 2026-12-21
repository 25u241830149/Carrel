import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { EditCommand, EditMenuRequest } from '../types'

const labels: Record<EditCommand, [string, string]> = {
  copy: ['复制', 'C'], cut: ['剪切', 'X'], paste: ['粘贴', 'V'], selectAll: ['全选', 'A']
}

export function EditMenu () {
  const [request, setRequest] = useState<EditMenuRequest | null>(null)
  useEffect(() => window.cs.onEditMenu((menu) => setRequest(menu.commands.length ? menu : null)), [])
  if (!request) return null

  // Render inside the active dialog/popover so a modal never makes its own menu inert.
  const host = document.activeElement?.closest('dialog:modal, :popover-open') ?? document.body
  return createPortal(
    <EditOptions key={request.id} menu={request} onClose={() => setRequest(null)} />,
    host
  )
}

function EditOptions ({ menu, onClose }: { menu: EditMenuRequest; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(-1)
  const { id, x, y, commands } = menu

  const choose = (command: EditCommand | null) => {
    window.cs.chooseEdit(id, command)
    onClose()
  }

  useLayoutEffect(() => {
    const el = panel.current!
    el.showPopover()
    el.style.left = Math.max(8, Math.min(x, window.innerWidth - el.offsetWidth - 8)) + 'px'
    el.style.top = Math.max(8, Math.min(y, window.innerHeight - el.offsetHeight - 8)) + 'px'
    return () => el.hidePopover()
  }, [x, y])

  // Keep the editor focused, including its text selection and insertion point.
  useEffect(() => {
    const close = () => choose(null)
    const outside = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('.toasts')) return
      if (!panel.current?.contains(event.target as Node)) close()
    }
    const onKey = (event: KeyboardEvent) => {
      const key = event.key
      if (!['Escape', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Enter', ' '].includes(key)) {
        close()
        return
      }
      event.preventDefault()
      event.stopPropagation()
      if (key === 'Escape') close()
      else if (key === 'Home') setActive(0)
      else if (key === 'End') setActive(commands.length - 1)
      else if (key === 'ArrowDown') setActive((active + 1) % commands.length)
      else if (key === 'ArrowUp') setActive(active <= 0 ? commands.length - 1 : active - 1)
      else if (active >= 0) choose(commands[active])
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('scroll', outside, true)
    window.addEventListener('resize', close)
    window.addEventListener('blur', close)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('scroll', outside, true)
      window.removeEventListener('resize', close)
      window.removeEventListener('blur', close)
    }
  })

  return (
    <div
      ref={panel} popover="manual" className="popover edit-menu" role="menu" aria-label="文本编辑"
      onMouseDown={(e) => e.preventDefault()} onPointerDown={(e) => e.stopPropagation()}
    >
      {commands.map((command, index) => (
        <button
          key={command} tabIndex={-1} type="button" role="menuitem"
          className={`menu-item${index === active ? ' is-active' : ''}`}
          onPointerMove={() => setActive(index)}
          onClick={() => choose(command)}
        >
          {labels[command][0]}<span className="menu-meta">Ctrl+{labels[command][1]}</span>
        </button>
      ))}
    </div>
  )
}
