import { HorizontalResizeHandle } from '@/features/ide-react/components/resize/horizontal-resize-handle'
import { useRailContext } from '../../contexts/rail-context'

export default function RailResizeHandle() {
  const { togglePane, setResizing } = useRailContext()

  return (
    <HorizontalResizeHandle
      className="editor-right-tools-resize-handle"
      resizable
      hitAreaMargins={{ coarse: 0, fine: 0 }}
      onDoubleClick={togglePane}
      onDragging={setResizing}
    />
  )
}
