import type { ComposerBlock } from './composer'
import type { ComposerBlockMoveSlot } from '../utils/composer-block-move'
import type { ComposerSourceRange } from '../utils/composer-source-ranges'

export interface ComposerMoveIntent {
  draggedBlockId: string
  targetBlockId: string
  slot: ComposerBlockMoveSlot
  expectedDraggedParentId: string | null
  expectedTargetParentId: string | null
}

export interface ComposerMovePlan {
  moveId: string
  kind: 'content-block' | 'include-file'
  draggedBlockId: string
  targetBlockId: string
  slot: ComposerBlockMoveSlot
  snapshotVersion: number
  source: {
    docId: string
    range: ComposerSourceRange
    parentId: string | null
    blockIdentity: {
      kind: ComposerBlock['identity']['kind']
      id: string
      type: ComposerBlock['type']
    }
  }
  target: {
    docId: string
    insertAt: number
    parentId: string
    insertIndex: number
    previousSiblingId: string | null
    nextSiblingId: string | null
    blockIdentity: {
      kind: ComposerBlock['identity']['kind']
      id: string
      type: ComposerBlock['type']
    }
  }
  includeFile?: {
    includedDocId: string
    currentHostDocId: string
    targetHostDocId: string
    includeCommandRange: ComposerSourceRange
  }
}
