import { useId, useRef, useState } from 'react'
import { formatTime } from '../lib/format'
import type { FileKind } from '../types'
import { IconClose, IconPenTool, IconRotateCcw } from './Icons'
import { DocIcon } from './TypeBadge'
import './trash.css'

export function RecoveryMenu ({ kind, items, restore }: {
  kind: 'file' | 'note'
  items: Array<{ id: string; name: string; deletedAt: number; path?: string; kind?: FileKind }>
  restore: (id: string) => void | Promise<boolean>
}) {
  const id = useId()
  const panel = useRef<HTMLElement>(null)
  const [restoring, setRestoring] = useState<string | null>(null)
  const label = kind === 'file' ? '资料' : '笔记'

  const handleRestore = async (itemId: string) => {
    if (restoring) return
    setRestoring(itemId)
    try {
      const restored = await restore(itemId)
      if (restored !== false && panel.current?.matches(':popover-open')) {
        panel.current.focus({ preventScroll: true })
      }
    } finally {
      setRestoring(null)
    }
  }

  return (
    <>
      <button className="btn recovery-trigger" type="button" popoverTarget={id}>
        回收站（{items.length}）
      </button>
      <section
        ref={panel} id={id} popover="auto" tabIndex={-1}
        className="popover popover-right recovery-menu" aria-label={`${label}回收站`}
      >
        <header className="recovery-head">
          <strong>{label}回收站</strong>
          <button type="button" className="icon-btn" aria-label="关闭回收站" popoverTarget={id} popoverTargetAction="hide">
            <IconClose size={16} />
          </button>
          <p>回收站不会自动清空。{kind === 'file' ? '恢复时请确保原文件仍在原路径。' : '恢复后会保留笔记内容和引用。'}</p>
        </header>
        {items.length === 0 ? <p className="recovery-empty" role="status">暂无已移除的{label}</p> : (
          <ul className="recovery-list">
            {items.map((item) => (
              <li key={item.id}>
                {item.kind ? <DocIcon kind={item.kind} /> : <IconPenTool size={18} />}
                <div className="recovery-info">
                  <span title={item.path ?? item.name}>{item.name}</span>
                  <small>{formatTime(item.deletedAt)} 移入</small>
                </div>
                <button
                  type="button" className="btn btn-small recovery-restore"
                  aria-label={`恢复「${item.name}」`} disabled={restoring !== null}
                  onClick={() => void handleRestore(item.id)}
                >
                  {restoring === item.id ? '恢复中…' : <><IconRotateCcw size={14} />恢复</>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}
