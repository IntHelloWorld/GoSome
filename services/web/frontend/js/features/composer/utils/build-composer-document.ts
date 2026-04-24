import type { DocExtraction } from '@/features/block-structure'
import { hashText } from '@/features/schema-panel/utils/hash-text'
import type {
  ComposerSummary,
  ComposerSummaryDto,
} from '../types/composer-summary'
import type {
  ComposerBlock,
  ComposerBlockType,
  ComposerDocument,
  ComposerDocumentBlock,
  ComposerFileBlock,
  ComposerSourceDocument,
  ComposerSourceLink,
  FigureBlock,
  ParagraphBlock,
  SectionBlock,
  TableBlock,
} from '../types/composer'

const ROOT_BLOCK_ID = 'doc_root'

function createEmptySummary(): ComposerSummary {
  return {
    text: '',
    hasRecord: false,
  }
}

function encodeIdPart(value: string | number) {
  const raw = String(value)
  const encoded = encodeURIComponent(raw).replace(/%/g, '_')
  return `${raw.length}_${encoded || 'empty'}`
}

function createStableId(prefix: string, ...parts: Array<string | number | undefined>) {
  const normalizedParts = parts.filter(
    (part): part is string | number => part !== undefined && part !== null
  )

  if (normalizedParts.length === 0) {
    return `${prefix}_${encodeIdPart(prefix)}`
  }

  return `${prefix}_${normalizedParts.map(encodeIdPart).join('__')}`
}

function appendChild(
  blocks: Record<string, ComposerBlock>,
  parentId: string,
  childId: string
) {
  const parent = blocks[parentId]
  if (!parent) {
    return
  }

  parent.childIds = parent.childIds ?? []

  if (parent.childIds.includes(childId)) {
    return
  }

  parent.childIds.push(childId)
}

function getChildCount(blocks: Record<string, ComposerBlock>, blockId: string) {
  return blocks[blockId]?.childIds?.length ?? 0
}

function getFileBlockId(docId: string) {
  return createStableId('file', docId)
}

function createSourceLink(params: {
  projectId: string
  docId: string
  sourceEntityId?: string
  from?: number
  to?: number
  sourceText?: string
  importedAt: string
}): ComposerSourceLink {
  const { projectId, docId, sourceEntityId, from, to, sourceText, importedAt } =
    params

  return {
    projectId,
    docId,
    sourceEntityId,
    from,
    to,
    sourceHash: sourceText ? hashText(sourceText) : undefined,
    lastSourceSyncAt: importedAt,
  }
}

function getSectionBlockType(level?: number): SectionBlock['type'] {
  return level !== undefined && level <= 3 ? 'section' : 'subsection'
}

function getParagraphBlockType(environmentType?: string): ComposerBlockType {
  if (environmentType === 'figure') {
    return 'figure'
  }

  if (environmentType === 'table') {
    return 'table'
  }

  return 'paragraph'
}

function getInitialSyncStatus(
  paragraph: DocExtraction['paragraphs'][number],
  summary?: ComposerSummaryDto
) {
  if (!summary) {
    return 'empty' as const
  }

  if (!summary.summary?.trim()) {
    return 'empty' as const
  }

  if (!paragraph.text.trim() && summary.syncStatus === 'text_unsynced') {
    return 'synced' as const
  }

  if (summary.syncStatus === 'text_unsynced') {
    return 'text_unsynced' as const
  }

  if (summary.syncStatus === 'summary_unsynced') {
    return 'summary_unsynced' as const
  }

  return 'synced' as const
}

function getBlockSourceOrderPosition(block: ComposerBlock) {
  return block.from ?? block.sourceLinks[0]?.from ?? Number.MAX_SAFE_INTEGER
}

function reorderChildrenBySourcePosition(blocks: Record<string, ComposerBlock>) {
  for (const parent of Object.values(blocks)) {
    if (!parent.childIds?.length) {
      continue
    }

    const nextChildIds = [...parent.childIds].sort((leftId, rightId) => {
      const left = blocks[leftId]
      const right = blocks[rightId]

      if (!left || !right) {
        return 0
      }

      const leftPosition = getBlockSourceOrderPosition(left)
      const rightPosition = getBlockSourceOrderPosition(right)

      if (leftPosition !== rightPosition) {
        return leftPosition - rightPosition
      }

      return left.order - right.order
    })

    blocks[parent.id] = {
      ...parent,
      childIds: nextChildIds,
    }

    nextChildIds.forEach((childId, index) => {
      const child = blocks[childId]
      if (!child) {
        return
      }

      blocks[childId] = {
        ...child,
        order: index,
      }
    })
  }
}

function getIncludedFileParentId(params: {
  blocks: Record<string, ComposerBlock>
  sectionStack: Array<{ id: string; level: number }>
  fileBlockId: string
}) {
  const { blocks, sectionStack, fileBlockId } = params
  const currentSectionId = sectionStack[sectionStack.length - 1]?.id

  if (!currentSectionId) {
    return fileBlockId
  }

  const currentSection = blocks[currentSectionId]
  if (!currentSection) {
    return fileBlockId
  }

  return currentSectionId
}

export function buildComposerDocument(params: {
  projectId: string
  extractions: DocExtraction[]
  summaries: ComposerSummaryDto[]
}): ComposerDocument {
  const { projectId, extractions, summaries } = params
  const importedAt = new Date().toISOString()
  const rootBlock: ComposerDocumentBlock = {
    id: ROOT_BLOCK_ID,
    type: 'document',
    identity: {
      kind: 'document',
      id: ROOT_BLOCK_ID,
    },
    parentId: null,
    childIds: [],
    order: 0,
    title: 'Composer Document',
    summary: createEmptySummary(),
    sourceLinks: [],
    lastImportedAt: importedAt,
  }

  const blocks: Record<string, ComposerBlock> = {
    [ROOT_BLOCK_ID]: rootBlock,
  }
  const sourceDocuments: Record<string, ComposerSourceDocument> = {}
  const summariesByParagraphId = new Map(
    (summaries ?? []).map(summary => [summary.paragraphId, summary])
  )

  ;(extractions ?? []).forEach(docExtraction => {
    sourceDocuments[docExtraction.docId] = {
      docId: docExtraction.docId,
      name: docExtraction.name,
      path: docExtraction.path,
      sections: docExtraction.sections ?? [],
    }
  })

  ;(extractions ?? []).forEach(docExtraction => {
    const fileBlockId = getFileBlockId(docExtraction.docId)
    const fileBlock: ComposerFileBlock = {
      id: fileBlockId,
      type: 'file',
      identity: docExtraction.includeMarkerId
        ? {
            kind: 'include',
            id: docExtraction.includeMarkerId,
          }
        : {
            kind: 'include',
            id: docExtraction.docId,
          },
      parentId: null,
      childIds: [],
      order: 0,
      docId: docExtraction.docId,
      from: docExtraction.includeCommandFrom,
      to: docExtraction.includeCommandTo,
      title: docExtraction.name,
      content: docExtraction.path,
      hostDocId: docExtraction.includedByDocId ?? null,
      summary: createEmptySummary(),
      sourceLinks:
        docExtraction.includedByDocId !== undefined &&
        docExtraction.includedByDocId !== null &&
        docExtraction.includeMarkerId
          ? [
              createSourceLink({
                projectId,
                docId: docExtraction.includedByDocId,
                sourceEntityId: docExtraction.includeMarkerId,
                from: docExtraction.includeCommandFrom,
                to: docExtraction.includeCommandTo,
                sourceText: docExtraction.path,
                importedAt,
              }),
            ]
          : [],
      lastImportedAt: importedAt,
    }

    blocks[fileBlockId] = fileBlock
  })

  ;(extractions ?? []).forEach(docExtraction => {
    if (docExtraction.includedByDocId) {
      return
    }

    const fileBlockId = getFileBlockId(docExtraction.docId)
    const fileBlock = blocks[fileBlockId]

    if (!fileBlock || fileBlock.type !== 'file') {
      return
    }

    blocks[fileBlockId] = {
      ...fileBlock,
      parentId: ROOT_BLOCK_ID,
      order: getChildCount(blocks, ROOT_BLOCK_ID),
    }
    appendChild(blocks, ROOT_BLOCK_ID, fileBlockId)
  })

  ;(extractions ?? []).forEach(docExtraction => {
    const fileBlockId = getFileBlockId(docExtraction.docId)
    const includedFiles = docExtraction.includedFiles ?? []

    const sections = docExtraction.sections ?? []
    const paragraphs = docExtraction.paragraphs ?? []
    const sectionStack: Array<{ id: string; level: number }> = []
    const items = [
      ...sections.map(section => ({
        kind: 'section' as const,
        from: section.from,
        section,
      })),
      ...paragraphs.map(paragraph => ({
        kind: 'paragraph' as const,
        from: paragraph.from,
        paragraph,
      })),
      ...includedFiles.map(includedFile => ({
        kind: 'file' as const,
        from: includedFile.from,
        includedFile,
      })),
    ].sort((left, right) => {
      if (left.from !== right.from) {
        return left.from - right.from
      }

      if (left.kind === right.kind) {
        return 0
      }

      const priority = {
        section: 0,
        file: 1,
        paragraph: 2,
      }

      return priority[left.kind] - priority[right.kind]
    })

    items.forEach(item => {
      if (item.kind === 'section') {
        const { section } = item
        const type = getSectionBlockType(section.level)
        const sectionEntityId =
          section.id || `${section.level}:${section.from}:${section.title || ''}`
        const sectionId = createStableId(
          'section',
          docExtraction.docId,
          sectionEntityId
        )

        while (
          sectionStack.length > 0 &&
          sectionStack[sectionStack.length - 1].level >= section.level
        ) {
          sectionStack.pop()
        }

        const parentId =
          sectionStack.length > 0
            ? sectionStack[sectionStack.length - 1].id
            : fileBlockId

        const block: SectionBlock = {
          id: sectionId,
          type,
          identity: {
            kind: 'section',
            id: sectionEntityId,
          },
          parentId,
          childIds: [],
          order: getChildCount(blocks, parentId),
          docId: docExtraction.docId,
          sectionTitle: section.title,
          sectionLevel: section.level,
          from: section.from,
          to: section.to,
          title: section.title,
          summary: createEmptySummary(),
          sourceLinks: [
            createSourceLink({
              projectId,
              docId: docExtraction.docId,
              sourceEntityId: sectionEntityId,
              from: section.from,
              to: section.to,
              sourceText: section.title,
              importedAt,
            }),
          ],
          lastImportedAt: importedAt,
        }

        blocks[sectionId] = block
        appendChild(blocks, parentId, sectionId)
        sectionStack.push({ id: sectionId, level: section.level })
        return
      }

      if (item.kind === 'file') {
        const includedFileBlockId = getFileBlockId(item.includedFile.docId)
        const includedFileBlock = blocks[includedFileBlockId]
        const parentId = getIncludedFileParentId({
          blocks,
          sectionStack,
          fileBlockId,
        })

        if (!includedFileBlock || includedFileBlock.type !== 'file') {
          return
        }

        blocks[includedFileBlockId] = {
          ...includedFileBlock,
          parentId,
          from: item.includedFile.from,
          order: getChildCount(blocks, parentId),
        }
        appendChild(blocks, parentId, includedFileBlockId)
        return
      }

      const { paragraph } = item
      const summary = summariesByParagraphId.get(paragraph.id)
      const parentId =
        sectionStack.length > 0
          ? sectionStack[sectionStack.length - 1].id
          : fileBlockId
      const blockType = getParagraphBlockType(paragraph.environmentType)
      const blockId = createStableId(
        blockType,
        docExtraction.docId,
        paragraph.id
      )
      const baseBlock = {
        id: blockId,
        type: blockType,
        identity: {
          kind: 'paragraph',
          id: paragraph.id,
        },
        parentId,
        childIds: [],
        order: getChildCount(blocks, parentId),
        docId: docExtraction.docId,
        sectionTitle: paragraph.sectionTitle,
        sectionLevel: paragraph.sectionLevel,
        from: paragraph.from,
        to: paragraph.to,
        content: paragraph.text,
        summary: summary
          ? {
              text: summary.summary,
              hasRecord: true,
              createdAt: summary.createdAt,
              updatedAt: summary.updatedAt,
              language: summary.language,
              status: summary.status,
              paragraphHash: summary.paragraphHash,
              lastSyncAt: summary.lastSyncAt,
              errorTarget: summary.errorTarget,
              streamingText: summary.streamingText,
            }
          : createEmptySummary(),
        title:
          blockType === 'paragraph'
            ? undefined
            : paragraph.caption || paragraph.sectionTitle,
        sourceLinks: [
          createSourceLink({
            projectId,
            docId: docExtraction.docId,
            sourceEntityId: paragraph.id,
            from: paragraph.from,
            to: paragraph.to,
            sourceText: paragraph.text,
            importedAt,
          }),
        ],
        lastImportedAt: importedAt,
      }

      let block: ComposerBlock
      const syncStatus = getInitialSyncStatus(paragraph, summary)

      if (blockType === 'figure') {
        block = {
          ...baseBlock,
          type: 'figure',
          caption: paragraph.caption,
          imagePaths: paragraph.imagePaths,
          takeaway: summary?.summary || undefined,
          syncStatus,
        } as FigureBlock
      } else if (blockType === 'table') {
        block = {
          ...baseBlock,
          type: 'table',
          caption: paragraph.caption,
          takeaway: summary?.summary || undefined,
          syncStatus,
        } as TableBlock
      } else {
        block = {
          ...baseBlock,
          type: 'paragraph',
          syncStatus,
        } as ParagraphBlock
      }

      blocks[blockId] = block
      appendChild(blocks, parentId, blockId)
    })
  })

  reorderChildrenBySourcePosition(blocks)

  return {
    version: 1,
    rootId: ROOT_BLOCK_ID,
    blocks,
    sourceDocuments,
  }
}
