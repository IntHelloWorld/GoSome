import { SyntaxNode, SyntaxNodeRef, Tree } from '@lezer/common'
import { parser } from '../../source-editor/lezer-latex/latex.mjs'
import { ExtractedParagraph } from '../types/schema-summary'
import * as tokens from '../../source-editor/lezer-latex/latex.terms.mjs'

// Marker constants for content regions
const CONTENT_START_MARKER = /^\s*%\s*@content-start\s*$/
const CONTENT_END_MARKER = /^\s*%\s*@content-end\s*$/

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
  let envIdCounter = 0

  tree.iterate({
    enter(nodeRef) {
      if (
        nodeRef.type.name.includes('Environment') &&
        nodeRef.type.name !== 'DocumentEnvironment' &&
        isBlockEnvironment(nodeRef.node, text)
      ) {
        const envType = getEnvironmentNameFromNode(text, nodeRef.node)
        const section = findSectionForPosition(nodeRef.from, sections)
        const envParagraph: ExtractedParagraph = {
          id: `${docId}-env-para-${envIdCounter++}`,
          type: 'environment',
          from: nodeRef.from,
          to: nodeRef.to,
          text: text.slice(nodeRef.from, nodeRef.to),
          environmentType: envType,
          sectionTitle: section?.title,
          sectionLevel: section?.level,
        }

        if (nodeRef.type.id === tokens.FigureEnvironment || envType === 'figure') {
          const figureData = extractFigureData(text, nodeRef.node)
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
  from: number  // character offset of start (after the marker line)
  to: number    // character offset of end (before the marker line)
}

function findContentRegions(text: string): ContentRegion[] {
  const regions: ContentRegion[] = []
  let currentStart: number | null = null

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

    if (CONTENT_START_MARKER.test(lineText)) {
      // Start a new region from the next line (if there is one)
      if (i + 1 < lineEnds.length) {
        currentStart = lineEnds[i] + 1 // Start after the \n
      }
    } else if (CONTENT_END_MARKER.test(lineText)) {
      if (currentStart !== null) {
        // End the region at end of previous line (before the \n of this line)
        const regionEnd = lineStart > 0 ? lineStart - 1 : lineStart
        if (regionEnd > currentStart) {
          regions.push({ from: currentStart, to: regionEnd })
        }
        currentStart = null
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
 * Each `% @content-start` / `% @content-end` region is treated as a single paragraph entry.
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
  let idCounter = 0

  for (const region of regions) {
    const regionText = text.slice(region.from, region.to)
    const trimmed = regionText.trim()

    if (trimmed.length > 0) {
      const trimStart = regionText.indexOf(trimmed)
      const actualFrom = region.from + trimStart
      const actualTo = actualFrom + trimmed.length

      const section = findSectionForPosition(actualFrom, sections)
      paragraphs.push({
        id: `${docId}-para-${idCounter++}`,
        type: 'paragraph',
        from: actualFrom,
        to: actualTo,
        text: trimmed,
        sectionTitle: section?.title,
        sectionLevel: section?.level,
        containsSectionCommand: regionContainsSectionNode(actualFrom, actualTo, sections),
      })
    }
  }

  // 2. Extract block environments via syntax tree (figure, table, etc.)
  const environments = extractBlockEnvironments(text, tree, sections, docId)

  // 3. Merge and sort by document position
  const result = [...paragraphs, ...environments]
  result.sort((a, b) => a.from - b.from)

  return result
}
