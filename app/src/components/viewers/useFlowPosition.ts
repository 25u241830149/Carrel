import { useLayoutEffect, type RefObject } from 'react'
import { useStore } from '../../store'
import { sameScrollPosition, scrollPosition } from '../../reader/readingProgress'
import { clampScrollRatio } from '../../reader/readingState'

/** Restore before search / citation jumps and reapply after layout changes.
 * A new content key means the viewer replaced the page (e.g. Markdown source). */
export function useFlowPosition (
  resourceId: string | null,
  stageRef: RefObject<HTMLElement | null>,
  contentRef: RefObject<HTMLElement | null>,
  contentKey: string | null
) {
  useLayoutEffect(() => {
    const stage = stageRef.current
    const content = contentRef.current
    if (!stage || !content || !resourceId || contentKey === null) return
    let height = -1
    let width = -1
    let top = 0
    let left = 0

    const record = () => {
      const state = useStore.getState()
      const last = state.readingStates?.[resourceId]?.location
      const position = scrollPosition(stage)
      if (last?.kind === 'flow' && sameScrollPosition(last, position)) return
      state.setReadingState(resourceId, { location: { kind: 'flow', ...position } })
    }
    const measure = () => {
      if (!stage.clientHeight || !stage.clientWidth) return
      const nextHeight = stage.scrollHeight - stage.clientHeight
      const nextWidth = stage.scrollWidth - stage.clientWidth
      if (height !== nextHeight || width !== nextWidth) {
        height = nextHeight
        width = nextWidth
        const saved = useStore.getState().readingStates?.[resourceId]?.location
        if (saved?.kind === 'flow') {
          stage.scrollTop = (clampScrollRatio(saved.scrollRatio) ?? 0) * height
          stage.scrollLeft = (clampScrollRatio(saved.scrollLeftRatio) ?? 0) * width
        }
      } else if (stage.scrollTop === top && stage.scrollLeft === left) return
      top = stage.scrollTop
      left = stage.scrollLeft
      record()
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    observer.observe(content)
    stage.addEventListener('scroll', measure, { passive: true })
    return () => {
      stage.removeEventListener('scroll', measure)
      observer.disconnect()
      // A tab can close before the final scroll event is dispatched.
      if (stage.clientHeight && (stage.scrollTop !== top || stage.scrollLeft !== left)) record()
    }
  }, [resourceId, stageRef, contentRef, contentKey])
}
