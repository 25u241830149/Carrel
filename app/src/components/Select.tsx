import { createElement, type ComponentProps } from 'react'

/** The browser mirrors the chosen option here. Only this copy is truncated. */
export function Select ({ children, ...props }: ComponentProps<'select'>) {
  return (
    <select {...props}>
      <button type="button" className="select-value">
        {createElement('selectedcontent')}
      </button>
      {children}
    </select>
  )
}
