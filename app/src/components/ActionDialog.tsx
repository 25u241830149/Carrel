import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { IconClose } from './Icons'

interface ActionDialogProps {
  title: string
  action: string
  danger?: boolean
  cancelLabel?: string
  disabled?: boolean
  extraAction?: ReactNode
  children: ReactNode
  onClose: () => void
  onConfirm: () => void
}

/** The modal top layer handles focus containment even when opened from another panel. */
export function ActionDialog ({
  title, action, danger, cancelLabel = '取消', disabled, extraAction, children, onClose, onConfirm
}: ActionDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  useLayoutEffect(() => {
    const element = dialog.current!
    const trigger = document.activeElement
    element.showModal()
    const input = element.querySelector<HTMLInputElement | HTMLSelectElement>('[data-dialog-input]')
    if (input) {
      input.focus()
      if (input instanceof HTMLInputElement) input.select()
    } else cancel.current?.focus()
    return () => {
      element.close()
      if (trigger instanceof HTMLElement && trigger.isConnected && document.activeElement === document.body) {
        trigger.focus({ preventScroll: true })
      }
    }
  }, [])

  return createPortal(
    <dialog
      ref={dialog}
      className="modal modal-sm action-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onMouseDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.target instanceof HTMLInputElement) {
          event.preventDefault()
          if (!disabled) onConfirm()
        }
      }}
      onClick={(event) => {
        event.stopPropagation()
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <header className="modal-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-btn" aria-label="关闭" title="关闭" onClick={onClose}>
          <IconClose size={16} />
        </button>
      </header>
      <div className="modal-body" id={descriptionId}>{children}</div>
      <footer className="modal-foot">
        {extraAction}
        <button ref={cancel} type="button" className="btn" onClick={onClose}>{cancelLabel}</button>
        <button type="button" disabled={disabled} className={danger ? 'btn action-danger' : 'btn btn-primary'} onClick={onConfirm}>
          {action}
        </button>
      </footer>
    </dialog>,
    document.body
  )
}
