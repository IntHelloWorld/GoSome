import { createComposerBlockIdPlaceholder } from '@/features/block-structure/utils/composer-block-id-pool'
import {
  COMPOSER_BLOCK_TYPE,
  isComposerFileBlock,
  type ComposerInsertBlockKind,
} from '@/features/composer/types/composer'
import { getComposerIncludePath } from '@/features/composer/utils/composer-include-path'
import type { AgentOperation, AgentToolCall } from '../../types/agent'
import type { ComposerBlockCommandContext } from './types'
import { agentFixableError, ERROR_TYPE } from '../agent-errors'

const INSERTABLE_BLOCK_TYPES = new Set<ComposerInsertBlockKind>([
  COMPOSER_BLOCK_TYPE.PARAGRAPH,
  COMPOSER_BLOCK_TYPE.SECTION,
  COMPOSER_BLOCK_TYPE.SUBSECTION,
  COMPOSER_BLOCK_TYPE.SUBSUBSECTION,
  'include',
])

function getInsertHostDocId(
  block: ComposerBlockCommandContext['blocksById'][string]
) {
  if (block.type === COMPOSER_BLOCK_TYPE.FILE) {
    return block.sourceLinks[0]?.docId ?? block.docId ?? null
  }

  return block.docId ?? block.sourceLinks[0]?.docId ?? null
}

export async function insertBlockTool(
  toolCall: AgentToolCall,
  context: ComposerBlockCommandContext
) {
  const {
    blocksById,
    sourceDocuments,
    resolveDocByPath,
    dispatchComposerCommand,
    createOperationId,
  } = context
  const targetBlockId =
    typeof toolCall.input.targetBlockId === 'string'
      ? toolCall.input.targetBlockId
      : ''
  const position =
    toolCall.input.position === 'before' || toolCall.input.position === 'after'
      ? toolCall.input.position
      : null
  const blockType = toolCall.input.blockType
  const content =
    typeof toolCall.input.content === 'string'
      ? toolCall.input.content.trim()
      : ''

  if (!targetBlockId || !position) {
    throw agentFixableError(
      ERROR_TYPE.INVALID_TOOL_INPUT,
      'insertBlock requires targetBlockId and position.'
    )
  }

  if (
    typeof blockType !== 'string' ||
    !INSERTABLE_BLOCK_TYPES.has(blockType as ComposerInsertBlockKind)
  ) {
    throw agentFixableError(
      ERROR_TYPE.INVALID_TOOL_INPUT,
      'insertBlock only supports paragraph, section, subsection, subsubsection, and include blocks.'
    )
  }

  if (!content) {
    throw agentFixableError(
      ERROR_TYPE.INVALID_TOOL_INPUT,
      'insertBlock requires content.'
    )
  }

  const targetBlock = blocksById[targetBlockId]
  if (!targetBlock) {
    throw agentFixableError(
      ERROR_TYPE.TARGET_NOT_FOUND,
      'insertBlock target block was not found.'
    )
  }

  if (blockType === 'include' && !content.toLowerCase().endsWith('.tex')) {
    throw agentFixableError(
      ERROR_TYPE.INVALID_TOOL_INPUT,
      'insertBlock include content must be a .tex path.'
    )
  }

  const includeDoc =
    blockType === 'include' ? resolveDocByPath(content) : null
  if (blockType === 'include' && !includeDoc) {
    throw agentFixableError(
      ERROR_TYPE.TARGET_NOT_FOUND,
      'insertBlock include content must be an existing project .tex path.'
    )
  }

  const hostDocId =
    blockType === 'include' ? getInsertHostDocId(targetBlock) : null
  if (includeDoc && includeDoc.docId === hostDocId) {
    throw agentFixableError(
      ERROR_TYPE.INVALID_TOOL_INPUT,
      'insertBlock cannot include the target host document.'
    )
  }

  if (
    includeDoc &&
    Object.values(blocksById).some(
      block =>
        isComposerFileBlock(block) &&
        block.identity.kind === 'include' &&
        block.docId === includeDoc.docId
    )
  ) {
    throw agentFixableError(
      ERROR_TYPE.INVALID_TOOL_INPUT,
      'insertBlock cannot include a document that is already included.'
    )
  }

  const hostPath = hostDocId ? sourceDocuments[hostDocId]?.path : null
  const commandContent =
    blockType === 'include' && includeDoc
      ? getComposerIncludePath({
          projectPath: includeDoc.path,
          hostPath,
        })
      : content

  const result = await dispatchComposerCommand({
    type: 'insert-block',
    targetBlockId,
    position,
    blockType: blockType as ComposerInsertBlockKind,
    sourceId: createComposerBlockIdPlaceholder(),
    content: commandContent,
  })

  if (!result.ok) {
    throw agentFixableError(ERROR_TYPE.INVALID_TOOL_INPUT, result.error)
  }

  const operation: AgentOperation = {
    id: toolCall.id || createOperationId(),
    type: 'insert-composer-block',
    targetBlockId,
    insertedBlockId: result.insertedBlockId,
    position,
    blockType: blockType as ComposerInsertBlockKind,
    content: commandContent,
    resources: [
      { kind: 'composer-block', blockId: targetBlockId, access: 'write' },
      ...(includeDoc
        ? [
            {
              kind: 'doc' as const,
              id: includeDoc.docId,
              access: 'read' as const,
            },
          ]
        : []),
      ...(result.insertedBlockId
        ? [
            {
              kind: 'composer-block' as const,
              blockId: result.insertedBlockId,
              access: 'write' as const,
            },
          ]
        : []),
    ],
    reviewDecision: 'approved',
    status: 'applied',
    diffTarget: {
      type: 'composer',
      absolutePath: `/composer/${result.insertedBlockId ?? targetBlockId}`,
    },
    diffLines: [
      {
        kind: 'added',
        content: result.insertedBlockId
          ? `${blockType} ${result.insertedBlockId} ${position} ${targetBlockId}: ${commandContent}`
          : `${blockType} ${position} ${targetBlockId}: ${commandContent}`,
      },
    ],
  }

  return {
    status: 'applied',
    insertedBlockId: result.insertedBlockId,
    targetBlockId,
    position,
    blockType: blockType as ComposerInsertBlockKind,
    content: commandContent,
    operation,
  }
}
