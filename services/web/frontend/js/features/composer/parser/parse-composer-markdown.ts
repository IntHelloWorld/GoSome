import type {
  ComposerBlock,
  ComposerBlockType,
  ComposerDocument,
  ComposerDocumentBlock,
  ComposerSyncStatus,
  ComposerSummary,
  FigureBlock,
  ParagraphBlock,
  SectionBlock,
  TableBlock,
} from '../types/composer'

const BLOCK_OPEN_RE = /^<!--\s*wf:block\s+(.*?)\s*-->$/
const BLOCK_CLOSE_RE = /^<!--\s*\/wf:block\s*-->$/
const ATTR_RE = /(\w+)="([^"]*)"/g
const HEADING_RE = /^(#{1,6})\s+(.*)$/
const FIELD_RE = /^(\w+):\s*(.*)$/

const ROOT_BLOCK_ID = 'doc_root'

function createEmptySummary(): ComposerSummary {
  return {
    text: '',
    hasRecord: false,
  }
}

interface ParsedAttrs {
  id: string
  type: ComposerBlockType
  parent: string
}

function parseAttrs(raw: string): ParsedAttrs {
  const attrs: Record<string, string> = {}
  let match: RegExpExecArray | null
  while ((match = ATTR_RE.exec(raw)) !== null) {
    attrs[match[1]] = match[2].replace(/&quot;/g, '"')
  }
  return {
    id: attrs.id || '',
    type: (attrs.type as ComposerBlockType) || 'paragraph',
    parent: attrs.parent || ROOT_BLOCK_ID,
  }
}

function defaultSyncStatus(): ComposerSyncStatus {
  return 'empty'
}

/**
 * Parse a serialized `composer.md` back into a ComposerDocument.
 *
 * The format uses HTML comment annotations:
 *   <!-- wf:block id="..." type="..." parent="..." -->
 *   ...body...
 *   <!-- /wf:block -->
 */
export function parseComposerMarkdown(markdown: string): ComposerDocument {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const blocks: Record<string, ComposerBlock> = {}

  const rootBlock: ComposerDocumentBlock = {
    id: ROOT_BLOCK_ID,
    type: 'document',
    parentId: null,
    childIds: [],
    order: 0,
    title: 'Composer Document',
    summary: createEmptySummary(),
    sourceLinks: [],
  }
  blocks[ROOT_BLOCK_ID] = rootBlock

  let i = 0
  while (i < lines.length) {
    const openMatch = lines[i].trim().match(BLOCK_OPEN_RE)
    if (!openMatch) {
      i++
      continue
    }

    const attrs = parseAttrs(openMatch[1])
    i++ // move past open tag

    // Collect body lines until close tag
    const bodyLines: string[] = []
    while (i < lines.length && !BLOCK_CLOSE_RE.test(lines[i].trim())) {
      bodyLines.push(lines[i])
      i++
    }
    i++ // move past close tag

    const block = buildBlockFromBody(attrs, bodyLines)
    blocks[block.id] = block

    // Register as child of parent
    const parentId = attrs.parent === 'null' ? ROOT_BLOCK_ID : attrs.parent
    const parent = blocks[parentId] || blocks[ROOT_BLOCK_ID]
    if (!parent.childIds.includes(block.id)) {
      parent.childIds.push(block.id)
    }
  }

  return { version: 1, rootId: ROOT_BLOCK_ID, blocks, sourceDocuments: {} }
}

function buildBlockFromBody(
  attrs: ParsedAttrs,
  bodyLines: string[]
): ComposerBlock {
  const { id, type, parent } = attrs
  const parentId = parent === 'null' ? null : parent

  const base = {
    id,
    parentId,
    childIds: [],
    order: 0,
    summary: createEmptySummary(),
    sourceLinks: [],
  }

  if (type === 'section' || type === 'subsection') {
    return buildSectionBlock(base, type, bodyLines)
  }
  if (type === 'figure') {
    return buildFigureBlock(base, bodyLines)
  }
  if (type === 'table') {
    return buildTableBlock(base, bodyLines)
  }
  return buildParagraphBlock(base, bodyLines)
}

type BaseFields = {
  id: string
  parentId: string | null
  childIds: string[]
  order: number
  summary: ComposerSummary
  sourceLinks: never[]
}

function extractField(bodyLines: string[], field: string): string | undefined {
  for (let i = 0; i < bodyLines.length; i++) {
    const match = bodyLines[i].match(FIELD_RE)
    if (match && match[1] === field) {
      // Check for multi-line value (next lines indented with 2 spaces)
      if (match[2] === '|' || match[2] === '') {
        const valueLines: string[] = []
        let j = i + 1
        while (j < bodyLines.length && bodyLines[j].startsWith('  ')) {
          valueLines.push(bodyLines[j].slice(2))
          j++
        }
        return valueLines.join('\n') || undefined
      }
      return match[2] || undefined
    }
  }
  return undefined
}

function extractListField(bodyLines: string[], field: string): string[] {
  const result: string[] = []
  let collecting = false
  for (const line of bodyLines) {
    if (collecting) {
      if (line.startsWith('- ')) {
        result.push(line.slice(2))
      } else {
        collecting = false
      }
    }
    if (line.trim() === `${field}:`) {
      collecting = true
    }
  }
  return result
}

function extractContentLines(bodyLines: string[]): string {
  // Content = lines that are NOT field definitions or headings
  const content = bodyLines.filter(
    line =>
      !HEADING_RE.test(line) &&
      !FIELD_RE.test(line) &&
      !line.startsWith('- ') &&
      line.trim() !== ''
  )
  return content.join('\n').trim()
}

function buildSectionBlock(
  base: BaseFields,
  type: 'section' | 'subsection',
  bodyLines: string[]
): SectionBlock {
  let title = 'Untitled Section'
  for (const line of bodyLines) {
    const headingMatch = line.match(HEADING_RE)
    if (headingMatch) {
      title = headingMatch[2].trim()
      break
    }
  }
  return {
    ...base,
    type,
    title,
    summary: {
      text: extractField(bodyLines, 'summary') || '',
      hasRecord: false,
    },
    goal: extractField(bodyLines, 'goal'),
    claims: extractListField(bodyLines, 'claims'),
  }
}

function buildParagraphBlock(
  base: BaseFields,
  bodyLines: string[]
): ParagraphBlock {
  const summary = extractField(bodyLines, 'summary')
  const content = extractContentLines(bodyLines)
  return {
    ...base,
    type: 'paragraph',
    content: content || undefined,
    summary: {
      text: summary || '',
      hasRecord: Boolean(summary?.trim()),
    },
    syncStatus: summary?.trim() ? 'synced' : defaultSyncStatus(),
  }
}

function buildFigureBlock(
  base: BaseFields,
  bodyLines: string[]
): FigureBlock {
  return {
    ...base,
    type: 'figure',
    caption: extractField(bodyLines, 'caption'),
    summary: {
      text: extractField(bodyLines, 'summary') || '',
      hasRecord: Boolean(extractField(bodyLines, 'summary')?.trim()),
    },
    takeaway: extractField(bodyLines, 'takeaway'),
    imagePaths: extractListField(bodyLines, 'imagePaths'),
    syncStatus: extractField(bodyLines, 'summary')?.trim()
      ? 'synced'
      : defaultSyncStatus(),
  }
}

function buildTableBlock(
  base: BaseFields,
  bodyLines: string[]
): TableBlock {
  return {
    ...base,
    type: 'table',
    caption: extractField(bodyLines, 'caption'),
    summary: {
      text: extractField(bodyLines, 'summary') || '',
      hasRecord: Boolean(extractField(bodyLines, 'summary')?.trim()),
    },
    takeaway: extractField(bodyLines, 'takeaway'),
    syncStatus: extractField(bodyLines, 'summary')?.trim()
      ? 'synced'
      : defaultSyncStatus(),
  }
}
