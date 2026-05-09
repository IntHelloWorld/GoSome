import { SyntaxNode, SyntaxNodeRef, Tree } from '@lezer/common'
import { parser } from '../../source-editor/lezer-latex/latex.mjs'
import * as tokens from '../../source-editor/lezer-latex/latex.terms.mjs'
import type { IncludedFileInfo } from '../types/document-extraction'
import type { ExtractedParagraph } from '../types/extracted-paragraph'
import type { SectionInfo } from '../types/extracted-section'
import {
  findCompleteUncommentedLatexEnvironments,
  isPositionInLatexLineComment,
} from './latex-comments'
import { findContentRegions } from './paragraph-markers'
import { parseSectionMarker } from './section-markers'

export interface LatexExtractionContext {
  text: string
  tree: Tree
  docId?: string
}

export interface LatexExtractionState {
  sections: SectionInfo[]
  paragraphs: ExtractedParagraph[]
  includedFiles: IncludedFileInfo[]
}

export interface LatexStructureExtractor {
  name: string
  extract: (
    context: LatexExtractionContext,
    state: LatexExtractionState
  ) => void
}

function hashText(text: string): string {
  let hash = 0
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash
  }
  return Math.abs(hash).toString(36)
}

function createGeneratedParagraphId(docId: string, prefix: string, seed: string) {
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
  'algorithm',
  'algorithm2e',
  'algorithmic',
  'abstract',
  'lstlisting',
  'minted',
  'figure*',
  'table*',
])

const STARRED_ENV_TYPE_MAP: Record<string, string> = {
  'figure*': 'figure',
  'table*': 'table',
}

const SECTION_LEVEL_MAP: Record<string, number> = {
  Book: 0,
  Part: 1,
  Chapter: 2,
  Section: 3,
  SubSection: 4,
  SubSubSection: 5,
  Paragraph: 6,
  SubParagraph: 7,
}

const SECTION_NODE_NAMES = new Set(Object.keys(SECTION_LEVEL_MAP))

export function parseLatex(text: string): Tree {
  return parser.parse(text)
}

export function createLatexExtractionContext(params: {
  text: string
  tree?: Tree
  docId?: string
}): LatexExtractionContext {
  return {
    text: params.text,
    tree: params.tree ?? parseLatex(params.text),
    docId: params.docId,
  }
}

function isBlockEnvironment(node: SyntaxNode, text: string): boolean {
  if (BLOCK_ENVIRONMENTS.has(node.type.id)) return true
  if (
    node.type.id === tokens.Environment ||
    node.type.id === tokens.KnownEnvironment
  ) {
    const beginEnv = node.getChild('BeginEnv')
    if (beginEnv) {
      const beginText = text.slice(beginEnv.from, beginEnv.to)
      const match = beginText.match(/\\begin\s*\{([^{}]+)\}/)
      if (match && GENERIC_BLOCK_ENV_NAMES.has(match[1].trim())) return true
    }
  }
  return false
}

function hasUncommentedEnvironmentBounds(node: SyntaxNode, text: string) {
  const beginEnv = node.getChild('BeginEnv')
  const endEnv = node.getChild('EndEnv')

  return (
    !!beginEnv &&
    !!endEnv &&
    !isPositionInLatexLineComment(text, beginEnv.from) &&
    !isPositionInLatexLineComment(text, endEnv.from)
  )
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
  const argNode =
    captionNode.getChild('TextArgument') ||
    captionNode.getChild('CaptionArgument') ||
    captionNode.getChild('Argument')
  if (!argNode) {
    const fullText = text.slice(captionNode.from, captionNode.to)
    const match = fullText.match(/\{([^}]*)\}/)
    return match ? match[1].trim() : ''
  }
  const fullText = text.slice(argNode.from, argNode.to)
  return fullText.replace(/^\{|\}$/g, '').trim()
}

function extractLabelContent(text: string, node: SyntaxNodeRef): string {
  const labelArg = node.node
    .getChild('LabelArgument')
    ?.getChild('ShortTextArgument')
    ?.getChild('ShortArg')
  if (labelArg) return text.slice(labelArg.from, labelArg.to)
  return ''
}

function extractFigureData(
  text: string,
  node: SyntaxNode
): { imagePaths: string[]; caption?: string; label?: string } {
  const imagePaths: string[] = []
  let caption: string | undefined
  let label: string | undefined
  node.cursor().iterate(child => {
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

function extractSectionTitle(text: string, node: SyntaxNode): string | undefined {
  const sectioningCmd = node.getChild('SectioningCommand')
  if (sectioningCmd) {
    const sectioningArg = sectioningCmd.getChild('SectioningArgument')
    if (sectioningArg) {
      const inner = text.slice(sectioningArg.from + 1, sectioningArg.to - 1).trim()
      return inner || undefined
    }
  }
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

function createGeneratedSectionId(seed: string) {
  return `wf_unstable_sec_${hashText(`section:${seed}`)}`
}

function getLineEnd(text: string, index: number) {
  const lineEnd = text.indexOf('\n', index)
  return lineEnd === -1 ? text.length : lineEnd
}

function extractSectionMarker(
  text: string,
  sectionTo: number
): Pick<SectionInfo, 'id' | 'markerFrom' | 'markerTo'> | null {
  const sectionLineEnd = getLineEnd(text, sectionTo)
  if (sectionLineEnd === text.length) {
    return null
  }

  const markerFrom = sectionLineEnd + 1
  const markerTo = getLineEnd(text, markerFrom)
  const markerText = text.slice(markerFrom, markerTo)
  const marker = parseSectionMarker(markerText)
  if (!marker) {
    return null
  }

  return {
    id: marker.id,
    markerFrom,
    markerTo,
  }
}

function findSectionForPosition(
  position: number,
  sections: SectionInfo[]
): SectionInfo | null {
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

function extractSections(context: LatexExtractionContext): SectionInfo[] {
  const { text, tree } = context
  const sections: SectionInfo[] = []
  tree.iterate({
    enter: nodeRef => {
      if (SECTION_NODE_NAMES.has(nodeRef.node.type.name)) {
        const sectionCommandNode =
          nodeRef.node.getChild('SectioningCommand') ?? nodeRef.node
        const title = extractSectionTitle(text, nodeRef.node)
        if (title) {
          const sectionCommandTo = sectionCommandNode.to
          const marker = extractSectionMarker(text, sectionCommandTo)
          sections.push({
            id:
              marker?.id ??
              createGeneratedSectionId(
                `${nodeRef.node.type.name}:${nodeRef.from}:${title}`
              ),
            title,
            level: SECTION_LEVEL_MAP[nodeRef.node.type.name] ?? 99,
            from: nodeRef.from,
            to: sectionCommandTo,
            markerFrom: marker?.markerFrom,
            markerTo: marker?.markerTo,
          })
        }
      }
      return true
    },
  })
  return sections
}

export function extractSectionsFromTree(text: string, tree: Tree): SectionInfo[] {
  return extractSections(createLatexExtractionContext({ text, tree }))
}

function extractBlockEnvironments(
  context: LatexExtractionContext,
  sections: SectionInfo[],
  docId: string
): ExtractedParagraph[] {
  const { text, tree } = context
  const environments: ExtractedParagraph[] = []
  const generatedIdOccurrences = new Map<string, number>()
  const taggedRegions = findContentRegions(text).filter(
    region => region.type === 'figure' || region.type === 'table'
  )
  const completeFigureRanges = findCompleteUncommentedLatexEnvironments(
    text,
    'figure\\*?'
  )
  const completeTableRanges = findCompleteUncommentedLatexEnvironments(
    text,
    'table\\*?'
  )

  tree.iterate({
    enter(nodeRef) {
      if (
        nodeRef.type.name.includes('Environment') &&
        nodeRef.type.name !== 'DocumentEnvironment' &&
        hasUncommentedEnvironmentBounds(nodeRef.node, text) &&
        isBlockEnvironment(nodeRef.node, text)
      ) {
        const envType = getEnvironmentNameFromNode(text, nodeRef.node)
        const completeTypedEnvironmentRanges =
          envType === 'figure'
            ? completeFigureRanges
            : envType === 'table'
              ? completeTableRanges
              : null
        if (
          completeTypedEnvironmentRanges &&
          !completeTypedEnvironmentRanges.some(
            range => range.from === nodeRef.from && range.to === nodeRef.to
          )
        ) {
          return true
        }

        const taggedRegion = taggedRegions.find(
          region =>
            region.from <= nodeRef.from &&
            region.to >= nodeRef.to &&
            ((region.type === 'figure' && envType === 'figure') ||
              (region.type === 'table' && envType === 'table'))
        )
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
          id:
            taggedRegion?.id ??
            ensureUniqueGeneratedId(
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
          nodeRef.node.cursor().iterate(child => {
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
        return false
      }
      return true
    },
  })

  return environments
}

function regionContainsSectionNode(
  from: number,
  to: number,
  sections: SectionInfo[]
): boolean {
  let lo = 0
  let hi = sections.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (sections[mid].from < from) lo = mid + 1
    else hi = mid
  }
  return lo < sections.length && sections[lo].from < to
}

export function extractParagraphsFromMarkers(
  text: string,
  tree: Tree,
  sections: SectionInfo[],
  docId: string
): ExtractedParagraph[] {
  return extractParagraphs(
    createLatexExtractionContext({ text, tree, docId }),
    sections
  )
}

function extractParagraphs(
  context: LatexExtractionContext,
  sections: SectionInfo[]
): ExtractedParagraph[] {
  const { text, docId } = context
  const regions = findContentRegions(text)
  const paragraphs: ExtractedParagraph[] = []

  for (const region of regions) {
    if (region.type !== 'paragraph') {
      continue
    }
    const regionText = text.slice(region.from, region.to)
    const trimmed = regionText.trim()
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

  const environments = extractBlockEnvironments(
    context,
    sections,
    docId ?? 'document'
  )
  const result = [...paragraphs, ...environments]
  result.sort((a, b) => a.from - b.from)
  return result
}

export const sectionStructureExtractor: LatexStructureExtractor = {
  name: 'sections',
  extract(context, state) {
    state.sections = extractSections(context)
  },
}

export const paragraphStructureExtractor: LatexStructureExtractor = {
  name: 'paragraphs',
  extract(context, state) {
    state.paragraphs = extractParagraphs(context, state.sections)
  },
}

export const coreLatexStructureExtractors: LatexStructureExtractor[] = [
  sectionStructureExtractor,
  paragraphStructureExtractor,
]

export function createLatexStructureExtractors(
  extraExtractors: LatexStructureExtractor[] = []
) {
  return [...coreLatexStructureExtractors, ...extraExtractors]
}

function createLatexExtractionState(
  initialState?: Partial<LatexExtractionState>
): LatexExtractionState {
  return {
    sections: initialState?.sections ?? [],
    paragraphs: initialState?.paragraphs ?? [],
    includedFiles: initialState?.includedFiles ?? [],
  }
}

export function extractLatexStructure(params: {
  text: string
  docId?: string
  tree?: Tree
  extractors?: LatexStructureExtractor[]
  initialState?: Partial<LatexExtractionState>
}): LatexExtractionState {
  const context = createLatexExtractionContext(params)
  const state = createLatexExtractionState(params.initialState)

  for (const extractor of params.extractors ?? coreLatexStructureExtractors) {
    extractor.extract(context, state)
  }

  return state
}
