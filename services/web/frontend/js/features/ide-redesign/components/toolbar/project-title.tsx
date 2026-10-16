import { useProjectContext } from '@/shared/context/project-context'

export const ToolbarProjectTitle = () => {
  const { name } = useProjectContext()

  return (
    <div className="ide-redesign-toolbar-project-title">
      <span className="ide-redesign-toolbar-project-name" translate="no">
        {name}
      </span>
    </div>
  )
}
