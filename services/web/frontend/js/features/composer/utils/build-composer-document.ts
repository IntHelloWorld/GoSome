import type { DocExtraction } from '@/features/block-structure'
import { hashText } from '@/features/schema-panel/utils/hash-text'
import type {
  ComposerSummary,
  ComposerSummaryDto,
} from '../types/composer-summary'
import type {
  ComposerBlockType,
  ComposerDocument,
  ComposerRootBlock,
  ComposerFileBlock,
  ComposerSourceDocument,
  ComposerSourceLink,
  FigureBlock,
  ParagraphBlock,
  SectionBlock,
  TableBlock,
} from '../types/composer'
import {
  COMPOSER_BLOCK_TYPE,
  type ComposerBlock,
} from '../types/composer'
import { COMPOSER_ROOT_BLOCK_ID } from './composer-block-ids'
import {
  collectComposerShortIds,
  createComposerShortIdAllocator,
  getComposerShortIdPrefix,
  type ComposerShortIdPrefix,
} from '@/features/block-structure/utils/composer-block-id-pool'

function createEmptySummary(): ComposerSummary {
  return {
    text: '',
    hasRecord: false,
  }
}

function getSummaryKey(docId: string, paragraphId: string) {
  return `${docId}:${paragraphId}`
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
  if (level !== undefined && level <= 3) {
    return COMPOSER_BLOCK_TYPE.SECTION
  }

  if (level === 4) {
    return COMPOSER_BLOCK_TYPE.SUBSECTION
  }

  return COMPOSER_BLOCK_TYPE.SUBSUBSECTION
}

function getParagraphBlockType(environmentType?: string): ComposerBlockType {
  if (environmentType === COMPOSER_BLOCK_TYPE.FIGURE) {
    return COMPOSER_BLOCK_TYPE.FIGURE
  }

  if (environmentType === COMPOSER_BLOCK_TYPE.TABLE) {
    return COMPOSER_BLOCK_TYPE.TABLE
  }

  return COMPOSER_BLOCK_TYPE.PARAGRAPH
}

function getSourceBackedBlockId(
  candidateId: string,
  expectedPrefixes: ComposerShortIdPrefix | ComposerShortIdPrefix[]
) {
  const prefix = getComposerShortIdPrefix(candidateId)
  if (!prefix) {
    return null
  }

  const prefixes = Array.isArray(expectedPrefixes)
    ? expectedPrefixes
    : [expectedPrefixes]
  return prefixes.includes(prefix) ? candidateId : null
}

function getUniqueBlockId(
  blocks: Record<string, ComposerBlock>,
  candidateId: string,
  docId: string
) {
  if (!blocks[candidateId]) {
    return candidateId
  }

  let suffix = 1
  let nextId = `${candidateId}:${docId}`
  while (blocks[nextId]) {
    suffix += 1
    nextId = `${candidateId}:${docId}:${suffix}`
  }
  return nextId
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
  const rootBlock: ComposerRootBlock = {
    id: COMPOSER_ROOT_BLOCK_ID,
    type: COMPOSER_BLOCK_TYPE.ROOT,
    identity: {
      kind: 'root',
      id: COMPOSER_ROOT_BLOCK_ID,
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
    [COMPOSER_ROOT_BLOCK_ID]: rootBlock,
  }
  const sourceDocuments: Record<string, ComposerSourceDocument> = {}
  const extractionsByDocId = new Map(
    (extractions ?? []).map(extraction => [extraction.docId, extraction])
  )
  const summariesByParagraphId = new Map(
    (summaries ?? []).map(summary => [
      getSummaryKey(summary.docId, summary.paragraphId),
      summary,
    ])
  )
  const topLevelFileIdAllocator = createComposerShortIdAllocator(
    collectComposerShortIds(
      (extractions ?? []).flatMap(extraction => [
        ...(extraction.sections ?? []).map(section => section.id),
        ...(extraction.paragraphs ?? []).map(paragraph => paragraph.id),
        ...(extraction.includedFiles ?? []).map(
          includedFile => includedFile.markerId
        ),
        extraction.includeMarkerId,
      ])
    )
  )
  ;(extractions ?? []).forEach(docExtraction => {
    sourceDocuments[docExtraction.docId] = {
      docId: docExtraction.docId,
      name: docExtraction.name,
      path: docExtraction.path,
      sections: docExtraction.sections ?? [],
    }
  })

  const createFileBlock = (params: {
    id: string
    docExtraction: DocExtraction
    parentId: string | null
    order: number
    include?: {
      hostDocId: string
      markerId: string
      from: number
      to?: number
    }
  }): ComposerFileBlock => {
    const { id, docExtraction, parentId, order, include } = params
    const sourceBlockId = include
      ? getSourceBackedBlockId(id, 'file')
      : topLevelFileIdAllocator.allocate('file')
    if (!sourceBlockId) {
      throw new Error('Included file block is missing a valid short ID.')
    }
    const blockId = include
      ? getUniqueBlockId(blocks, sourceBlockId, include.hostDocId)
      : sourceBlockId
    const fileBlock: ComposerFileBlock = {
      id: blockId,
      type: COMPOSER_BLOCK_TYPE.FILE,
      identity: include
        ? {
            kind: 'include',
            id: include.markerId,
          }
        : {
            kind: 'file',
            id: docExtraction.docId,
          },
      parentId,
      childIds: [],
      order,
      docId: docExtraction.docId,
      from: include?.from,
      to: include?.to,
      title: docExtraction.name,
      content: docExtraction.path,
      hostDocId: include?.hostDocId ?? null,
      summary: createEmptySummary(),
      sourceLinks: include
        ? [
            createSourceLink({
              projectId,
              docId: include.hostDocId,
              sourceEntityId: include.markerId,
              from: include.from,
              to: include.to,
              sourceText: docExtraction.path,
              importedAt,
            }),
          ]
        : [],
      lastImportedAt: importedAt,
    }

    blocks[blockId] = fileBlock
    return fileBlock
  }

  const buildFileContents = (
    docExtraction: DocExtraction,
    fileBlockId: string,
    docStack: string[]
  ) => {
    if (docStack.includes(docExtraction.docId)) {
      return
    }

    const nextDocStack = [...docStack, docExtraction.docId]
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
        if (!section.id) {
          return
        }

        const type = getSectionBlockType(section.level)
        const sectionEntityId = section.id
        const sourceSectionId =
          getSourceBackedBlockId(
            sectionEntityId,
            ['sec', 'subsec', 'subsubsec']
          )
        if (!sourceSectionId) {
          return
        }
        const sectionId = getUniqueBlockId(
          blocks,
          sourceSectionId,
          docExtraction.docId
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
        const includedDocExtraction = extractionsByDocId.get(
          item.includedFile.docId
        )
        const parentId = getIncludedFileParentId({
          blocks,
          sectionStack,
          fileBlockId,
        })

        if (!includedDocExtraction) {
          return
        }

        const includedFileBlockId = item.includedFile.markerId
        const includedFileBlock = createFileBlock({
          id: includedFileBlockId,
          docExtraction: includedDocExtraction,
          parentId,
          order: getChildCount(blocks, parentId),
          include: {
            hostDocId: docExtraction.docId,
            markerId: item.includedFile.markerId,
            from: item.includedFile.from,
            to: item.includedFile.to,
          },
        })
        appendChild(blocks, parentId, includedFileBlock.id)
        buildFileContents(
          includedDocExtraction,
          includedFileBlock.id,
          nextDocStack
        )
        return
      }

      const { paragraph } = item
      const paragraphId = paragraph.id
      if (!paragraphId) {
        return
      }

      const summary = summariesByParagraphId.get(
        getSummaryKey(docExtraction.docId, paragraphId)
      )
      const parentId =
        sectionStack.length > 0
          ? sectionStack[sectionStack.length - 1].id
          : fileBlockId
      const blockType = getParagraphBlockType(paragraph.environmentType)
      const sourceBlockId =
        getSourceBackedBlockId(
          paragraphId,
          ['para', 'fig', 'tbl']
        )
      if (!sourceBlockId) {
        return
      }
      const blockId = getUniqueBlockId(
        blocks,
        sourceBlockId,
        docExtraction.docId
      )
      const baseBlock = {
        id: blockId,
        type: blockType,
        identity: {
          kind: 'paragraph',
          id: paragraphId,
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
          blockType === COMPOSER_BLOCK_TYPE.PARAGRAPH
            ? undefined
            : paragraph.caption || paragraph.sectionTitle,
        sourceLinks: [
          createSourceLink({
            projectId,
            docId: docExtraction.docId,
            sourceEntityId: paragraphId,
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

      if (blockType === COMPOSER_BLOCK_TYPE.FIGURE) {
        block = {
          ...baseBlock,
          type: COMPOSER_BLOCK_TYPE.FIGURE,
          caption: paragraph.caption,
          imagePaths: paragraph.imagePaths,
          takeaway: summary?.summary || undefined,
          syncStatus,
        } as FigureBlock
      } else if (blockType === COMPOSER_BLOCK_TYPE.TABLE) {
        block = {
          ...baseBlock,
          type: COMPOSER_BLOCK_TYPE.TABLE,
          caption: paragraph.caption,
          takeaway: summary?.summary || undefined,
          syncStatus,
        } as TableBlock
      } else {
        block = {
          ...baseBlock,
          type: COMPOSER_BLOCK_TYPE.PARAGRAPH,
          syncStatus,
        } as ParagraphBlock
      }

      blocks[blockId] = block
      appendChild(blocks, parentId, blockId)
    })
  }

  ;(extractions ?? []).forEach(docExtraction => {
    if (docExtraction.includedByDocId) {
      return
    }

    const fileBlock = createFileBlock({
      id: docExtraction.docId,
      docExtraction,
      parentId: COMPOSER_ROOT_BLOCK_ID,
      order: getChildCount(blocks, COMPOSER_ROOT_BLOCK_ID),
    })
    appendChild(blocks, COMPOSER_ROOT_BLOCK_ID, fileBlock.id)
    buildFileContents(docExtraction, fileBlock.id, [])
  })

  reorderChildrenBySourcePosition(blocks)

  return {
    version: 1,
    rootId: COMPOSER_ROOT_BLOCK_ID,
    blocks,
    sourceDocuments,
  }
}
