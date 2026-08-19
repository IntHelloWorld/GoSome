import {
  Annotation,
  EditorSelection,
  EditorState,
  Prec,
  RangeSet,
  RangeSetBuilder,
  StateField,
  Transaction,
} from '@codemirror/state'
import {
  Decoration,
  DecorationSet,
  EditorView,
  GutterMarker,
  ViewPlugin,
  ViewUpdate,
  WidgetType,
  gutterLineClass,
  keymap,
} from '@codemirror/view'
import { composerGeneratedSourceAnnotation } from '@/features/composer/utils/composer-editor-annotations'
import {
  isIncludeMarkerLine,
  isSectionMarkerLine,
  parseBlockEnvironmentEndMarker,
  parseBlockEnvironmentStartMarker,
  parseContentEndMarker,
  parseContentStartMarker,
} from '@/features/block-structure/markers'
import { requestFigurePreview } from '@/features/schema-panel/utils/figure-preview'

const composerMarkerMutation = Annotation.define<boolean>()

const hiddenGutterMarker = new (class extends GutterMarker {
  elementClass = 'ol-cm-composer-hidden-gutter'
})()

interface MarkerLineRange {
  from: number
  to: number
}

interface ComposerParagraphRange {
  id: string
  type: 'paragraph' | 'figure' | 'table'
  previewPath: string | null
  markerLines: MarkerLineRange[]
  contentFrom: number
  contentTo: number
  deleteFrom: number
  deleteTo: number
}

interface SectionMarkerRange {
  markerLine: MarkerLineRange
}

interface IncludeMarkerRange {
  markerLine: MarkerLineRange
}

function parseComposerBlockStartMarker(lineText: string) {
  return (
    parseContentStartMarker(lineText) ??
    parseBlockEnvironmentStartMarker(lineText)
  )
}

function parseComposerBlockEndMarker(lineText: string) {
  return (
    parseContentEndMarker(lineText) ?? parseBlockEnvironmentEndMarker(lineText)
  )
}

class ComposerParagraphControlsWidget extends WidgetType {
  constructor(
    private readonly paragraph: Pick<
      ComposerParagraphRange,
      | 'id'
      | 'type'
      | 'previewPath'
      | 'contentFrom'
      | 'contentTo'
      | 'deleteFrom'
      | 'deleteTo'
      | 'markerLines'
    >
  ) {
    super()
  }

  eq(other: ComposerParagraphControlsWidget) {
    return (
      this.paragraph.id === other.paragraph.id &&
      this.paragraph.type === other.paragraph.type &&
      this.paragraph.previewPath === other.paragraph.previewPath &&
      this.paragraph.contentFrom === other.paragraph.contentFrom &&
      this.paragraph.contentTo === other.paragraph.contentTo &&
      this.paragraph.deleteFrom === other.paragraph.deleteFrom &&
      this.paragraph.deleteTo === other.paragraph.deleteTo
    )
  }

  toDOM(view: EditorView) {
    const wrap = document.createElement('span')
    wrap.className = 'ol-cm-composer-controls'

    const figurePreviewPath = this.paragraph.previewPath
    if (figurePreviewPath) {
      const previewLabel = view.state.phrase('preview')
      const previewButton = document.createElement('button')
      previewButton.type = 'button'
      previewButton.className =
        'ol-cm-composer-controls-button ol-cm-composer-controls-button--preview'
      previewButton.textContent = previewLabel
      previewButton.title = previewLabel
      previewButton.setAttribute('aria-label', previewLabel)
      previewButton.addEventListener('click', event => {
        event.preventDefault()
        event.stopPropagation()
        requestFigurePreview(figurePreviewPath)
      })
      wrap.appendChild(previewButton)
      wrap.appendChild(createControlsSeparator())
    }

    const deleteLabel = view.state.phrase('delete')
    const deleteButton = document.createElement('button')
    deleteButton.type = 'button'
    deleteButton.className =
      'ol-cm-composer-controls-button ol-cm-composer-controls-button--delete'
    deleteButton.textContent = deleteLabel
    deleteButton.title = deleteLabel
    deleteButton.setAttribute('aria-label', deleteLabel)
    deleteButton.addEventListener('click', event => {
      event.preventDefault()
      event.stopPropagation()

      view.dispatch({
        changes: {
          from: this.paragraph.deleteFrom,
          to: this.paragraph.deleteTo,
          insert: '',
        },
        annotations: composerMarkerMutation.of(true),
      })
    })
    wrap.appendChild(deleteButton)

    wrap.appendChild(createControlsSeparator())

    const unlinkLabel = view.state.phrase('unlink')
    const unlinkButton = document.createElement('button')
    unlinkButton.type = 'button'
    unlinkButton.className =
      'ol-cm-composer-controls-button ol-cm-composer-controls-button--unlink'
    unlinkButton.textContent = unlinkLabel
    unlinkButton.title = unlinkLabel
    unlinkButton.setAttribute('aria-label', unlinkLabel)
    unlinkButton.addEventListener('click', event => {
      event.preventDefault()
      event.stopPropagation()

      view.dispatch({
        changes: [
          {
            from: this.paragraph.markerLines[1].from,
            to: this.paragraph.markerLines[1].to,
            insert: '',
          },
          {
            from: this.paragraph.markerLines[0].from,
            to: this.paragraph.markerLines[0].to,
            insert: '',
          },
        ],
        annotations: composerMarkerMutation.of(true),
      })
    })
    wrap.appendChild(unlinkButton)

    return wrap
  }

  ignoreEvent() {
    return false
  }
}

function createControlsSeparator() {
  const separator = document.createElement('span')
  separator.className = 'ol-cm-composer-controls-separator'
  separator.textContent = '|'
  separator.setAttribute('aria-hidden', 'true')
  return separator
}

function getComposerFigurePreviewPath(
  state: EditorState,
  paragraph: Pick<ComposerParagraphRange, 'type' | 'contentFrom' | 'contentTo'>
) {
  if (paragraph.type !== 'figure') {
    return null
  }

  const content = state.doc.sliceString(
    paragraph.contentFrom,
    paragraph.contentTo
  )
  const match = content.match(
    /\\(?:includegraphics|includesvg)(?:\s*\[[^\]]*])?\s*\{([^{}]+)\}/
  )
  const path = match?.[1]?.trim()
  return path || null
}

function getProtectedLineEnd(state: EditorState, lineTo: number) {
  return lineTo < state.doc.length ? lineTo + 1 : lineTo
}

function getComposerParagraphRanges(
  state: EditorState
): ComposerParagraphRange[] {
  const paragraphs: ComposerParagraphRange[] = []
  let currentStart:
    | {
        id: string
        type: ComposerParagraphRange['type']
        markerLine: MarkerLineRange
      }
    | null = null

  for (let lineNumber = 1; lineNumber <= state.doc.lines; lineNumber++) {
    const line = state.doc.line(lineNumber)
    const startMarker = parseComposerBlockStartMarker(line.text)

    if (startMarker) {
      currentStart = {
        id: startMarker.id,
        type: 'type' in startMarker ? startMarker.type : 'paragraph',
        markerLine: {
          from: line.from,
          to: getProtectedLineEnd(state, line.to),
        },
      }
      continue
    }

    const endMarker = parseComposerBlockEndMarker(line.text)
    if (!currentStart || !endMarker || endMarker.id !== currentStart.id) {
      continue
    }

    const endMarkerLine = {
      from: line.from,
      to: getProtectedLineEnd(state, line.to),
    }
    const contentFrom = currentStart.markerLine.to
    const contentTo = line.from > contentFrom ? line.from - 1 : contentFrom

    const paragraph: ComposerParagraphRange = {
      id: currentStart.id,
      type: currentStart.type,
      previewPath: null,
      markerLines: [currentStart.markerLine, endMarkerLine],
      contentFrom,
      contentTo,
      deleteFrom: currentStart.markerLine.from,
      deleteTo: endMarkerLine.to,
    }
    paragraph.previewPath = getComposerFigurePreviewPath(state, paragraph)
    paragraphs.push(paragraph)

    currentStart = null
  }

  return paragraphs
}

function getSectionMarkerRanges(state: EditorState): SectionMarkerRange[] {
  const markers: SectionMarkerRange[] = []

  for (let lineNumber = 1; lineNumber <= state.doc.lines; lineNumber++) {
    const line = state.doc.line(lineNumber)

    if (!isSectionMarkerLine(line.text)) {
      continue
    }

    markers.push({
      markerLine: {
        from: line.from,
        to: getProtectedLineEnd(state, line.to),
      },
    })
  }

  return markers
}

function getIncludeMarkerRanges(state: EditorState): IncludeMarkerRange[] {
  const markers: IncludeMarkerRange[] = []

  for (let lineNumber = 1; lineNumber <= state.doc.lines; lineNumber++) {
    const line = state.doc.line(lineNumber)

    if (!isIncludeMarkerLine(line.text)) {
      continue
    }

    markers.push({
      markerLine: {
        from: line.from,
        to: getProtectedLineEnd(state, line.to),
      },
    })
  }

  return markers
}

function buildDecorationSet(state: EditorState): DecorationSet {
  const ranges = []

  for (const paragraph of getComposerParagraphRanges(state)) {
    for (const markerLine of paragraph.markerLines) {
      ranges.push({
        from: markerLine.from,
        to: markerLine.from,
        value: Decoration.line({
          class:
            markerLine === paragraph.markerLines[0]
              ? 'ol-cm-composer-controls-line'
              : 'ol-cm-composer-marker-line',
        }),
      })

      ranges.push({
        from: markerLine.from,
        to: markerLine.to - (markerLine.to > markerLine.from ? 1 : 0),
        value: Decoration.mark({ class: 'ol-cm-composer-marker-text' }),
      })
    }

    if (paragraph.contentTo >= paragraph.contentFrom) {
      let linePos = paragraph.contentFrom
      while (linePos <= paragraph.contentTo) {
        const line = state.doc.lineAt(linePos)
        ranges.push({
          from: line.from,
          to: line.from,
          value: Decoration.line({ class: 'ol-cm-composer-paragraph-line' }),
        })

        if (line.to >= paragraph.contentTo) {
          break
        }

        linePos = line.to + 1
      }
    }

    ranges.push({
      from: paragraph.markerLines[0].from,
      to: paragraph.markerLines[0].to - 1,
      value: Decoration.replace({
        widget: new ComposerParagraphControlsWidget(paragraph),
        inclusive: false,
      }),
    })
  }

  for (const sectionMarker of getSectionMarkerRanges(state)) {
    ranges.push({
      from: sectionMarker.markerLine.from,
      to: sectionMarker.markerLine.from,
      value: Decoration.line({ class: 'ol-cm-composer-marker-line' }),
    })

    ranges.push({
      from: sectionMarker.markerLine.from,
      to:
        sectionMarker.markerLine.to -
        (sectionMarker.markerLine.to > sectionMarker.markerLine.from ? 1 : 0),
      value: Decoration.mark({ class: 'ol-cm-composer-marker-text' }),
    })
  }

  for (const includeMarker of getIncludeMarkerRanges(state)) {
    ranges.push({
      from: includeMarker.markerLine.from,
      to: includeMarker.markerLine.from,
      value: Decoration.line({ class: 'ol-cm-composer-marker-line' }),
    })

    ranges.push({
      from: includeMarker.markerLine.from,
      to:
        includeMarker.markerLine.to -
        (includeMarker.markerLine.to > includeMarker.markerLine.from ? 1 : 0),
      value: Decoration.mark({ class: 'ol-cm-composer-marker-text' }),
    })
  }

  return Decoration.set(
    ranges.map(range => range.value.range(range.from, range.to)),
    true
  )
}

function buildProtectedRangeSet(state: EditorState): RangeSet<Decoration> {
  const builder = new RangeSetBuilder<Decoration>()
  const ranges: MarkerLineRange[] = []

  for (const paragraph of getComposerParagraphRanges(state)) {
    for (const markerLine of paragraph.markerLines) {
      ranges.push(markerLine)
    }
  }

  for (const sectionMarker of getSectionMarkerRanges(state)) {
    ranges.push(sectionMarker.markerLine)
  }

  for (const includeMarker of getIncludeMarkerRanges(state)) {
    ranges.push(includeMarker.markerLine)
  }

  ranges.sort((left, right) => {
    if (left.from !== right.from) {
      return left.from - right.from
    }

    return left.to - right.to
  })

  for (const range of ranges) {
    builder.add(range.from, range.to, Decoration.mark({}))
  }

  return builder.finish()
}

function buildHiddenGutterRanges(state: EditorState): RangeSet<GutterMarker> {
  const markers: Array<ReturnType<GutterMarker['range']>> = []

  for (const paragraph of getComposerParagraphRanges(state)) {
    for (const markerLine of paragraph.markerLines) {
      markers.push(hiddenGutterMarker.range(markerLine.from))
    }
  }

  for (const sectionMarker of getSectionMarkerRanges(state)) {
    markers.push(hiddenGutterMarker.range(sectionMarker.markerLine.from))
  }

  for (const includeMarker of getIncludeMarkerRanges(state)) {
    markers.push(hiddenGutterMarker.range(includeMarker.markerLine.from))
  }

  return RangeSet.of(markers, true)
}

function getBoundaryBeforeParagraph(paragraph: ComposerParagraphRange) {
  return Math.max(0, paragraph.deleteFrom - 1)
}

function getBoundaryBeforeSectionMarker(sectionMarker: SectionMarkerRange) {
  return Math.max(0, sectionMarker.markerLine.from - 1)
}

function getBoundaryBeforeIncludeMarker(includeMarker: IncludeMarkerRange) {
  return Math.max(0, includeMarker.markerLine.from - 1)
}

function isControlsAnchorPosition(
  paragraph: ComposerParagraphRange,
  pos: number
) {
  return pos === paragraph.markerLines[0].from
}

function changeTouchesProtectedRange(
  tr: Transaction,
  protectedParagraphRanges: ComposerParagraphRange[],
  protectedSectionMarkers: SectionMarkerRange[],
  protectedIncludeMarkers: IncludeMarkerRange[]
) {
  let blocked = false

  tr.changes.iterChangedRanges((fromA, toA) => {
    if (blocked) {
      return
    }

    for (const paragraph of protectedParagraphRanges) {
      for (const range of paragraph.markerLines) {
        const overlapsDeletion = fromA < range.to && toA > range.from
        const insertsInsideProtectedRange =
          fromA === toA &&
          fromA >= range.from &&
          fromA < range.to &&
          !isControlsAnchorPosition(paragraph, fromA)

        if (overlapsDeletion || insertsInsideProtectedRange) {
          blocked = true
          return
        }
      }

      const endMarkerFrom = paragraph.markerLines[1].from
      const overlapsEndBoundary =
        paragraph.contentTo < endMarkerFrom &&
        fromA < endMarkerFrom &&
        toA > paragraph.contentTo

      if (overlapsEndBoundary) {
        blocked = true
        return
      }
    }

    for (const sectionMarker of protectedSectionMarkers) {
      const range = sectionMarker.markerLine
      const overlapsDeletion = fromA < range.to && toA > range.from
      const insertsInsideProtectedRange =
        fromA === toA && fromA >= range.from && fromA < range.to

      if (overlapsDeletion || insertsInsideProtectedRange) {
        blocked = true
        return
      }
    }

    for (const includeMarker of protectedIncludeMarkers) {
      const range = includeMarker.markerLine
      const overlapsDeletion = fromA < range.to && toA > range.from
      const insertsInsideProtectedRange =
        fromA === toA && fromA >= range.from && fromA < range.to

      if (overlapsDeletion || insertsInsideProtectedRange) {
        blocked = true
        return
      }
    }
  })

  return blocked
}

function resolveProtectedCursorPosition(
  paragraph: ComposerParagraphRange,
  markerLine: MarkerLineRange,
  moveForward: boolean
) {
  const isStartMarker = markerLine === paragraph.markerLines[0]
  const hasContent = paragraph.contentTo > paragraph.contentFrom
  const beforeParagraph = getBoundaryBeforeParagraph(paragraph)

  if (!hasContent) {
    return moveForward ? paragraph.deleteTo : beforeParagraph
  }

  if (isStartMarker) {
    return moveForward ? paragraph.contentFrom : beforeParagraph
  }

  return moveForward ? paragraph.deleteTo : paragraph.contentTo
}

function getBoundaryDeletionSelection(
  tr: Transaction,
  protectedParagraphRanges: ComposerParagraphRange[],
  protectedSectionMarkers: SectionMarkerRange[],
  protectedIncludeMarkers: IncludeMarkerRange[]
) {
  const selection = tr.startState.selection.main
  if (!selection.empty) {
    return null
  }

  let change: { from: number; to: number } | null = null

  tr.changes.iterChangedRanges((fromA, toA) => {
    if (change !== null) {
      change = { from: -1, to: -1 }
      return
    }

    change = { from: fromA, to: toA }
  })

  if (
    !change ||
    change.from === -1 ||
    change.to === -1 ||
    change.to <= change.from
  ) {
    return null
  }

  for (const paragraph of protectedParagraphRanges) {
    const beforeParagraph = getBoundaryBeforeParagraph(paragraph)
    const endMarker = paragraph.markerLines[1]

    if (
      selection.head === paragraph.deleteTo &&
      change.from === paragraph.deleteTo - 1 &&
      change.to === paragraph.deleteTo
    ) {
      return EditorSelection.cursor(paragraph.contentTo)
    }

    if (
      selection.head === paragraph.contentFrom &&
      change.from === paragraph.contentFrom - 1 &&
      change.to === paragraph.contentFrom
    ) {
      return EditorSelection.cursor(beforeParagraph)
    }

    if (
      selection.head === paragraph.contentTo &&
      change.from === paragraph.contentTo &&
      change.to === endMarker.from
    ) {
      return EditorSelection.cursor(paragraph.contentTo)
    }
  }

  for (const sectionMarker of protectedSectionMarkers) {
    const beforeSectionMarker = getBoundaryBeforeSectionMarker(sectionMarker)
    const afterSectionMarker = sectionMarker.markerLine.to

    if (
      selection.head === afterSectionMarker &&
      change.from === afterSectionMarker - 1 &&
      change.to === afterSectionMarker
    ) {
      return EditorSelection.cursor(beforeSectionMarker)
    }

    if (
      selection.head === beforeSectionMarker &&
      change.from === beforeSectionMarker &&
      change.to === beforeSectionMarker + 1
    ) {
      return EditorSelection.cursor(afterSectionMarker)
    }
  }

  for (const includeMarker of protectedIncludeMarkers) {
    const beforeIncludeMarker = getBoundaryBeforeIncludeMarker(includeMarker)
    const afterIncludeMarker = includeMarker.markerLine.to

    if (
      selection.head === afterIncludeMarker &&
      change.from === afterIncludeMarker - 1 &&
      change.to === afterIncludeMarker
    ) {
      return EditorSelection.cursor(beforeIncludeMarker)
    }

    if (
      selection.head === beforeIncludeMarker &&
      change.from === beforeIncludeMarker &&
      change.to === beforeIncludeMarker + 1
    ) {
      return EditorSelection.cursor(afterIncludeMarker)
    }
  }

  return null
}

function moveCursorAcrossComposerBoundary(
  view: EditorView,
  direction: 'backward' | 'forward'
) {
  const selection = view.state.selection.main
  if (!selection.empty) {
    return false
  }

  for (const paragraph of getComposerParagraphRanges(view.state)) {
    const beforeParagraph = getBoundaryBeforeParagraph(paragraph)

    if (direction === 'backward') {
      if (selection.head === paragraph.deleteTo) {
        view.dispatch({
          selection: EditorSelection.cursor(paragraph.contentTo),
          scrollIntoView: true,
        })
        return true
      }

      if (selection.head === paragraph.contentFrom) {
        view.dispatch({
          selection: EditorSelection.cursor(beforeParagraph),
          scrollIntoView: true,
        })
        return true
      }
    }

    if (direction === 'forward') {
      if (selection.head === beforeParagraph) {
        view.dispatch({
          selection: EditorSelection.cursor(paragraph.contentFrom),
          scrollIntoView: true,
        })
        return true
      }

      if (selection.head === paragraph.contentTo) {
        view.dispatch({
          selection: EditorSelection.cursor(paragraph.deleteTo),
          scrollIntoView: true,
        })
        return true
      }
    }
  }

  for (const sectionMarker of getSectionMarkerRanges(view.state)) {
    const beforeSectionMarker = getBoundaryBeforeSectionMarker(sectionMarker)
    const afterSectionMarker = sectionMarker.markerLine.to

    if (direction === 'backward' && selection.head === afterSectionMarker) {
      view.dispatch({
        selection: EditorSelection.cursor(beforeSectionMarker),
        scrollIntoView: true,
      })
      return true
    }

    if (direction === 'forward' && selection.head === beforeSectionMarker) {
      view.dispatch({
        selection: EditorSelection.cursor(afterSectionMarker),
        scrollIntoView: true,
      })
      return true
    }
  }

  for (const includeMarker of getIncludeMarkerRanges(view.state)) {
    const beforeIncludeMarker = getBoundaryBeforeIncludeMarker(includeMarker)
    const afterIncludeMarker = includeMarker.markerLine.to

    if (direction === 'backward' && selection.head === afterIncludeMarker) {
      view.dispatch({
        selection: EditorSelection.cursor(beforeIncludeMarker),
        scrollIntoView: true,
      })
      return true
    }

    if (direction === 'forward' && selection.head === beforeIncludeMarker) {
      view.dispatch({
        selection: EditorSelection.cursor(afterIncludeMarker),
        scrollIntoView: true,
      })
      return true
    }
  }

  return false
}

function insertBlankLineBeforeComposerParagraph(view: EditorView) {
  const selection = view.state.selection.main
  if (!selection.empty) {
    return false
  }

  for (const paragraph of getComposerParagraphRanges(view.state)) {
    if (!isControlsAnchorPosition(paragraph, selection.head)) {
      continue
    }

    view.dispatch({
      changes: {
        from: paragraph.deleteFrom,
        insert: '\n',
      },
      selection: EditorSelection.cursor(paragraph.deleteFrom + 1),
      scrollIntoView: true,
      annotations: composerMarkerMutation.of(true),
    })
    return true
  }

  return false
}

function remapPositionAwayFromProtectedRanges(
  paragraphs: ComposerParagraphRange[],
  sectionMarkers: SectionMarkerRange[],
  includeMarkers: IncludeMarkerRange[],
  previousPos: number,
  nextPos: number
) {
  for (const paragraph of paragraphs) {
    for (const markerLine of paragraph.markerLines) {
      if (
        markerLine === paragraph.markerLines[0] &&
        isControlsAnchorPosition(paragraph, nextPos)
      ) {
        return nextPos
      }

      if (nextPos >= markerLine.from && nextPos < markerLine.to) {
        return resolveProtectedCursorPosition(
          paragraph,
          markerLine,
          nextPos >= previousPos
        )
      }
    }
  }

  for (const sectionMarker of sectionMarkers) {
    const markerLine = sectionMarker.markerLine
    if (nextPos >= markerLine.from && nextPos < markerLine.to) {
      return nextPos >= previousPos
        ? markerLine.to
        : getBoundaryBeforeSectionMarker(sectionMarker)
    }
  }

  for (const includeMarker of includeMarkers) {
    const markerLine = includeMarker.markerLine
    if (nextPos >= markerLine.from && nextPos < markerLine.to) {
      return nextPos >= previousPos
        ? markerLine.to
        : getBoundaryBeforeIncludeMarker(includeMarker)
    }
  }

  return nextPos
}

function remapSelectionAwayFromProtectedRanges(tr: Transaction) {
  const paragraphs = getComposerParagraphRanges(tr.state)
  const sectionMarkers = getSectionMarkerRanges(tr.state)
  const includeMarkers = getIncludeMarkerRanges(tr.state)
  if (
    paragraphs.length === 0 &&
    sectionMarkers.length === 0 &&
    includeMarkers.length === 0
  ) {
    return null
  }

  let changed = false
  const previousRanges = tr.startState.selection.ranges

  const ranges = tr.newSelection.ranges.map((range, index) => {
    const previousRange = previousRanges[index] ?? tr.startState.selection.main
    const anchor = remapPositionAwayFromProtectedRanges(
      paragraphs,
      sectionMarkers,
      includeMarkers,
      previousRange.anchor,
      range.anchor
    )
    const head = remapPositionAwayFromProtectedRanges(
      paragraphs,
      sectionMarkers,
      includeMarkers,
      previousRange.head,
      range.head
    )

    if (anchor !== range.anchor || head !== range.head) {
      changed = true
    }

    return EditorSelection.range(anchor, head, range.goalColumn)
  })

  if (!changed) {
    return null
  }

  return EditorSelection.create(ranges, tr.newSelection.mainIndex)
}

export const composerMarkers = () => [
  StateField.define<RangeSet<GutterMarker>>({
    create(state) {
      return buildHiddenGutterRanges(state)
    },
    update(value, tr) {
      if (!tr.docChanged) {
        return value
      }
      return buildHiddenGutterRanges(tr.state)
    },
    provide: field => gutterLineClass.from(field),
  }),
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      atomicRanges: RangeSet<Decoration>

      constructor(view: EditorView) {
        this.decorations = buildDecorationSet(view.state)
        this.atomicRanges = buildProtectedRangeSet(view.state)
      }

      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged) {
          this.decorations = buildDecorationSet(update.state)
          this.atomicRanges = buildProtectedRangeSet(update.state)
        }
      }
    },
    {
      decorations: value => value.decorations,
      provide: plugin =>
        EditorView.atomicRanges.of(view =>
          view.plugin(plugin)?.atomicRanges ?? Decoration.none
        ),
    }
  ),
  Prec.highest(
    keymap.of([
      {
        key: 'Backspace',
        run: view => moveCursorAcrossComposerBoundary(view, 'backward'),
      },
      {
        key: 'Delete',
        run: view => moveCursorAcrossComposerBoundary(view, 'forward'),
      },
      {
        key: 'Enter',
        run: view => insertBlankLineBeforeComposerParagraph(view),
      },
    ])
  ),
  EditorState.transactionFilter.of(tr => {
    if (
      tr.annotation(Transaction.remote) ||
      tr.annotation(composerGeneratedSourceAnnotation)
    ) {
      return tr
    }

    const protectedParagraphRanges = getComposerParagraphRanges(tr.startState)
    const protectedSectionMarkers = getSectionMarkerRanges(tr.startState)
    const protectedIncludeMarkers = getIncludeMarkerRanges(tr.startState)

    if (
      tr.docChanged &&
      !tr.annotation(composerMarkerMutation) &&
      changeTouchesProtectedRange(
        tr,
        protectedParagraphRanges,
        protectedSectionMarkers,
        protectedIncludeMarkers
      )
    ) {
      const boundarySelection = getBoundaryDeletionSelection(
        tr,
        protectedParagraphRanges,
        protectedSectionMarkers,
        protectedIncludeMarkers
      )

      if (boundarySelection) {
        return {
          selection: boundarySelection,
          scrollIntoView: true,
        }
      }

      return []
    }

    const selection = remapSelectionAwayFromProtectedRanges(tr)

    if (selection) {
      return [tr, { selection, sequential: true }]
    }

    return tr
  }),
  composerMarkerTheme,
]

const composerMarkerTheme = EditorView.baseTheme({
  '.cm-line.ol-cm-composer-marker-line': {
    height: '0',
    minHeight: '0',
    lineHeight: '0',
    paddingTop: '0 !important',
    paddingBottom: '0 !important',
    margin: '0',
    border: '0',
  },
  '.cm-line.ol-cm-composer-controls-line': {
    paddingTop: '0 !important',
    paddingBottom: '0 !important',
  },
  '.cm-gutterElement.ol-cm-composer-marker-line': {
    height: '0 !important',
    minHeight: '0',
    lineHeight: '0',
    paddingTop: '0 !important',
    paddingBottom: '0 !important',
    margin: '0',
    border: '0',
    overflow: 'hidden',
  },
  '.cm-gutterElement.ol-cm-composer-controls-line': {
    paddingTop: '0 !important',
    paddingBottom: '0 !important',
  },
  '.cm-gutterElement.ol-cm-composer-hidden-gutter': {
    visibility: 'hidden',
    fontSize: '0',
  },
  '.cm-gutter-lint .cm-gutterElement.ol-cm-composer-marker-line': {
    padding: '0 !important',
    height: '0 !important',
    minHeight: '0',
    lineHeight: '0',
    margin: '0',
    border: '0',
    overflow: 'hidden',
  },
  '.cm-gutter-lint .cm-gutterElement.ol-cm-composer-controls-line': {
    visibility: 'hidden',
  },
  '.ol-cm-composer-marker-text': {
    fontSize: '0',
    color: 'transparent',
  },
  '.cm-line.ol-cm-composer-marker-line .tok-comment': {
    display: 'none',
  },
  '.cm-line.ol-cm-composer-controls-line .tok-comment': {
    display: 'none',
  },
  '.cm-line.ol-cm-composer-paragraph-line': {
    backgroundColor: 'rgba(88, 160, 99, 0.06)',
  },
  '.cm-line.ol-cm-composer-paragraph-line.cm-activeLine': {
    backgroundColor: 'rgba(128, 128, 128, 0.12)',
    boxShadow: 'inset 0 0 0 9999px rgba(88, 160, 99, 0.06)',
  },
  '.ol-cm-composer-controls': {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    width: '100%',
    marginRight: '0',
    padding: '0 0 2px',
    fontSize: '11px',
    lineHeight: '18px',
    fontFamily: 'inherit',
    verticalAlign: 'baseline',
  },
  '.ol-cm-composer-controls-separator': {
    color: '#c7a99a',
    userSelect: 'none',
  },
  '.ol-cm-composer-controls-button': {
    padding: '0',
    border: '0',
    background: 'transparent',
    font: 'inherit',
    lineHeight: 'inherit',
    cursor: 'pointer',
    textDecoration: 'none',
  },
  '.ol-cm-composer-controls-button--delete': {
    color: '#d78a8a',
  },
  '.ol-cm-composer-controls-button--preview': {
    color:
      'color-mix(in srgb, var(--schema-panel-highlight-color, var(--brand-50)) 72%, white)',
  },
  '.ol-cm-composer-controls-button--preview:hover, .ol-cm-composer-controls-button--preview:focus-visible':
    {
      color:
        'color-mix(in srgb, var(--schema-panel-highlight-color, var(--brand-50)) 86%, white)',
    },
  '.ol-cm-composer-controls-button--unlink': {
    color: '#b78c6a',
  },
  '.ol-cm-composer-controls-button:hover': {
    textDecoration: 'underline',
  },
  '.ol-cm-composer-controls-button--delete:hover': {
    color: '#bb5d5d',
  },
  '.ol-cm-composer-controls-button--unlink:hover': {
    color: '#966846',
  },
  '.ol-cm-composer-controls-button:focus-visible': {
    borderRadius: '4px',
    outline: '2px solid rgba(150, 104, 70, 0.22)',
    outlineOffset: '2px',
  },
})
