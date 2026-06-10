import {
  isComposerFileBlock,
  isComposerSectionBlock,
} from '@/features/composer/types/composer'
import type { AgentOperation, AgentToolCall } from '../../types/agent'
import type { ComposerBlockCommandContext } from './types'

export async function deleteBlockTool(
  toolCall: AgentToolCall,
  context: ComposerBlockCommandContext
) {
  const {
    blocksById,
    sourceDocuments,
    dispatchComposerCommand,
    createOperationId,
  } = context
  const blockId =
    typeof toolCall.input.blockId === 'string' ? toolCall.input.blockId : ''
  const mode =
    toolCall.input.mode === 'block' ||
    toolCall.input.mode === 'sectionHeader'
      ? toolCall.input.mode
      : null
  const deleteIncludedFile = toolCall.input.deleteIncludedFile === true

  if (!blockId || !mode) {
    throw new Error('deleteBlock requires blockId and mode.')
  }

  const block = blocksById[blockId]
  if (!block) {
    throw new Error('deleteBlock target block was not found.')
  }

  if (mode === 'sectionHeader' && !isComposerSectionBlock(block)) {
    throw new Error(
      'deleteBlock sectionHeader mode only supports section blocks.'
    )
  }

  if (
    deleteIncludedFile &&
    (!isComposerFileBlock(block) || block.identity.kind !== 'include')
  ) {
    throw new Error(
      'deleteBlock deleteIncludedFile only supports include file blocks.'
    )
  }

  const result =
    mode === 'sectionHeader'
      ? await dispatchComposerCommand({
          type: 'delete-section-header',
          blockId,
        })
      : isComposerFileBlock(block) && block.identity.kind === 'file'
        ? await dispatchComposerCommand({
            type: 'delete-file',
            blockId,
          })
      : await dispatchComposerCommand({
          type: 'delete-block',
          blockId,
          ...(deleteIncludedFile ? { deleteIncludedFile: true } : {}),
        })

  if (!result.ok) {
    throw new Error(result.error)
  }

  const deleteProjectFile =
    isComposerFileBlock(block) && block.identity.kind === 'file'
  const deletesProjectFile =
    isComposerFileBlock(block) &&
    Boolean(block.docId) &&
    (deleteProjectFile || deleteIncludedFile)

  const deletedFilePath =
    deletesProjectFile && isComposerFileBlock(block) && block.docId
      ? sourceDocuments[block.docId]?.path
      : null
  const operation: AgentOperation = {
    id: toolCall.id || createOperationId(),
    type: 'delete-composer-block',
    blockId,
    mode,
    ...(deleteIncludedFile ? { deleteIncludedFile: true } : {}),
    ...(deleteProjectFile ? { deleteProjectFile: true } : {}),
    resources: [
      { kind: 'composer-block', blockId, access: 'write' },
      ...(deletesProjectFile
        ? [{ kind: 'file-tree' as const, access: 'write' as const }]
        : []),
      ...(deletesProjectFile && isComposerFileBlock(block) && block.docId
        ? [
            {
              kind: 'doc' as const,
              id: block.docId,
              access: 'write' as const,
            },
          ]
        : []),
    ],
    reviewDecision: 'approved',
    status: 'applied',
    diffTarget: {
      type: 'composer',
      absolutePath: `/composer/${blockId}`,
    },
    diffLines: [
      {
        kind: 'removed',
        content:
          isComposerFileBlock(block) && block.identity.kind === 'file'
            ? `File: ${blockId}${deletedFilePath ? ` (${deletedFilePath})` : ''}`
            : deleteIncludedFile
            ? `Include and file: ${blockId}${deletedFilePath ? ` (${deletedFilePath})` : ''}`
            : mode === 'sectionHeader'
            ? `Section header only: ${blockId}`
            : `Block: ${blockId}`,
      },
    ],
  }

  return {
    status: 'applied',
    operation,
  }
}
