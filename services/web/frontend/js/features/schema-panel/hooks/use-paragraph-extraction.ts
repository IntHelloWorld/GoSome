import { useMemo, useState, useEffect } from 'react'
import { EditorState } from '@codemirror/state'
import { ensureSyntaxTree } from '@codemirror/language'
import { SyntaxNode, SyntaxNodeRef, Tree } from '@lezer/common'
import { ExtractedParagraph } from '../types/schema-summary'
import * as tokens from '../../source-editor/lezer-latex/latex.terms.mjs'

const CONTENT_ENVIRONMENTS = new Set([
  tokens.FigureEnvironment,
  tokens.TableEnvironment,
  tokens.EquationEnvironment,
  tokens.EquationArrayEnvironment,
  tokens.VerbatimEnvironment,
  tokens.TikzPictureEnvironment,
  // Note: TabularEnvironment is intentionally excluded as it's typically nested inside TableEnvironment
])

const ENVIRONMENT_TYPE_MAP: Record<number, string> = {
  [tokens.FigureEnvironment]: 'figure',
  [tokens.TableEnvironment]: 'table',
  [tokens.EquationEnvironment]: 'equation',
  [tokens.EquationArrayEnvironment]: 'equation-array',
  [tokens.VerbatimEnvironment]: 'verbatim',
  [tokens.TikzPictureEnvironment]: 'tikzpicture',
}

function isContentEnvironment(node: SyntaxNode): boolean {
  return CONTENT_ENVIRONMENTS.has(node.type.id)
}

function getEnvironmentTypeName(node: SyntaxNode): string | undefined {
  return ENVIRONMENT_TYPE_MAP[node.type.id]
}

function extractImagePath(state: EditorState, node: SyntaxNodeRef): string | null {
  const isIncludeSvg = node.type.is('IncludeSvg')
  const argContent = node.node
    .getChild(isIncludeSvg ? 'IncludeSvgArgument' : 'IncludeGraphicsArgument')
    ?.getChild('FilePathArgument')
    ?.getChild('LiteralArgContent')

  if (!argContent) return null

  let path = state.sliceDoc(argContent.from, argContent.to)

  if (isIncludeSvg && !path.endsWith('.svg')) {
    path += '.svg'
  }

  return path
}

function extractTextContent(state: EditorState, node: SyntaxNodeRef): string {
  const parts: string[] = []

  node.node.cursor().iterate((child) => {
    if (child.from >= node.to) return false

    if (!child.node.firstChild) {
      parts.push(state.sliceDoc(child.from, child.to))
    }

    return true
  })

  return parts.join('')
}

function extractLabelContent(state: EditorState, node: SyntaxNodeRef): string {
  const labelArg = node.node.getChild('LabelArgument')?.getChild('ShortTextArgument')?.getChild('ShortArg')
  if (labelArg) {
    return state.sliceDoc(labelArg.from, labelArg.to)
  }
  return ''
}

function extractFigureData(state: EditorState, node: SyntaxNode): {
  imagePaths: string[]
  caption?: string
  label?: string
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

function extractEnvironmentParagraph(
  state: EditorState,
  node: SyntaxNode,
  idCounter: number,
  currentSection: SectionInfo | null
): ExtractedParagraph | null {
  const environmentType = getEnvironmentTypeName(node)
  if (!environmentType) return null

  const paragraph: ExtractedParagraph = {
    id: `env-para-${idCounter}`,
    type: 'environment',
    from: node.from,
    to: node.to,
    text: state.sliceDoc(node.from, node.to),
    environmentType,
  }

  if (node.type.is(tokens.FigureEnvironment)) {
    const figureData = extractFigureData(state, node)
    paragraph.imagePaths = figureData.imagePaths
    paragraph.caption = figureData.caption
    paragraph.label = figureData.label
  } else {
    // Use cursor().iterate() to recursively find Caption and Label nodes
    node.cursor().iterate((child) => {
      if (child.type.is('Caption')) {
        paragraph.caption = extractCaptionText(state, child.node)
      } else if (child.type.is('Label')) {
        paragraph.label = extractLabelContent(state, child)
      }
      return true
    })
  }

  // Priority: caption > section title
  if (paragraph.caption) {
    paragraph.sectionTitle = paragraph.caption
  } else if (currentSection && currentSection.title) {
    paragraph.sectionTitle = currentSection.title
  }
  
  return paragraph
}

function isSectionHeading(node: SyntaxNode): boolean {
  return node.type.is('$Section')
}

function extractNonEnvironmentParagraphs(
  state: EditorState,
  tree: Tree,
  startIdCounter: number,
  environmentRanges: Array<{ from: number; to: number }>,
  sections: SectionInfo[]
): { paragraphs: ExtractedParagraph[], idCounter: number } {
  const paragraphs: ExtractedParagraph[] = []
  let idCounter = startIdCounter

  const doc = state.doc
  const lines: Array<{ number: number; text: string; from: number; to: number }> = []

  for (let i = 1; i <= doc.lines; i++) {
    const line = doc.line(i)
    lines.push({
      number: i,
      text: line.text,
      from: line.from,
      to: line.to,
    })
  }

  let currentParagraphStart: number | null = null
  let currentParagraphLines: Array<{ from: number; to: number }> = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    const isInEnvironment = environmentRanges.some(
      range => line.from >= range.from && line.to <= range.to
    )

    if (isInEnvironment) {
      if (currentParagraphStart !== null && currentParagraphLines.length > 0) {
        const lastLineTo = currentParagraphLines[currentParagraphLines.length - 1].to
        const paragraphText = doc.sliceString(currentParagraphStart, lastLineTo)
        if (paragraphText.trim().length > 0) {
          const section = findSectionForPosition(currentParagraphStart, sections)
          paragraphs.push({
            id: `para-${idCounter++}`,
            type: 'paragraph',
            from: currentParagraphStart,
            to: lastLineTo,
            text: paragraphText,
            sectionTitle: section?.title,
          })
        }
        currentParagraphStart = null
        currentParagraphLines = []
      }
      continue
    }

    const isBlank = line.text.trim().length === 0
    const isComment = isCommentLine(line.text)

    if (isBlank) {
      if (currentParagraphStart !== null && currentParagraphLines.length > 0) {
        const lastLineTo = currentParagraphLines[currentParagraphLines.length - 1].to
        const paragraphText = doc.sliceString(currentParagraphStart, lastLineTo)
        if (paragraphText.trim().length > 0) {
          const section = findSectionForPosition(currentParagraphStart, sections)
          paragraphs.push({
            id: `para-${idCounter++}`,
            type: 'paragraph',
            from: currentParagraphStart,
            to: lastLineTo,
            text: paragraphText,
            sectionTitle: section?.title,
          })
        }
        currentParagraphStart = null
        currentParagraphLines = []
      }
    } else if (currentParagraphStart === null && !isComment) {
      currentParagraphStart = line.from
      currentParagraphLines.push(line)
    } else if (currentParagraphStart !== null) {
      currentParagraphLines.push(line)
    }
  }

  if (currentParagraphStart !== null && currentParagraphLines.length > 0) {
    const lastLineTo = currentParagraphLines[currentParagraphLines.length - 1].to
    const paragraphText = doc.sliceString(currentParagraphStart, lastLineTo)
    if (paragraphText.trim().length > 0) {
      const section = findSectionForPosition(currentParagraphStart, sections)
      paragraphs.push({
        id: `para-${idCounter++}`,
        type: 'paragraph',
        from: currentParagraphStart,
        to: lastLineTo,
        text: paragraphText,
        sectionTitle: section?.title,
      })
    }
  }

  return { paragraphs, idCounter }
}

/**
 * Filter out nested environments, keeping only the outermost ones
 */
function filterOutermostEnvironments(
  ranges: Array<{ from: number; to: number; node: SyntaxNode }>
): Array<{ from: number; to: number; node: SyntaxNode }> {
  // Sort by from position
  const sorted = [...ranges].sort((a, b) => a.from - b.from)
  
  const result: Array<{ from: number; to: number; node: SyntaxNode }> = []
  let lastEnd = -1
  
  for (const range of sorted) {
    // If this environment starts after the last one ended, it's not nested
    if (range.from >= lastEnd) {
      result.push(range)
      lastEnd = range.to
    }
    // Otherwise it's nested inside the previous one, skip it
  }
  
  return result
}

/**
 * Extract section title from a Section node in the syntax tree
 */
function extractSectionTitle(state: EditorState, node: SyntaxNode): string | undefined {
  // Get the full text of the Section node
  const fullText = state.sliceDoc(node.from, node.to)
  
  // Find the first { and match it with the corresponding }
  const startBrace = fullText.indexOf('{')
  if (startBrace === -1) return undefined
  
  // Count braces to find the matching closing brace (handles nested braces)
  let braceCount = 1
  let endBrace = startBrace + 1
  
  while (endBrace < fullText.length && braceCount > 0) {
    const char = fullText[endBrace]
    if (char === '{') {
      braceCount++
    } else if (char === '}') {
      braceCount--
    }
    endBrace++
  }
  
  if (braceCount !== 0) return undefined
  
  // Extract content between braces (excluding the braces themselves)
  const title = fullText.slice(startBrace + 1, endBrace - 1).trim()
  return title || undefined
}

/**
 * Extract pure text from Caption node, skipping \caption command
 */
function extractCaptionText(state: EditorState, captionNode: SyntaxNode): string {
  // Caption structure: CaptionCtrlSeq ... TextArgument
  // TextArgument structure: OpenBrace LongArg CloseBrace
  const argNode = captionNode.getChild('TextArgument')
    || captionNode.getChild('CaptionArgument')
    || captionNode.getChild('Argument')
  
  if (!argNode) {
    // Fallback: try to get content between braces from full text
    const fullText = state.sliceDoc(captionNode.from, captionNode.to)
    const match = fullText.match(/\{([^}]*)\}/)
    return match ? match[1].trim() : ''
  }
  
  // Extract all text from the argument node
  const fullText = state.sliceDoc(argNode.from, argNode.to)
  // Remove surrounding braces and trim
  return fullText.replace(/^\{|\}$/g, '').trim()
}

/**
 * Get section level from node type name
 */
function getSectionLevel(typeName: string): number {
  const levelMap: Record<string, number> = {
    'Book': 0,
    'Part': 1,
    'Chapter': 2,
    'Section': 3,
    'SubSection': 4,
    'SubSubSection': 5,
    'Paragraph': 6,
    'SubParagraph': 7,
  }
  return levelMap[typeName] ?? 99
}

/**
 * Find the section that contains the given position
 * Returns the most recent section before the position (with non-empty title)
 */
function findSectionForPosition(position: number, sections: SectionInfo[]): SectionInfo | null {
  let result: SectionInfo | null = null
  
  for (const section of sections) {
    if (section.from <= position && section.title) {
      result = section
    } else if (section.from > position) {
      break
    }
  }
  
  return result
}

/**
 * Extract all sections from the syntax tree
 */
function extractSectionsFromTree(state: EditorState, tree: Tree): SectionInfo[] {
  const sections: SectionInfo[] = []
  const sectionNodeNames = ['Section', 'SubSection', 'SubSubSection', 'Paragraph', 'SubParagraph', 'Chapter', 'Part', 'Book']
  
  tree.iterate({
    enter: (nodeRef) => {
      if (sectionNodeNames.includes(nodeRef.node.type.name)) {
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

function isCommentLine(lineText: string): boolean {
  return /^\s*%/.test(lineText)
}

interface SectionInfo {
  title?: string
  level: number
  from: number
  to: number
}

export function useParagraphExtraction(
  state: EditorState
): ExtractedParagraph[] {
  const [retryCount, setRetryCount] = useState(0)
  const MAX_RETRIES = 10

  const paragraphs = useMemo(() => {
    if (!state) return []

    const tree = ensureSyntaxTree(state, state.doc.length, 100)
    if (!tree) return []

    // Step 1: Extract all sections from syntax tree (efficient!)
    const sections = extractSectionsFromTree(state, tree)

    // Step 2: Identify all environment ranges
    const allEnvironmentRanges: Array<{ from: number; to: number; node: SyntaxNode }> = []
    tree.iterate({
      enter: (nodeRef) => {
        if (isContentEnvironment(nodeRef.node)) {
          allEnvironmentRanges.push({ 
            from: nodeRef.from, 
            to: nodeRef.to,
            node: nodeRef.node
          })
        }
        return true
      },
    })

    // Filter out nested environments (keep only outermost)
    const environmentRanges = filterOutermostEnvironments(allEnvironmentRanges)

    // Step 3: Extract all paragraphs with section info
    let paragraphIdCounter = 0
    const result: ExtractedParagraph[] = []

    // Extract environment paragraphs (using filtered ranges)
    environmentRanges.forEach(({ node }) => {
      const section = findSectionForPosition(node.from, sections)
      const envParagraph = extractEnvironmentParagraph(
        state,
        node,
        paragraphIdCounter++,
        section
      )
      if (envParagraph) {
        result.push(envParagraph)
      }
    })

    // Extract non-environment paragraphs
    const { paragraphs: nonEnvParagraphs, idCounter: finalCounter } = extractNonEnvironmentParagraphs(
      state,
      tree,
      paragraphIdCounter,
      environmentRanges.map(r => ({ from: r.from, to: r.to })),
      sections
    )
    result.push(...nonEnvParagraphs)

    result.sort((a, b) => a.from - b.from)

    return result
  }, [state, retryCount])

  useEffect(() => {
    if (!state || retryCount >= MAX_RETRIES) return
    if (retryCount >= MAX_RETRIES) return

    const tree = ensureSyntaxTree(state, state.doc.length, 0)
    if (!tree) {
      const timer = setTimeout(() => {
        setRetryCount(c => c + 1)
      }, 100)
      return () => clearTimeout(timer)
    }
  }, [state, retryCount])

  return paragraphs
}
