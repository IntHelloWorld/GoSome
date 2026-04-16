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

const CONTENT_START_TEXT = '@content-start'
const CONTENT_END_TEXT = '@content-end'
const WF_ID_MATCHER = /\bwf:id=([A-Za-z0-9_-]+)\b/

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
  markerLines: MarkerLineRange[]
  contentFrom: number
  contentTo: number
  deleteFrom: number
  deleteTo: number
}

class ComposerParagraphControlsWidget extends WidgetType {
  constructor(
    private readonly paragraph: Pick<
      ComposerParagraphRange,
      'id' | 'deleteFrom' | 'deleteTo' | 'markerLines'
    >
  ) {
    super()
  }

  eq(other: ComposerParagraphControlsWidget) {
    return (
      this.paragraph.id === other.paragraph.id &&
      this.paragraph.deleteFrom === other.paragraph.deleteFrom &&
      this.paragraph.deleteTo === other.paragraph.deleteTo
    )
  }

  toDOM(view: EditorView) {
    const wrap = document.createElement('span')
    wrap.className = 'ol-cm-composer-controls'

    const deleteButton = document.createElement('button')
    deleteButton.type = 'button'
    deleteButton.className =
      'ol-cm-composer-controls-button ol-cm-composer-controls-button--delete'
    deleteButton.textContent = 'Delete'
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

    const separator = document.createElement('span')
    separator.className = 'ol-cm-composer-controls-separator'
    separator.textContent = '|'
    separator.setAttribute('aria-hidden', 'true')
    wrap.appendChild(separator)

    const unlinkButton = document.createElement('button')
    unlinkButton.type = 'button'
    unlinkButton.className =
      'ol-cm-composer-controls-button ol-cm-composer-controls-button--unlink'
    unlinkButton.textContent = 'Unlink'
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
        markerLine: MarkerLineRange
      }
    | null = null

  for (let lineNumber = 1; lineNumber <= state.doc.lines; lineNumber++) {
    const line = state.doc.line(lineNumber)
    const lineText = line.text.trim()
    const startMatch = lineText.includes(CONTENT_START_TEXT)
      ? lineText.match(WF_ID_MATCHER)
      : null

    if (lineText.includes(CONTENT_START_TEXT) && startMatch?.[1]) {
      currentStart = {
        id: startMatch[1],
        markerLine: {
          from: line.from,
          to: getProtectedLineEnd(state, line.to),
        },
      }
      continue
    }

    if (!currentStart || !lineText.includes(CONTENT_END_TEXT)) {
      continue
    }

    const endMarkerLine = {
      from: line.from,
      to: getProtectedLineEnd(state, line.to),
    }
    const contentFrom = currentStart.markerLine.to
    const contentTo = line.from > contentFrom ? line.from - 1 : contentFrom

    paragraphs.push({
      id: currentStart.id,
      markerLines: [currentStart.markerLine, endMarkerLine],
      contentFrom,
      contentTo,
      deleteFrom: currentStart.markerLine.from,
      deleteTo: endMarkerLine.to,
    })

    currentStart = null
  }

  return paragraphs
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

  return Decoration.set(
    ranges.map(range => range.value.range(range.from, range.to)),
    true
  )
}

function buildProtectedRangeSet(state: EditorState): RangeSet<Decoration> {
  const builder = new RangeSetBuilder<Decoration>()

  for (const paragraph of getComposerParagraphRanges(state)) {
    for (const markerLine of paragraph.markerLines) {
      builder.add(markerLine.from, markerLine.to, Decoration.mark({}))
    }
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

  return RangeSet.of(markers, true)
}

function getBoundaryBeforeParagraph(paragraph: ComposerParagraphRange) {
  return Math.max(0, paragraph.deleteFrom - 1)
}

function isControlsAnchorPosition(
  paragraph: ComposerParagraphRange,
  pos: number
) {
  return pos === paragraph.markerLines[0].from
}

function changeTouchesProtectedRange(
  tr: Transaction,
  protectedRanges: ComposerParagraphRange[]
) {
  let blocked = false

  tr.changes.iterChangedRanges((fromA, toA) => {
    if (blocked) {
      return
    }

    for (const paragraph of protectedRanges) {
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
  protectedRanges: ComposerParagraphRange[]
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

  for (const paragraph of protectedRanges) {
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

  return nextPos
}

function remapSelectionAwayFromProtectedRanges(tr: Transaction) {
  const paragraphs = getComposerParagraphRanges(tr.state)
  if (paragraphs.length === 0) {
    return null
  }

  let changed = false
  const previousRanges = tr.startState.selection.ranges

  const ranges = tr.newSelection.ranges.map((range, index) => {
    const previousRange = previousRanges[index] ?? tr.startState.selection.main
    const anchor = remapPositionAwayFromProtectedRanges(
      paragraphs,
      previousRange.anchor,
      range.anchor
    )
    const head = remapPositionAwayFromProtectedRanges(
      paragraphs,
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

    const protectedRanges = getComposerParagraphRanges(tr.startState)

    if (
      tr.docChanged &&
      !tr.annotation(composerMarkerMutation) &&
      changeTouchesProtectedRange(tr, protectedRanges)
    ) {
      const boundarySelection = getBoundaryDeletionSelection(tr, protectedRanges)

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
