import { Annotation } from '@codemirror/state'
import type { ComposerHistoryOrigin } from '../types/history-origin'

export const composerGeneratedSourceAnnotation = Annotation.define<boolean>()

export const composerHistoryOriginAnnotation =
  Annotation.define<ComposerHistoryOrigin>()
