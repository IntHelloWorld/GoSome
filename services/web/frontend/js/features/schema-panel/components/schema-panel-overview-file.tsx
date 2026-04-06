import React, { useMemo, useCallback } from 'react'
import { SchemaPanelOverviewEntry } from './schema-panel-overview-entry'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import type { SchemaSummary, ExtractedParagraph } from '../types/schema-summary'
import type { DocExtraction } from '../hooks/use-project-extraction'
import type { SectionInfo } from '../hooks/use-paragraph-extraction'

interface SchemaPanelOverviewFileProps {
  docStructure: DocExtraction
  summaries: SchemaSummary[]
  selectedEntryId: string | null
  onSelectEntry: (entryId: string) => void
  minLevel: number
}

// Represent an entry combining the base extracted paragraph + DB summary
interface OverviewEntry {
  paragraph: ExtractedParagraph
  summary?: SchemaSummary
}

interface SectionNode {
  title: string
  level: number  // normalized (1-based)
  from: number   // character offset in document
  entries: OverviewEntry[]
  children: SectionNode[]
}

/**
 * Build a section tree from backend-provided sections.
 * Paragraphs are placed into the section they belong to
 * based on their `from` position.
 */
function buildStructureTree(
  sections: SectionInfo[],
  paragraphs: ExtractedParagraph[],
  summariesByParaId: Map<string, SchemaSummary>,
  minLevel: number
): { tree: SectionNode[], orphanEntries: OverviewEntry[] } {
  const sortedSections = [...sections].sort((a, b) => a.from - b.from)

  // Create combined entries
  const entries: OverviewEntry[] = [...paragraphs]
    .sort((a, b) => a.from - b.from)
    .map(p => ({
      paragraph: p,
      summary: summariesByParaId.get(p.id)
    }))

  // Build section nodes
  const root: SectionNode[] = []
  const stack: SectionNode[] = []

  for (const section of sortedSections) {
    const normalizedLevel = section.level - minLevel + 1

    const node: SectionNode = {
      title: section.title || '',
      level: normalizedLevel,
      from: section.from,
      entries: [],
      children: [],
    }

    // Pop sections with deeper or equal level
    while (stack.length > 0 && stack[stack.length - 1].level >= normalizedLevel) {
      stack.pop()
    }

    if (stack.length > 0) {
      stack[stack.length - 1].children.push(node)
    } else {
      root.push(node)
    }
    stack.push(node)
  }

  // Assign entries to sections based on position.
  // An entry belongs to the last section whose `from` <= entry.from.
  // We flatten the tree for lookup, sort by `from`, then assign.
  const flatSections = flattenSectionTree(root).sort((a, b) => a.from - b.from)
  const orphanEntries: OverviewEntry[] = []

  // Binary search: find the rightmost section whose `from` <= entry.from + 50.
  // flatSections is sorted by `from` (ascending), so this is O(log S) per entry.
  for (const entry of entries) {
    let lo = 0, hi = flatSections.length - 1, best = -1
    const target = entry.paragraph.from + 50
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1
      if (flatSections[mid].from <= target) {
        best = mid
        lo = mid + 1
      } else {
        hi = mid - 1
      }
    }
    if (best >= 0) {
      flatSections[best].entries.push(entry)
    } else {
      orphanEntries.push(entry)
    }
  }

  return { tree: root, orphanEntries }
}

/** Flatten section tree in document order for entry assignment. */
function flattenSectionTree(nodes: SectionNode[]): SectionNode[] {
  const result: SectionNode[] = []
  for (const node of nodes) {
    result.push(node)
    result.push(...flattenSectionTree(node.children))
  }
  return result
}

export const SchemaPanelOverviewFile = React.memo<SchemaPanelOverviewFileProps>(function SchemaPanelOverviewFile({
  docStructure,
  summaries,
  selectedEntryId,
  onSelectEntry,
  minLevel,
}: SchemaPanelOverviewFileProps) {
  const editorManager = useEditorManagerContext()
  const { openDocWithId, getCurrentDocumentId, getCurrentDocValue } = editorManager

  const nonVirtualSummaries = useMemo(
    () => summaries.filter(s => !s.isVirtual),
    [summaries]
  )

  const summariesMap = useMemo(() => {
    const map = new Map<string, SchemaSummary>()
    for (const s of nonVirtualSummaries) {
      map.set(s.paragraphId, s)
    }
    return map
  }, [nonVirtualSummaries])

  const { tree: sectionTree, orphanEntries } = useMemo(
    () => buildStructureTree(docStructure.sections, docStructure.paragraphs, summariesMap, minLevel),
    [docStructure.sections, docStructure.paragraphs, summariesMap, minLevel]
  )

  // Entry counters (P/F/T) for the whole file based on PARAGRAPHS, not just summaries
  const entryLabels = useMemo(() => {
    const labels = new Map<string, string>()
    let pCount = 0, fCount = 0, tCount = 0
    const sorted = [...docStructure.paragraphs].sort((a, b) => a.from - b.from)
    for (const p of sorted) {
      if (p.type === 'environment') {
        if (p.environmentType === 'table') {
          tCount++
          labels.set(p.id, `T${tCount}`)
        } else {
          fCount++
          labels.set(p.id, `F${fCount}`)
        }
      } else {
        pCount++
        labels.set(p.id, `P${pCount}`)
      }
    }
    return labels
  }, [docStructure.paragraphs])

  const handleEntryClick = useCallback((entry: OverviewEntry) => {
    onSelectEntry(`${docStructure.docId}:${entry.paragraph.id}`)
    let targetOffset = entry.paragraph.from

    // Attempt live resolution if editing the same file
    if (docStructure.docId === getCurrentDocumentId()) {
      const liveText = getCurrentDocValue()
      if (liveText) {
        // Look up by snippet from summary OR from raw text
        const searchText = entry.summary?.summary?.trim() || entry.paragraph.text
        if (searchText && searchText.trim().length > 0) {
          const snippet = searchText.slice(0, 40)
          // Search from near the expected position to avoid matching earlier
          // identical entries (e.g. multiple \begin{figure} blocks)
          const searchStart = Math.max(0, entry.paragraph.from - 200)
          const foundIdx = liveText.indexOf(snippet, searchStart)
          if (foundIdx !== -1) {
            targetOffset = foundIdx
          }
        }
      }
    }

    openDocWithId(docStructure.docId, {
      gotoOffset: targetOffset,
      keepCurrentView: true,
    })
  }, [docStructure.docId, openDocWithId, getCurrentDocumentId, getCurrentDocValue, onSelectEntry])

  // Show this file if it has sections OR paragraphs
  const hasSections = docStructure.sections.length > 0
  const hasEntries = docStructure.paragraphs.length > 0
  if (!hasSections && !hasEntries) {
    return null
  }

  return (
    <div className="schema-panel-overview-file">
      <div className="schema-panel-file-header-static" translate="no">
        <span className="schema-panel-file-name">{docStructure.name} <span className="schema-panel-file-count">({docStructure.paragraphs.length})</span></span>
      </div>

      <div className="schema-panel-overview-file-content">
        {/* Orphan entries (before any section) */}
        {orphanEntries.map(entry => (
          <SchemaPanelOverviewEntry
            key={entry.paragraph.id}
            paragraph={entry.paragraph}
            summary={entry.summary}
            label={entryLabels.get(entry.paragraph.id) || 'P?'}
            isSelected={selectedEntryId === `${docStructure.docId}:${entry.paragraph.id}`}
            onClick={() => handleEntryClick(entry)}
            indent={16}
          />
        ))}

        {/* Section tree */}
        {sectionTree.map((section, idx) => (
          <SectionTreeView
            key={`${section.title}-${idx}`}
            section={section}
            entryLabels={entryLabels}
            selectedEntryId={selectedEntryId}
            onEntryClick={handleEntryClick}
            depth={0}
            docId={docStructure.docId}
            openDocWithId={openDocWithId}
            getCurrentDocumentId={getCurrentDocumentId}
            getCurrentDocValue={getCurrentDocValue}
          />
        ))}
      </div>
    </div>
  )
})

/**
 * Recursively renders a section with its entries and child sections.
 * No numbering — hierarchy conveyed purely through indentation.
 */
const SectionTreeView: React.FC<{
  section: SectionNode
  entryLabels: Map<string, string>
  selectedEntryId: string | null
  onEntryClick: (entry: OverviewEntry) => void
  depth: number
  docId: string
  openDocWithId: (id: string, opts?: any) => void
  getCurrentDocumentId?: () => string | null
  getCurrentDocValue?: () => string | null
}> = ({ section, entryLabels, selectedEntryId, onEntryClick, depth, docId, openDocWithId, getCurrentDocumentId, getCurrentDocValue }) => {
  const hasChildren = section.entries.length > 0 || section.children.length > 0
  const indentPixels = 10

  return (
    <div className="schema-panel-overview-section">
      <div
        className="schema-panel-overview-section-header"
        style={{
          paddingLeft: `calc(var(--spacing-03) + ${depth * indentPixels}px)`,
          fontWeight: depth === 0 ? 600 : 400, // Only top-level sections are bold
          cursor: 'pointer'
        }}
        onClick={() => {
          let targetOffset = section.from
          // Live resolution if editing same file
          if (getCurrentDocumentId && getCurrentDocValue && docId === getCurrentDocumentId()) {
            const liveText = getCurrentDocValue()
            if (liveText) {
              // A basic exact match search for section title to correct shifts
              let searchStr = `{${section.title}}` // LaTeX section title usually wrapped in {}
              let foundIdx = liveText.indexOf(searchStr)
              if (foundIdx === -1) {
                // Fallback to just the title string
                foundIdx = liveText.indexOf(section.title)
              }
              if (foundIdx !== -1) {
                targetOffset = foundIdx
              }
            }
          }
          openDocWithId(docId, { gotoOffset: targetOffset, keepCurrentView: true })
        }}
      >
        <span className="schema-panel-overview-section-title">
          {section.title}
        </span>
      </div>

      <div className="schema-panel-overview-section-children">
        {hasChildren && (
          <div
            className="schema-panel-tree-guide"
            style={{ left: `calc(var(--spacing-03) + ${depth * indentPixels + 4}px)` }} // Position under the parent text
          />
        )}

        {section.entries.map(entry => (
          <SchemaPanelOverviewEntry
            key={entry.paragraph.id}
            paragraph={entry.paragraph}
            summary={entry.summary}
            label={entryLabels.get(entry.paragraph.id) || 'P?'}
            isSelected={selectedEntryId === `${docId}:${entry.paragraph.id}`}
            onClick={() => onEntryClick(entry)}
            indent={(depth + 1) * indentPixels} // Pass indent for flat entry styling
          />
        ))}

        {section.children.map((child, idx) => (
          <SectionTreeView
            key={`${child.title}-${idx}`}
            section={child}
            entryLabels={entryLabels}
            selectedEntryId={selectedEntryId}
            onEntryClick={onEntryClick}
            depth={depth + 1}
            docId={docId}
            openDocWithId={openDocWithId}
            getCurrentDocumentId={getCurrentDocumentId}
            getCurrentDocValue={getCurrentDocValue}
          />
        ))}
      </div>
    </div>
  )
}
