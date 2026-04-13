import { SyntaxNode, SyntaxNodeRef, Tree } from '@lezer/common'
import { parser } from '../../source-editor/lezer-latex/latex.mjs'
import { ExtractedParagraph } from '../types/extracted-paragraph'
import * as tokens from '../../source-editor/lezer-latex/latex.terms.mjs'

// Marker constants for content regions
const CONTENT_START_MARKER =
  /^\s*%\s*@content-start\s+wf:id=(?<id>[A-Za-z0-9_-]+)\s*$/
const CONTENT_END_MARKER = /^\s*%\s*@content-end\s*$/

function hashText(text: string): string {
  let hash = 0
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash
  }
  return Math.abs(hash).toString(36)
}

function createGeneratedParagraphId(
  docId: string,
  prefix: string,
  seed: string
) {
  return `${docId}-${prefix}-${hashText(seed)}`
}

function ensureUniqueGeneratedId(
  baseId: string,
  occurrences: Map<string, number>
) {
  const count = occurrences.get(baseId) ?? 0
  occurrences.set(baseId, count + 1)
  return count === 0 ? baseId : `${baseId}-${count + 1}`
}

function parseContentStartMarker(lineText: string) {
  const match = lineText.match(CONTENT_START_MARKER)
  const id = match?.groups?.id
  if (!id) {
    return null
  }

  return {
    id,
  }
}

// Block environments that are automatically extracted via syntax tree
const BLOCK_ENVIRONMENTS = new Set([
  tokens.FigureEnvironment,
  tokens.TableEnvironment,
  tokens.VerbatimEnvironment,
  tokens.TikzPictureEnvironment,
])

const ENVIRONMENT_TYPE_MAP: Record<number, string> = {
  [tokens.FigureEnvironment]: 'figure',
  [tokens.TableEnvironment]: 'table',
  [tokens.VerbatimEnvironment]: 'verbatim',
  [tokens.TikzPictureEnvironment]: 'tikzpicture',
}

const GENERIC_BLOCK_ENV_NAMES = new Set([
  'algorithm', 'algorithm2e', 'algorithmic', 'abstract', 'lstlisting', 'minted',
  'figure*', 'table*',
])

export function parseLatex(text: string): Tree {
  return parser.parse(text)
}

// ─── Environment helpers (retained for auto-extraction of figure/table) ───

function isBlockEnvironment(node: SyntaxNode, text: string): boolean {
  if (BLOCK_ENVIRONMENTS.has(node.type.id)) return true
  if (node.type.id === tokens.Environment || node.type.id === tokens.KnownEnvironment) {
    const beginEnv = node.getChild('BeginEnv')
    if (beginEnv) {
      const beginText = text.slice(beginEnv.from, beginEnv.to)
      const match = beginText.match(/\\begin\s*\{([^{}]+)\}/)
      if (match && GENERIC_BLOCK_ENV_NAMES.has(match[1].trim())) return true
    }
  }
  return false
}

function extractImagePath(text: string, node: SyntaxNodeRef): string | null {
  const isIncludeSvg = node.type.is('IncludeSvg')
  const argContent = node.node
    .getChild(isIncludeSvg ? 'IncludeSvgArgument' : 'IncludeGraphicsArgument')
    ?.getChild('FilePathArgument')
    ?.getChild('LiteralArgContent')
  if (!argContent) return null
  let path = text.slice(argContent.from, argContent.to)
  if (isIncludeSvg && !path.endsWith('.svg')) path += '.svg'
  return path
}

function extractCaptionText(text: string, captionNode: SyntaxNode): string {
  const argNode = captionNode.getChild('TextArgument')
    || captionNode.getChild('CaptionArgument')
    || captionNode.getChild('Argument')
  if (!argNode) {
    const fullText = text.slice(captionNode.from, captionNode.to)
    const match = fullText.match(/\{([^}]*)\}/)
    return match ? match[1].trim() : ''
  }
  const fullText = text.slice(argNode.from, argNode.to)
  return fullText.replace(/^\{|\}$/g, '').trim()
}

function extractLabelContent(text: string, node: SyntaxNodeRef): string {
  const labelArg = node.node.getChild('LabelArgument')?.getChild('ShortTextArgument')?.getChild('ShortArg')
  if (labelArg) return text.slice(labelArg.from, labelArg.to)
  return ''
}

function extractFigureData(text: string, node: SyntaxNode): {
  imagePaths: string[]; caption?: string; label?: string
} {
  const imagePaths: string[] = []
  let caption: string | undefined
  let label: string | undefined
  node.cursor().iterate((child) => {
    if (child.type.is('IncludeGraphics') || child.type.is('IncludeSvg')) {
      const path = extractImagePath(text, child)
      if (path) imagePaths.push(path)
    } else if (child.type.is('Caption')) {
      caption = extractCaptionText(text, child.node)
    } else if (child.type.is('Label')) {
      label = extractLabelContent(text, child)
    }
    return true
  })
  return { imagePaths, caption, label }
}

// Map starred variants to their base type for consistent handling
const STARRED_ENV_TYPE_MAP: Record<string, string> = {
  'figure*': 'figure',
  'table*': 'table',
}

function getEnvironmentNameFromNode(text: string, node: SyntaxNode): string {
  if (ENVIRONMENT_TYPE_MAP[node.type.id]) return ENVIRONMENT_TYPE_MAP[node.type.id]
  const beginEnv = node.getChild('BeginEnv')
  if (beginEnv) {
    const beginText = text.slice(beginEnv.from, beginEnv.to)
    const match = beginText.match(/\\begin\s*\{([^{}]+)\}/)
    if (match) {
      const name = match[1].trim()
      return STARRED_ENV_TYPE_MAP[name] || name
    }
  }
  return 'environment'
}

// ─── Section extraction (optimized) ───

export interface SectionInfo {
  title?: string
  level: number
  from: number
  to: number
}

// Module-level constants (avoid per-call allocation)
const SECTION_LEVEL_MAP: Record<string, number> = {
  'Book': 0, 'Part': 1, 'Chapter': 2, 'Section': 3,
  'SubSection': 4, 'SubSubSection': 5, 'Paragraph': 6, 'SubParagraph': 7,
}

const SECTION_NODE_NAMES = new Set(Object.keys(SECTION_LEVEL_MAP))

/**
 * Extract section title by reading the SectioningArgument child from the syntax tree.
 * Falls back to manual brace matching only when the tree node is absent.
 */
function extractSectionTitle(text: string, node: SyntaxNode): string | undefined {
  // Fast path: use the syntax tree's SectioningCommand → SectioningArgument
  const sectioningCmd = node.getChild('SectioningCommand')
  if (sectioningCmd) {
    const sectioningArg = sectioningCmd.getChild('SectioningArgument')
    if (sectioningArg) {
      // SectioningArgument = OpenBrace LongArg CloseBrace, skip braces
      const inner = text.slice(sectioningArg.from + 1, sectioningArg.to - 1).trim()
      return inner || undefined
    }
  }
  // Fallback: manual brace matching
  const fullText = text.slice(node.from, node.to)
  const startBrace = fullText.indexOf('{')
  if (startBrace === -1) return undefined
  let braceCount = 1
  let endBrace = startBrace + 1
  while (endBrace < fullText.length && braceCount > 0) {
    const char = fullText[endBrace]
    if (char === '{') braceCount++
    else if (char === '}') braceCount--
    endBrace++
  }
  if (braceCount !== 0) return undefined
  const title = fullText.slice(startBrace + 1, endBrace - 1).trim()
  return title || undefined
}

/**
 * Binary search: find the last section whose `from` is <= `position`.
 * sections must be sorted by `from` ascending.
 */
function findSectionForPosition(position: number, sections: SectionInfo[]): SectionInfo | null {
  let lo = 0
  let hi = sections.length - 1
  let result: SectionInfo | null = null
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1
    if (sections[mid].from <= position) {
      if (sections[mid].title) result = sections[mid]
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return result
}

export function extractSectionsFromTree(text: string, tree: Tree): SectionInfo[] {
  const sections: SectionInfo[] = []
  tree.iterate({
    enter: (nodeRef) => {
      if (SECTION_NODE_NAMES.has(nodeRef.node.type.name)) {
        const title = extractSectionTitle(text, nodeRef.node)
        if (title) {
          sections.push({
            title,
            level: SECTION_LEVEL_MAP[nodeRef.node.type.name] ?? 99,
            from: nodeRef.from,
            to: nodeRef.to,
          })
        }
      }
      return true
    },
  })
  return sections
}

// ─── Block environment extraction via syntax tree (retained) ───

function extractBlockEnvironments(
  text: string,
  tree: Tree,
  sections: SectionInfo[],
  docId: string
): ExtractedParagraph[] {
  const environments: ExtractedParagraph[] = []
  const generatedIdOccurrences = new Map<string, number>()

  tree.iterate({
    enter(nodeRef) {
      if (
        nodeRef.type.name.includes('Environment') &&
        nodeRef.type.name !== 'DocumentEnvironment' &&
        isBlockEnvironment(nodeRef.node, text)
      ) {
        const envType = getEnvironmentNameFromNode(text, nodeRef.node)
        const section = findSectionForPosition(nodeRef.from, sections)
        const environmentText = text.slice(nodeRef.from, nodeRef.to)
        const isFigureEnvironment =
          nodeRef.type.id === tokens.FigureEnvironment || envType === 'figure'
        const figureData = isFigureEnvironment
          ? extractFigureData(text, nodeRef.node)
          : null
        const label = figureData?.label
        const caption = figureData?.caption
        const envParagraph: ExtractedParagraph = {
          id: ensureUniqueGeneratedId(
            createGeneratedParagraphId(
              docId,
              `env-${envType}`,
              label || `${envType}:${caption || environmentText}`
            ),
            generatedIdOccurrences
          ),
          type: 'environment',
          from: nodeRef.from,
          to: nodeRef.to,
          text: environmentText,
          environmentType: envType,
          sectionTitle: section?.title,
          sectionLevel: section?.level,
        }

        if (isFigureEnvironment && figureData) {
          envParagraph.imagePaths = figureData.imagePaths
          envParagraph.caption = figureData.caption
          envParagraph.label = figureData.label
        } else {
          nodeRef.node.cursor().iterate((child) => {
            if (child.type.is('Caption')) {
              envParagraph.caption = extractCaptionText(text, child.node)
            } else if (child.type.is('Label')) {
              envParagraph.label = extractLabelContent(text, child)
            }
            return true
          })
        }

        if (envParagraph.caption) envParagraph.sectionTitle = envParagraph.caption
        environments.push(envParagraph)
        return false // Skip subtree
      }
      return true
    }
  })

  return environments
}

// ─── Marker-driven paragraph extraction ───

interface ContentRegion {
  id: string
  from: number  // character offset of start (after the marker line)
  to: number    // character offset of end (before the marker line)
}

function findContentRegions(text: string): ContentRegion[] {
  const regions: ContentRegion[] = []
  let currentRegion: { id: string; from: number } | null = null

  // We need to iterate over lines and their offsets
  const lineEnds: number[] = []
  let offset = 0
  while (offset < text.length) {
    const nextLineBreak = text.indexOf('\n', offset)
    if (nextLineBreak === -1) {
      lineEnds.push(text.length)
      break
    }
    lineEnds.push(nextLineBreak)
    offset = nextLineBreak + 1
  }

  let lineStart = 0
  for (let i = 0; i < lineEnds.length; i++) {
    const lineEnd = lineEnds[i]
    const lineText = text.slice(lineStart, lineEnd)

    const startMarker = parseContentStartMarker(lineText)
    if (startMarker) {
      // Start a new region from the next line (if there is one)
      if (i + 1 < lineEnds.length) {
        currentRegion = {
          id: startMarker.id,
          from: lineEnds[i] + 1,
        }
      }
    } else if (CONTENT_END_MARKER.test(lineText)) {
      if (currentRegion !== null) {
        // End the region at end of previous line (before the \n of this line)
        const regionEnd = lineStart > 0 ? lineStart - 1 : lineStart
        if (regionEnd >= currentRegion.from) {
          regions.push({ ...currentRegion, to: regionEnd })
        }
        currentRegion = null
      }
    }

    lineStart = lineEnd + 1
  }

  return regions
}

/**
 * Binary search helper: check if any section node falls within [from, to).
 */
function regionContainsSectionNode(from: number, to: number, sections: SectionInfo[]): boolean {
  // Binary search for the first section with `from >= regionFrom`
  let lo = 0
  let hi = sections.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (sections[mid].from < from) lo = mid + 1
    else hi = mid
  }
  // Check if this section starts within our region
  return lo < sections.length && sections[lo].from < to
}

/**
 * Core extraction logic: marker-driven paragraphs + auto-detected block environments.
 *
 * Each `% @content-start wf:id=...` / `% @content-end` region is treated as a single paragraph entry.
 * If the region overlaps with any section node, `containsSectionCommand` is set to true.
 */
export function extractParagraphsFromMarkers(
  text: string,
  tree: Tree,
  sections: SectionInfo[],
  docId: string
): ExtractedParagraph[] {
  // 1. Extract marker-driven paragraphs (one per region)
  const regions = findContentRegions(text)
  const paragraphs: ExtractedParagraph[] = []

  for (const region of regions) {
    const regionText = text.slice(region.from, region.to)
    const trimmed = regionText.trim()
    // Keep empty composer regions in the extraction result so a newly inserted
    // paragraph immediately shows up in the schema panel as an editable item.
    // Use stable region boundaries for from/to to avoid connector flicker.
    // Only the `text` field is trimmed for content purposes.
    const section = findSectionForPosition(region.from, sections)
    paragraphs.push({
      id: region.id,
      type: 'paragraph',
      from: region.from,
      to: region.to,
      text: trimmed,
      sectionTitle: section?.title,
      sectionLevel: section?.level,
      containsSectionCommand: regionContainsSectionNode(region.from, region.to, sections),
    })
  }

  // 2. Extract block environments via syntax tree (figure, table, etc.)
  const environments = extractBlockEnvironments(text, tree, sections, docId)

  // 3. Merge and sort by document position
  const result = [...paragraphs, ...environments]
  result.sort((a, b) => a.from - b.from)

  return result
}
