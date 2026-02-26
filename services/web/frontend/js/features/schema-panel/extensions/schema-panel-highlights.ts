import { ViewPlugin, Decoration, DecorationSet, EditorView } from '@codemirror/view'
import { RangeSetBuilder } from '@codemirror/state'

const highlightDecoration = Decoration.mark({
  class: 'ol-schema-paragraph-highlight',
})

export const schemaPanelHighlights = () => {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      highlightedRanges: Array<{ from: number; to: number }> = []

      constructor(view: EditorView) {
        this.decorations = Decoration.none
      }

      update(update: any) {
        if (update.docChanged || update.viewportChanged) {
          this.updateDecorations(update.view)
        }
      }

      updateDecorations(view: EditorView) {
        if (this.highlightedRanges.length === 0) {
          this.decorations = Decoration.none
          return
        }

        const builder = new RangeSetBuilder<Decoration>()
        const ranges: Array<{ from: number; to: number; decoration: Decoration }> = []

        for (const range of this.highlightedRanges) {
          if (range.from <= range.to) {
            ranges.push({ from: range.from, to: range.to, decoration: highlightDecoration })
          }
        }

        ranges.sort((a, b) => a.from - b.from)
        
        for (const range of ranges) {
          builder.add(range.from, range.to, range.decoration)
        }

        this.decorations = builder.finish()
      }

      setHighlightedRanges(ranges: Array<{ from: number; to: number }>) {
        this.highlightedRanges = ranges
      }
    },
    {
      decorations: (v) => v.decorations,
      provide: (plugin) => {
        return EditorView.updateListener.of((update) => {
          const pluginValue = update.view.plugin(plugin)
          if (pluginValue) {
            const customEvent = (update as any).getMeta?.('schema-panel-highlight')
            if (customEvent) {
              pluginValue.setHighlightedRanges(customEvent.ranges || [])
              pluginValue.updateDecorations(update.view)
            }
          }
        })
      },
    }
  )
}

export function setSchemaPanelHighlight(
  view: EditorView,
  ranges: Array<{ from: number; to: number }>
) {
  view.dispatch({
    effects: [],
    annotations: [],
  })
}
