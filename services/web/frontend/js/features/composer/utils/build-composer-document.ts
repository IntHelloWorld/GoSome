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

    const fileBlockId = createStableId('file', docExtraction.docId)
    const fileBlock: ComposerFileBlock = {
      id: fileBlockId,
      type: 'file',
      parentId: ROOT_BLOCK_ID,
      childIds: [],
      order: getChildCount(blocks, ROOT_BLOCK_ID),
      docId: docExtraction.docId,
      title: docExtraction.name,
      content: docExtraction.path,
      hostDocId: docExtraction.includedByDocId ?? null,
      includeCommandFrom: docExtraction.includeCommandFrom,
      includeCommandTo: docExtraction.includeCommandTo,
      summary: createEmptySummary(),
      sourceLinks:
        docExtraction.includedByDocId !== undefined &&
        docExtraction.includedByDocId !== null &&
        docExtraction.includeCommandFrom !== undefined &&
        docExtraction.includeCommandTo !== undefined
          ? [
              createSourceLink({
                projectId,
                docId: docExtraction.includedByDocId,
                sourceEntityId: `include:${docExtraction.docId}`,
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
    appendChild(blocks, ROOT_BLOCK_ID, fileBlockId)
  })

  ;(extractions ?? []).forEach(docExtraction => {
    const fileBlockId = createStableId('file', docExtraction.docId)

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
    ].sort((left, right) => {
      if (left.from !== right.from) {
        return left.from - right.from
      }

      if (left.kind === right.kind) {
        return 0
      }

      return left.kind === 'section' ? -1 : 1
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
          parentId,
          childIds: [],
          order: getChildCount(blocks, parentId),
          docId: docExtraction.docId,
          paragraphId: sectionEntityId,
          sourceEntityId: sectionEntityId,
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
        parentId,
        childIds: [],
        order: getChildCount(blocks, parentId),
        docId: docExtraction.docId,
        paragraphId: paragraph.id,
        sourceEntityId: paragraph.id,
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

  return {
    version: 1,
    rootId: ROOT_BLOCK_ID,
    blocks,
    sourceDocuments,
  }
}
