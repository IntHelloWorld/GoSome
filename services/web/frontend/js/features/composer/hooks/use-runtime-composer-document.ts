import { useProjectBlocks } from '../context/project-blocks-context'

export function useRuntimeComposerDocument() {
  return useProjectBlocks()
}
