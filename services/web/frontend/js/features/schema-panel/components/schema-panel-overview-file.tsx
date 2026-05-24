import React, { useMemo, useCallback } from 'react'
import { SchemaPanelOverviewEntry } from './schema-panel-overview-entry'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useComposerOverviewSync } from '../context/composer-overview-sync-context'
import type { ExtractedParagraph, SectionInfo } from '@/features/block-structure'
import type {
  ComposerBlock,
  ComposerSourceDocument,
} from '@/features/composer/types/composer'
import {
  isRenderableParagraphBlock,
  toExtractedParagraph,
  toSummaryView,
  type ParagraphEntryBlock,
  type SummaryView,
} from '../utils/project-block-views'
import {
  getComposerOverviewEntryTargetId,
  getComposerOverviewSectionTargetId,
} from '../utils/composer-overview-sync'

interface SchemaPanelOverviewFileProps {
  doc: ComposerSourceDocument
  blocks: ComposerBlock[]
  activeTargetId: string | null
  minLevel: number
}

interface OverviewEntry {
  block: ParagraphEntryBlock
  paragraph: ExtractedParagraph
  summary?: SummaryView
}

interface SectionNode {
  id: string
  title: string
  level: number  // normalized (1-based)
  from: number   // character offset in document
  entries: OverviewEntry[]
  children: SectionNode[]
}

type OrderedSectionChild =
  | { kind: 'entry'; from: number; entry: OverviewEntry }
  | { kind: 'section'; from: number; section: SectionNode }

function getSectionNodeId(section: SectionInfo): string {
  return (
    section.id ??
    `${section.level}:${section.from}:${section.to}:${section.title ?? ''}`
  )
}

/**
 * Build a section tree from backend-provided sections.
 * Paragraphs are placed into the section they belong to
 * based on their `from` position.
 */
function buildStructureTree(
  sections: SectionInfo[],
  entries: OverviewEntry[],
  minLevel: number
): { tree: SectionNode[], orphanEntries: OverviewEntry[] } {
  const sortedSections = [...sections].sort((a, b) => a.from - b.from)
  const sortedEntries = [...entries].sort(
    (left, right) => left.paragraph.from - right.paragraph.from
  )

  // Build section nodes
  const root: SectionNode[] = []
  const stack: SectionNode[] = []

  for (const section of sortedSections) {
    const normalizedLevel = section.level - minLevel + 1

    const node: SectionNode = {
      id: getSectionNodeId(section),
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

  // Binary search: find the rightmost section whose `from` <= entry.from.
  // flatSections is sorted by `from` (ascending), so this is O(log S) per entry.
  for (const entry of sortedEntries) {
    let lo = 0, hi = flatSections.length - 1, best = -1
    const target = entry.paragraph.from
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
  doc,
  blocks,
  activeTargetId,
  minLevel,
}: SchemaPanelOverviewFileProps) {
  const editorManager = useEditorManagerContext()
  const { openDocWithId, getCurrentDocumentId, getCurrentDocValue } = editorManager
  const {
    composerSyncAvailable,
    requestFocusTarget,
    setActiveTargetId,
  } = useComposerOverviewSync()

  const paragraphBlocks = useMemo(
    () =>
      blocks
        .filter(isRenderableParagraphBlock)
        .sort((left, right) => (left.from ?? 0) - (right.from ?? 0)),
    [blocks]
  )

  const entries = useMemo<OverviewEntry[]>(
    () =>
      paragraphBlocks.map(block => ({
        block,
        paragraph: toExtractedParagraph(block),
        summary: toSummaryView(block),
      })),
    [paragraphBlocks]
  )

  const { tree: sectionTree, orphanEntries } = useMemo(
    () => buildStructureTree(doc.sections, entries, minLevel),
    [doc.sections, entries, minLevel]
  )

  const entryLabels = useMemo(() => {
    const labels = new Map<string, string>()
    let pCount = 0, fCount = 0, tCount = 0
    for (const { paragraph: p } of entries) {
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
  }, [entries])

  const handleEntryClick = useCallback((entry: OverviewEntry) => {
    const targetId = getComposerOverviewEntryTargetId(doc.docId, entry.paragraph.id)
    setActiveTargetId(targetId)

    if (composerSyncAvailable) {
      requestFocusTarget(targetId)
      return
    }

    let targetOffset = entry.paragraph.from

    // Attempt live resolution if editing the same file
    if (doc.docId === getCurrentDocumentId()) {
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

    openDocWithId(doc.docId, {
      gotoOffset: targetOffset,
      keepCurrentView: true,
    })
  }, [
    composerSyncAvailable,
    doc.docId,
    getCurrentDocValue,
    getCurrentDocumentId,
    openDocWithId,
    requestFocusTarget,
    setActiveTargetId,
  ])

  // Show this file if it has sections OR paragraphs
  const hasSections = doc.sections.length > 0
  const hasEntries = entries.length > 0
  if (!hasSections && !hasEntries) {
    return null
  }

  return (
    <div className="schema-panel-overview-file">
      <div className="schema-panel-file-header-static" translate="no">
        <span className="schema-panel-file-name">{doc.name} <span className="schema-panel-file-count">({entries.length})</span></span>
      </div>

      <div className="schema-panel-overview-file-content">
        {/* Orphan entries (before any section) */}
        {orphanEntries.map(entry => (
          <SchemaPanelOverviewEntry
            key={entry.paragraph.id}
            paragraph={entry.paragraph}
            summary={entry.summary}
            label={entryLabels.get(entry.paragraph.id) || 'P?'}
            isSelected={
              activeTargetId ===
              getComposerOverviewEntryTargetId(doc.docId, entry.paragraph.id)
            }
            targetId={getComposerOverviewEntryTargetId(
              doc.docId,
              entry.paragraph.id
            )}
            onClick={() => handleEntryClick(entry)}
            indent={16}
          />
        ))}

        {/* Section tree */}
        {sectionTree.map((section, idx) => (
          <SectionTreeView
            key={section.id || `${section.title}-${idx}`}
            section={section}
            entryLabels={entryLabels}
            activeTargetId={activeTargetId}
            onEntryClick={handleEntryClick}
            depth={0}
            docId={doc.docId}
            openDocWithId={openDocWithId}
            getCurrentDocumentId={getCurrentDocumentId}
            getCurrentDocValue={getCurrentDocValue}
            composerSyncAvailable={composerSyncAvailable}
            requestFocusTarget={requestFocusTarget}
            setActiveTargetId={setActiveTargetId}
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
  activeTargetId: string | null
  onEntryClick: (entry: OverviewEntry) => void
  depth: number
  docId: string
  openDocWithId: (id: string, opts?: any) => void
  getCurrentDocumentId?: () => string | null
  getCurrentDocValue?: () => string | null
  composerSyncAvailable: boolean
  requestFocusTarget: (targetId: string) => void
  setActiveTargetId: (targetId: string | null) => void
}> = ({
  section,
  entryLabels,
  activeTargetId,
  onEntryClick,
  depth,
  docId,
  openDocWithId,
  getCurrentDocumentId,
  getCurrentDocValue,
  composerSyncAvailable,
  requestFocusTarget,
  setActiveTargetId,
}) => {
  const hasChildren = section.entries.length > 0 || section.children.length > 0
  const indentPixels = 10
  const sectionTargetId = getComposerOverviewSectionTargetId(docId, section.id)
  const orderedChildren = useMemo<OrderedSectionChild[]>(
    () =>
      [
        ...section.entries.map(entry => ({
          kind: 'entry' as const,
          from: entry.paragraph.from,
          entry,
        })),
        ...section.children.map(child => ({
          kind: 'section' as const,
          from: child.from,
          section: child,
        })),
      ].sort((left, right) => left.from - right.from),
    [section.children, section.entries]
  )

  return (
    <div className="schema-panel-overview-section">
      <div
        className={`schema-panel-overview-section-header${activeTargetId === sectionTargetId ? ' schema-panel-overview-section-header--selected' : ''}`}
        data-composer-overview-target-id={sectionTargetId}
        style={{
          paddingLeft: `calc(var(--spacing-03) + ${depth * indentPixels}px)`,
          fontWeight: depth === 0 ? 600 : 400, // Only top-level sections are bold
          cursor: 'pointer'
        }}
        onClick={() => {
          setActiveTargetId(sectionTargetId)
          if (composerSyncAvailable) {
            requestFocusTarget(sectionTargetId)
            return
          }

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

        {orderedChildren.map(child => {
          if (child.kind === 'entry') {
            const { entry } = child
            return (
              <SchemaPanelOverviewEntry
                key={entry.paragraph.id}
                paragraph={entry.paragraph}
                summary={entry.summary}
                label={entryLabels.get(entry.paragraph.id) || 'P?'}
                isSelected={
                  activeTargetId ===
                  getComposerOverviewEntryTargetId(docId, entry.paragraph.id)
                }
                targetId={getComposerOverviewEntryTargetId(
                  docId,
                  entry.paragraph.id
                )}
                onClick={() => onEntryClick(entry)}
                indent={(depth + 1) * indentPixels} // Pass indent for flat entry styling
              />
            )
          }

          return (
            <SectionTreeView
              key={child.section.id}
              section={child.section}
              entryLabels={entryLabels}
              activeTargetId={activeTargetId}
              onEntryClick={onEntryClick}
              depth={depth + 1}
              docId={docId}
              openDocWithId={openDocWithId}
              getCurrentDocumentId={getCurrentDocumentId}
              getCurrentDocValue={getCurrentDocValue}
              composerSyncAvailable={composerSyncAvailable}
              requestFocusTarget={requestFocusTarget}
              setActiveTargetId={setActiveTargetId}
            />
          )
        })}
      </div>
    </div>
  )
}
