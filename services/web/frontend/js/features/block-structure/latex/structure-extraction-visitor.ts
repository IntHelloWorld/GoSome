import { SyntaxNode, SyntaxNodeRef, Tree } from '@lezer/common'
import * as tokens from '../../source-editor/lezer-latex/latex.terms.mjs'
import type { IncludedFileInfo } from '../model/document-extraction'
import type { ExtractedParagraph } from '../model/extracted-paragraph'
import type { SectionInfo } from '../model/extracted-section'
import {
  findCompleteUncommentedLatexEnvironments,
  isPositionInLatexLineComment,
} from './comments'
import { extractIncludedFileMarkers } from '../markers/include-markers'
import type { IncludeExtractorCandidate } from './include-commands'
import { findContentRegions } from '../markers/paragraph-markers'
import { parseSectionMarker } from '../markers/section-markers'
import type { LatexExtractionState } from './structure-types'

export interface LatexStructureIncludeOptions {
  hostPath: string
  candidates: IncludeExtractorCandidate[]
}

export interface LatexStructureExtractionVisitorOptions {
  text: string
  tree: Tree
  docId?: string
  includeOptions?: LatexStructureIncludeOptions
  initialState?: Partial<LatexExtractionState>
  extractSections?: boolean
  extractParagraphs?: boolean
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

function createLatexExtractionState(
  initialState?: Partial<LatexExtractionState>,
  options: { extractSections: boolean } = { extractSections: true }
): LatexExtractionState {
  return {
    sections: options.extractSections ? [] : (initialState?.sections ?? []),
    paragraphs: initialState?.paragraphs ?? [],
    includedFiles: initialState?.includedFiles ?? [],
  }
}

export class LatexStructureExtractionVisitor {
  private readonly text: string
  private readonly tree: Tree
  private readonly includeOptions?: LatexStructureIncludeOptions
  private readonly extractSectionsEnabled: boolean
  private readonly extractParagraphsEnabled: boolean
  private readonly state: LatexExtractionState
  private readonly contentRegions: ReturnType<typeof findContentRegions>
  private readonly taggedBlockRegions: ReturnType<typeof findContentRegions>
  private readonly completeFigureRanges: ReturnType<
    typeof findCompleteUncommentedLatexEnvironments
  >
  private readonly completeTableRanges: ReturnType<
    typeof findCompleteUncommentedLatexEnvironments
  >
  private readonly environments: ExtractedParagraph[] = []

  constructor(options: LatexStructureExtractionVisitorOptions) {
    this.text = options.text
    this.tree = options.tree
    this.includeOptions = options.includeOptions
    this.extractSectionsEnabled = options.extractSections ?? true
    this.extractParagraphsEnabled = options.extractParagraphs ?? true
    this.state = createLatexExtractionState(options.initialState, {
      extractSections: this.extractSectionsEnabled,
    })
    this.contentRegions = findContentRegions(options.text)
    this.taggedBlockRegions = this.contentRegions.filter(
      region => region.type === 'figure' || region.type === 'table'
    )
    this.completeFigureRanges = findCompleteUncommentedLatexEnvironments(
      options.text,
      'figure\\*?'
    )
    this.completeTableRanges = findCompleteUncommentedLatexEnvironments(
      options.text,
      'table\\*?'
    )
  }

  extract(): LatexExtractionState {
    if (this.extractSectionsEnabled || this.extractParagraphsEnabled) {
      this.tree.iterate({
        enter: nodeRef => this.visitNode(nodeRef),
      })
    }
    if (this.extractParagraphsEnabled) {
      this.state.paragraphs = this.extractParagraphs()
    }
    this.state.includedFiles = [
      ...this.state.includedFiles,
      ...this.extractIncludedFiles(),
    ]
    return this.state
  }

  private visitNode(nodeRef: SyntaxNodeRef) {
    if (
      this.extractSectionsEnabled &&
      SECTION_NODE_NAMES.has(nodeRef.node.type.name)
    ) {
      this.visitSection(nodeRef)
      return true
    }

    if (this.extractParagraphsEnabled && this.isEnvironmentNode(nodeRef)) {
      this.visitEnvironment(nodeRef)
      return false
    }

    return true
  }

  private visitSection(nodeRef: SyntaxNodeRef) {
    const sectionCommandNode =
      nodeRef.node.getChild('SectioningCommand') ?? nodeRef.node
    const title = extractSectionTitle(this.text, nodeRef.node)
    if (!title) return

    const sectionCommandTo = sectionCommandNode.to
    const marker = extractSectionMarker(this.text, sectionCommandTo)
    this.state.sections.push({
      id: marker?.id,
      title,
      level: SECTION_LEVEL_MAP[nodeRef.node.type.name] ?? 99,
      from: nodeRef.from,
      to: sectionCommandTo,
      markerFrom: marker?.markerFrom,
      markerTo: marker?.markerTo,
    })
  }

  private isEnvironmentNode(nodeRef: SyntaxNodeRef) {
    return (
      nodeRef.type.name.includes('Environment') &&
      nodeRef.type.name !== 'DocumentEnvironment' &&
      hasUncommentedEnvironmentBounds(nodeRef.node, this.text) &&
      isBlockEnvironment(nodeRef.node, this.text)
    )
  }

  private visitEnvironment(nodeRef: SyntaxNodeRef) {
    const envType = getEnvironmentNameFromNode(this.text, nodeRef.node)
    const completeTypedEnvironmentRanges =
      envType === 'figure'
        ? this.completeFigureRanges
        : envType === 'table'
          ? this.completeTableRanges
          : null

    if (
      completeTypedEnvironmentRanges &&
      !completeTypedEnvironmentRanges.some(
        range => range.from === nodeRef.from && range.to === nodeRef.to
      )
    ) {
      return
    }

    const taggedRegion = this.taggedBlockRegions.find(
      region =>
        region.from <= nodeRef.from &&
        region.to >= nodeRef.to &&
        ((region.type === 'figure' && envType === 'figure') ||
          (region.type === 'table' && envType === 'table'))
    )
    const section = findSectionForPosition(nodeRef.from, this.state.sections)
    const isFigureEnvironment =
      nodeRef.type.id === tokens.FigureEnvironment || envType === 'figure'
    const figureData = isFigureEnvironment
      ? extractFigureData(this.text, nodeRef.node)
      : null
    const envParagraph: ExtractedParagraph = {
      id: taggedRegion?.id,
      type: 'environment',
      from: nodeRef.from,
      to: nodeRef.to,
      text: this.text.slice(nodeRef.from, nodeRef.to),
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
          envParagraph.caption = extractCaptionText(this.text, child.node)
        } else if (child.type.is('Label')) {
          envParagraph.label = extractLabelContent(this.text, child)
        }
        return true
      })
    }

    if (envParagraph.caption) envParagraph.sectionTitle = envParagraph.caption
    this.environments.push(envParagraph)
  }

  private extractParagraphs() {
    const paragraphs: ExtractedParagraph[] = []

    for (const region of this.contentRegions) {
      if (region.type !== 'paragraph') {
        continue
      }
      const section = findSectionForPosition(region.from, this.state.sections)
      paragraphs.push({
        id: region.id,
        type: 'paragraph',
        from: region.from,
        to: region.to,
        text: this.text.slice(region.from, region.to).trim(),
        sectionTitle: section?.title,
        sectionLevel: section?.level,
        containsSectionCommand: regionContainsSectionNode(
          region.from,
          region.to,
          this.state.sections
        ),
      })
    }

    const result = [...paragraphs, ...this.environments]
    result.sort((a, b) => a.from - b.from)
    return result
  }

  private extractIncludedFiles(): IncludedFileInfo[] {
    if (!this.includeOptions) return []

    return extractIncludedFileMarkers(
      this.text,
      this.includeOptions.hostPath,
      this.includeOptions.candidates,
      this.tree
    ).map(match => ({
      docId: match.docId,
      markerId: match.markerId,
      from: match.from,
      to: match.to,
    }))
  }
}
