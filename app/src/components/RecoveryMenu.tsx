import { formatTime } from '../lib/format'
import { Popover } from './Popover'

export function RecoveryMenu ({ items, restore }: {
  items: Array<{ id: string; name: string; deletedAt: number; path?: string }>
  restore: (id: string) => void
}) {
  if (!items.length) return null
  return (
    <Popover align="right" width={340} dismissOnClick
      trigger={() => <span className="btn btn-small">回收站（{items.length}）</span>}
    >
      {items.map((item) => (
        <button
          key={item.id} type="button" role="menuitem" className="menu-item"
          title={item.path ?? item.name} onClick={() => restore(item.id)}
        >
          <span className="menu-name">{item.name}</span>
          <span className="menu-meta">{formatTime(item.deletedAt)} · 恢复</span>
        </button>
      ))}
    </Popover>
  )
}
