import { useMemo, useState, useEffect, useRef } from 'react'
import { EditorState } from '@codemirror/state'
import { ensureSyntaxTree } from '@codemirror/language'
import { SyntaxNode, SyntaxNodeRef, Tree } from '@lezer/common'
import debounce from 'lodash/debounce'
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
])

// ─── Environment helpers (retained for auto-extraction of figure/table) ───

function isBlockEnvironment(node: SyntaxNode, state: EditorState): boolean {
  if (BLOCK_ENVIRONMENTS.has(node.type.id)) return true
  if (node.type.id === tokens.Environment || node.type.id === tokens.KnownEnvironment) {
    const beginEnv = node.getChild('BeginEnv')
    if (beginEnv) {
      const beginText = state.sliceDoc(beginEnv.from, beginEnv.to)
      const match = beginText.match(/\\begin\s*\{([^{}]+)\}/)
      if (match && GENERIC_BLOCK_ENV_NAMES.has(match[1].trim())) return true
    }
  }
  return false
}

function extractImagePath(state: EditorState, node: SyntaxNodeRef): string | null {
  const isIncludeSvg = node.type.is('IncludeSvg')
  const argContent = node.node
    .getChild(isIncludeSvg ? 'IncludeSvgArgument' : 'IncludeGraphicsArgument')
    ?.getChild('FilePathArgument')
    ?.getChild('LiteralArgContent')
  if (!argContent) return null
  let path = state.sliceDoc(argContent.from, argContent.to)
  if (isIncludeSvg && !path.endsWith('.svg')) path += '.svg'
  return path
}

function extractCaptionText(state: EditorState, captionNode: SyntaxNode): string {
  const argNode = captionNode.getChild('TextArgument')
    || captionNode.getChild('CaptionArgument')
    || captionNode.getChild('Argument')
  if (!argNode) {
    const fullText = state.sliceDoc(captionNode.from, captionNode.to)
    const match = fullText.match(/\{([^}]*)\}/)
    return match ? match[1].trim() : ''
  }
  const fullText = state.sliceDoc(argNode.from, argNode.to)
  return fullText.replace(/^\{|\}$/g, '').trim()
}

function extractLabelContent(state: EditorState, node: SyntaxNodeRef): string {
  const labelArg = node.node.getChild('LabelArgument')?.getChild('ShortTextArgument')?.getChild('ShortArg')
  if (labelArg) return state.sliceDoc(labelArg.from, labelArg.to)
  return ''
}

function extractFigureData(state: EditorState, node: SyntaxNode): {
  imagePaths: string[]; caption?: string; label?: string
} {
  const imagePaths: string[] = []
  let caption: string | undefined
  let label: string | undefined
  node.cursor().iterate((child) => {
    if (child.type.is('IncludeGraphics') || child.type.is('IncludeSvg')) {
      const path = extractImagePath(state, child)
      if (path) imagePaths.push(path)
    } else if (child.type.is('Caption')) {
      caption = extractCaptionText(state, child.node)
    } else if (child.type.is('Label')) {
      label = extractLabelContent(state, child)
    }
    return true
  })
  return { imagePaths, caption, label }
}

function getEnvironmentNameFromNode(state: EditorState, node: SyntaxNode): string {
  if (ENVIRONMENT_TYPE_MAP[node.type.id]) return ENVIRONMENT_TYPE_MAP[node.type.id]
  const beginEnv = node.getChild('BeginEnv')
  if (beginEnv) {
    const beginText = state.sliceDoc(beginEnv.from, beginEnv.to)
    const match = beginText.match(/\\begin\s*\{([^{}]+)\}/)
    if (match) return match[1].trim()
  }
  return 'environment'
}

// ─── Section extraction (retained) ───

function extractSectionTitle(state: EditorState, node: SyntaxNode): string | undefined {
  const fullText = state.sliceDoc(node.from, node.to)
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

function getSectionLevel(typeName: string): number {
  const levelMap: Record<string, number> = {
    'Book': 0, 'Part': 1, 'Chapter': 2, 'Section': 3,
    'SubSection': 4, 'SubSubSection': 5, 'Paragraph': 6, 'SubParagraph': 7,
  }
  return levelMap[typeName] ?? 99
}

function findSectionForPosition(position: number, sections: SectionInfo[]): SectionInfo | null {
  let result: SectionInfo | null = null
  for (const section of sections) {
    if (section.from <= position && section.title) result = section
    else if (section.from > position) break
  }
  return result
}

interface SectionInfo {
  title?: string
  level: number
  from: number
  to: number
}

const SECTION_NODE_NAMES = [
  'Section', 'SubSection', 'SubSubSection', 'Paragraph', 'SubParagraph', 'Chapter', 'Part', 'Book'
]

export function extractSectionsFromTree(state: EditorState, tree: Tree): SectionInfo[] {
  const sections: SectionInfo[] = []
  tree.iterate({
    enter: (nodeRef) => {
      if (SECTION_NODE_NAMES.includes(nodeRef.node.type.name)) {
        const title = extractSectionTitle(state, nodeRef.node)
        if (title) {
          sections.push({
            title,
            level: getSectionLevel(nodeRef.node.type.name),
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
  state: EditorState,
  tree: Tree,
  sections: SectionInfo[]
): ExtractedParagraph[] {
  const environments: ExtractedParagraph[] = []
  let envIdCounter = 0

  tree.iterate({
    enter(nodeRef) {
      if (
        nodeRef.type.name.includes('Environment') &&
        nodeRef.type.name !== 'DocumentEnvironment' &&
        isBlockEnvironment(nodeRef.node, state)
      ) {
        const envType = getEnvironmentNameFromNode(state, nodeRef.node)
        const section = findSectionForPosition(nodeRef.from, sections)
        const envParagraph: ExtractedParagraph = {
          id: `env-para-${envIdCounter++}`,
          type: 'environment',
          from: nodeRef.from,
          to: nodeRef.to,
          text: state.doc.sliceString(nodeRef.from, nodeRef.to),
          environmentType: envType,
          sectionTitle: section?.title,
          sectionLevel: section?.level,
        }

        if (nodeRef.type.id === tokens.FigureEnvironment) {
          const figureData = extractFigureData(state, nodeRef.node)
          envParagraph.imagePaths = figureData.imagePaths
          envParagraph.caption = figureData.caption
          envParagraph.label = figureData.label
        } else {
          nodeRef.node.cursor().iterate((child) => {
            if (child.type.is('Caption')) {
              envParagraph.caption = extractCaptionText(state, child.node)
            } else if (child.type.is('Label')) {
              envParagraph.label = extractLabelContent(state, child)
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

// ─── Marker-driven paragraph extraction (NEW) ───

interface ContentRegion {
  from: number  // character offset of start (after the marker line)
  to: number    // character offset of end (before the marker line)
}

/**
 * Scan document text for `% @content-start` / `% @content-end` marker pairs.
 * Returns the character offset ranges of each content region.
 */
function findContentRegions(doc: { toString(): string; line(n: number): { from: number; to: number; text: string }; lines: number }): ContentRegion[] {
  const regions: ContentRegion[] = []
  let currentStart: number | null = null

  for (let i = 1; i <= doc.lines; i++) {
    const line = doc.line(i)
    const text = line.text

    if (CONTENT_START_MARKER.test(text)) {
      // Start a new region from the next line (if there is one)
      if (i < doc.lines) {
        currentStart = doc.line(i + 1).from
      }
    } else if (CONTENT_END_MARKER.test(text)) {
      if (currentStart !== null) {
        // End the region at end of previous line
        const regionEnd = line.from > 0 ? line.from - 1 : line.from
        if (regionEnd > currentStart) {
          regions.push({ from: currentStart, to: regionEnd })
        }
        currentStart = null
      }
    }
  }

  // Unclosed regions are ignored — only matched start/end pairs are valid.

  return regions
}

/**
 * Core extraction logic: marker-driven paragraphs + auto-detected block environments.
 *
 * Within each `% @content-start` / `% @content-end` region, text is split into
 * paragraphs at blank lines (two or more consecutive newlines).
 */
export function extractParagraphsFromMarkers(
  state: EditorState,
  tree: Tree,
  sections: SectionInfo[]
): ExtractedParagraph[] {
  const doc = state.doc

  // 1. Extract marker-driven paragraphs
  const regions = findContentRegions(doc)
  const paragraphs: ExtractedParagraph[] = []
  let idCounter = 0

  for (const region of regions) {
    const regionText = doc.sliceString(region.from, region.to)

    // Split by blank lines (one or more empty lines)
    const chunks = regionText.split(/\n\s*\n/)

    let offset = region.from
    for (const chunk of chunks) {
      const trimmed = chunk.trim()
      if (trimmed.length > 0) {
        // Calculate actual position in document
        const chunkStartInRegion = regionText.indexOf(chunk, offset - region.from)
        const from = region.from + chunkStartInRegion
        const to = from + chunk.length

        const section = findSectionForPosition(from, sections)
        paragraphs.push({
          id: `para-${idCounter++}`,
          type: 'paragraph',
          from,
          to,
          text: trimmed,
          sectionTitle: section?.title,
          sectionLevel: section?.level,
        })

        offset = to
      }
    }
  }

  // 2. Extract block environments via syntax tree (figure, table, etc.)
  const environments = extractBlockEnvironments(state, tree, sections)

  // 3. Merge and sort by document position
  const result = [...paragraphs, ...environments]
  result.sort((a, b) => a.from - b.from)

  return result
}

// ─── React Hook (API preserved) ───

export function useParagraphExtraction(
  state: EditorState
): ExtractedParagraph[] {
  const [retryCount, setRetryCount] = useState(0)
  const [debouncedState, setDebouncedState] = useState<EditorState | null>(null)
  const MAX_RETRIES = 10

  const debouncerRef = useRef(
    debounce((s: EditorState) => {
      setDebouncedState(s)
      setRetryCount(0)
    }, 300)
  )

  useEffect(() => {
    debouncerRef.current(state)
  }, [state])

  useEffect(() => {
    return () => { debouncerRef.current.cancel() }
  }, [])

  const paragraphs = useMemo(() => {
    if (!debouncedState) return []

    const tree = ensureSyntaxTree(debouncedState, debouncedState.doc.length, 100)
    if (!tree) return []

    const sections = extractSectionsFromTree(debouncedState, tree)
    return extractParagraphsFromMarkers(debouncedState, tree, sections)
  }, [debouncedState, retryCount])

  useEffect(() => {
    if (!debouncedState || retryCount >= MAX_RETRIES) return
    const tree = ensureSyntaxTree(debouncedState, debouncedState.doc.length, 0)
    if (!tree) {
      const timer = setTimeout(() => { setRetryCount(c => c + 1) }, 100)
      return () => clearTimeout(timer)
    }
  }, [debouncedState, retryCount])

  return paragraphs
}
