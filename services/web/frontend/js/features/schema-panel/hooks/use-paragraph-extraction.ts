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
  tokens.TabularEnvironment,
])

const ENVIRONMENT_TYPE_MAP: Record<number, string> = {
  [tokens.FigureEnvironment]: 'figure',
  [tokens.TableEnvironment]: 'table',
  [tokens.EquationEnvironment]: 'equation',
  [tokens.EquationArrayEnvironment]: 'equation-array',
  [tokens.VerbatimEnvironment]: 'verbatim',
  [tokens.TikzPictureEnvironment]: 'tikzpicture',
  [tokens.TabularEnvironment]: 'tabular',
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
      caption = extractTextContent(state, child)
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
  idCounter: number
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
    const captionNode = node.getChild('Caption')
    if (captionNode) {
      paragraph.caption = extractTextContent(state, { node: captionNode, from: captionNode.from, to: captionNode.to })
    }

    const labelNode = node.getChild('Label')
    if (labelNode) {
      paragraph.label = extractLabelContent(state, { node: labelNode, from: labelNode.from, to: labelNode.to })
    }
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
  environmentRanges: { from: number; to: number }[]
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
      if (currentParagraphStart !== null) {
        const paragraphText = doc.sliceString(currentParagraphStart, line.to)
        if (paragraphText.trim().length > 0) {
          paragraphs.push({
            id: `para-${idCounter++}`,
            type: 'paragraph',
            from: currentParagraphStart,
            to: line.to,
            text: paragraphText,
          })
        }
        currentParagraphStart = null
        currentParagraphLines = []
      }
      continue
    }

    const isBlank = line.text.trim().length === 0
    const isSection = isSectionCommandLine(line.text)
    const isComment = isCommentLine(line.text)

    if (isBlank || isSection) {
      if (currentParagraphStart !== null) {
        const paragraphText = doc.sliceString(currentParagraphStart, line.to)
        if (paragraphText.trim().length > 0) {
          paragraphs.push({
            id: `para-${idCounter++}`,
            type: 'paragraph',
            from: currentParagraphStart,
            to: line.to,
            text: paragraphText,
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

  if (currentParagraphStart !== null) {
    const paragraphText = doc.sliceString(currentParagraphStart, doc.length)
    if (paragraphText.trim().length > 0) {
      paragraphs.push({
        id: `para-${idCounter++}`,
        type: 'paragraph',
        from: currentParagraphStart,
        to: doc.length,
        text: paragraphText,
      })
    }
  }

  return { paragraphs, idCounter }
}

function isSectionCommandLine(lineText: string): boolean {
  return /^\\(section|subsection|subsubsection|paragraph|subparagraph|chapter|part)\b/.test(lineText.trim())
}

function isCommentLine(lineText: string): boolean {
  return /^\s*%/.test(lineText)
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

    let paragraphIdCounter = 0
    const result: ExtractedParagraph[] = []
    const environmentRanges: { from: number; to: number }[] = []

    tree.iterate({
      enter: (node) => {
        if (isContentEnvironment(node.node)) {
          const envParagraph = extractEnvironmentParagraph(state, node.node, paragraphIdCounter++)
          if (envParagraph) {
            result.push(envParagraph)
            environmentRanges.push({ from: node.from, to: node.to })
          }
          return false
        }
        return true
      },
    })

    const { paragraphs: nonEnvParagraphs } = extractNonEnvironmentParagraphs(
      state,
      tree,
      paragraphIdCounter,
      environmentRanges
    )
    result.push(...nonEnvParagraphs)

    result.sort((a, b) => a.from - b.from)

    return result
  }, [state, retryCount])

  useEffect(() => {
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
