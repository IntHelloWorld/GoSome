import { Tree } from '@lezer/common'
import { parser } from '../../source-editor/lezer-latex/latex.mjs'
import {
  LatexStructureExtractionVisitor,
  type LatexStructureExtractionVisitorOptions,
} from './latex-structure-extraction-visitor'
import type { LatexExtractionState } from './latex-structure-types'

export type {
  LatexExtractionState,
} from './latex-structure-types'

export type LatexStructureIncludeOptions =
  LatexStructureExtractionVisitorOptions['includeOptions']

export function parseLatex(text: string): Tree {
  return parser.parse(text)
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

function extractCoreLatexStructure(params: {
  text: string
  docId?: string
  tree: Tree
  includeOptions?: LatexStructureIncludeOptions
  initialState?: Partial<LatexExtractionState>
  extractSections?: boolean
  extractParagraphs?: boolean
}) {
  return new LatexStructureExtractionVisitor(params).extract()
}

export function extractLatexStructure(params: {
  text: string
  docId?: string
  tree?: Tree
  includeOptions?: LatexStructureIncludeOptions
  initialState?: Partial<LatexExtractionState>
  extractCore?: boolean
}): LatexExtractionState {
  const context = {
    text: params.text,
    tree: params.tree ?? parseLatex(params.text),
    docId: params.docId,
  }
  if (params.extractCore === false) {
    const state = createLatexExtractionState(params.initialState)
    if (!params.includeOptions) return state

    return extractCoreLatexStructure({
      ...context,
      includeOptions: params.includeOptions,
      initialState: state,
      extractSections: false,
      extractParagraphs: false,
    })
  }

  return extractCoreLatexStructure({
    ...context,
    includeOptions: params.includeOptions,
    initialState: params.initialState,
  })
}
