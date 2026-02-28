# Schema Panel Feature

## Overview

The Schema Panel is a left-side panel displaying LLM-generated summaries for each paragraph of a LaTeX document, helping users quickly understand and navigate long academic documents.

**Key Features:**
- Paragraph extraction using blank lines and section headers as delimiters
- Section title tracking (without numbering) for context
- Visual correspondence: Bezier curves with range highlight bars connecting entries to paragraphs
- Summary folding (200 character threshold)
- Two views: Current File and Overview
- Integrated with new editor's rail system

## Architecture

### Component Hierarchy

```
SchemaPanelRoot
  └── SchemaPanelWidthProvider
        └── SchemaPanelConnectorProvider
              └── SchemaPanelContainer (portal to scrollDOM)
                    ├── SchemaPanel
                    │    ├── SchemaPanelHeader
                    │    ├── SchemaPanelCurrentFile
                    │    │    └── SchemaPanelEntry[]
                    │    │         └── SchemaPanelSummary
                    │    ├── SchemaPanelOverview
                    │    └── SchemaPanelTabs
                    └── SchemaPanelConnectorStrip
                          └── SchemaPanelConnectorLayer[]
```

### Context Structure

- **SchemaSummariesContext**: Summary data and actions
- **SchemaPanelViewContext**: Current view state ('cur_file' | 'overview')
- **SchemaPanelHoverContext**: Hovered paragraph ID
- **SchemaPanelConnectorContext**: Entry data for connector lines

### File Structure

```
features/schema-panel/
├── components/
│   ├── schema-panel.tsx
│   ├── schema-panel-container.tsx
│   ├── schema-panel-connector-strip.tsx
│   ├── schema-panel-connector-layer.tsx
│   ├── schema-panel-current-file.tsx
│   ├── schema-panel-entry.tsx
│   ├── schema-panel-summary.tsx
│   ├── schema-panel-overview.tsx
│   ├── schema-panel-header.tsx
│   ├── schema-panel-tabs.tsx
│   ├── schema-panel-empty-state.tsx
│   └── schema-language-selector.tsx
├── context/
│   ├── schema-summaries-context.tsx
│   ├── schema-panel-view-context.tsx
│   ├── schema-panel-hover-context.tsx
│   ├── schema-panel-connector-context.tsx
│   └── schema-panel-providers.tsx
├── extensions/
│   └── schema-panel-highlights.ts
├── hooks/
│   ├── use-paragraph-extraction.ts
│   ├── use-schema-panel-layout.ts
│   ├── use-schema-language.ts
│   └── use-schema-panel-styles.ts
└── utils/
    ├── paragraph-icon.ts
    └── paragraph-numbering.ts
```

## Core Features

### Paragraph Extraction

**File:** `hooks/use-paragraph-extraction.ts`

**Process:**
1. **Section extraction**: Uses Lezer syntax tree to extract section nodes (Section, SubSection, Chapter, etc.), extracting titles from `\section{Title}` commands with proper brace matching for nested commands like `\section{\textbf{Title}}`
2. **Environment detection**: Identifies content environments (figure, table, equation, etc.) using syntax tree, filters out nested environments (e.g., tabular inside table)
3. **Paragraph segmentation**: Uses line-based approach with blank line detection for non-environment paragraphs
4. **Section matching**: Each paragraph is matched to the most recent preceding section for context display

**Paragraph Types:**
- Regular paragraphs: Extracted via blank line delimiters, assigned section title
- Environment paragraphs (figure/table/etc.): Extracted via syntax tree, caption takes priority over section title

**SectionInfo Interface:**
```typescript
interface SectionInfo {
  title?: string      // Section title text (without numbering)
  level: number       // Hierarchy level for matching
  from: number        // Start position
  to: number          // End position
}
```

### Entry Header Display

**File:** `components/schema-panel-summary.tsx`

**Header Layout:** `[Type Icon] [Section Title/Caption (75%)] [Number] [Status ✓]`

**Type Icons:**
- 📄 Regular paragraph
- 🖼️ Figure environment
- 📊 Table environment
- 🔢 Algorithm environment
- 📋 Other environments

**Numbering (by type, independent counters):**
- Regular paragraphs: P1, P2, P3...
- Figures: F1, F2, F3...
- Tables: T1, T2, T3...
- Algorithms: A1, A2, A3...
- Other environments: E1, E2, E3...

**Title Priority:**
1. Environment caption (if available)
2. Section title (if available)
3. Empty (no title displayed)

**Example:**
```
📄 Introduction                           P1 ✓
📄 Related Work                           P2 ✓
📄 Deep Learning Methods                  P3 ✓
🖼️ System Architecture Overview           F1 ✓
📊 Comparison with state-of-the-art       T1 ✓
```

### Visual Correspondence

**Connector Lines (Bezier curve + Range highlight bar):**

```
Entry ───╮
         │  ← Bezier curve
         ╰───────●━━━━━●  ← Range highlight bar
                 │     │
                 │     │    Paragraph in editor
                 ●━━━━━●
```

**SVG Structure:**
```svg
<svg width="22">
  <!-- Range highlight bar: covers paragraph top to bottom -->
  <rect x="19" y="paragraphTop" width="2" height="rangeHeight" 
        fill="#999" opacity="0.6" rx="1"/>
  
  <!-- Bezier curve: entry middle → paragraph center -->
  <path d="M 0 entryMiddleY C 11 entryMiddleY, 11 paragraphMiddle, 20 paragraphMiddle"
        stroke="#999" stroke-width="1" fill="none" opacity="0.6"/>
</svg>
```

**Style Parameters:**

| State   | Curve Width | Bar Width | Color   | Opacity |
|---------|-------------|-----------|---------|---------|
| Default | 1px         | 2px       | #999    | 0.6     |
| Hover   | 2px         | 3px       | #098842 | 1.0     |

**Hover State Management:**
- `handleEntryHover` clears all entries' hover states before setting the new one
- Ensures only one entry is highlighted at a time

**Entry Registration Timing:**
- `SchemaPanelEntry` registers itself via `registerEntry` and sets `entryRef` in its useEffect
- This pattern ensures entries exist before connector layer tries to access them (React child useEffects run before parent)

**Initial Layout Fix:**
- Uses `requestAnimationFrame` with 5 frames to ensure curves connect correctly on initial render
- Catches layout shifts during initial mount

### CSS Styling

**File:** `stylesheets/pages/editor/schema-panel.scss`

```scss
.schema-panel-connector-strip {
  position: sticky;
  top: 0;
  width: 22px;
  order: -1;
  overflow: visible;
  pointer-events: none;
}

.schema-panel-entry-connector-svg {
  display: block;
  position: absolute;
  left: 0;
  top: 0;
  width: 22px;
  overflow: visible;
  pointer-events: none;
}

.schema-panel-summary {
  &__header {
    display: flex;
    align-items: center;
    gap: var(--spacing-02);
  }
  
  &__section-title {
    flex: 1 1 75%;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  
  &__number {
    flex-shrink: 0;
    background-color: var(--schema-panel-button-hover-bg-color);
    padding: var(--spacing-01) var(--spacing-02);
    border-radius: var(--border-radius-base);
  }
}

.ol-schema-paragraph-highlight {
  background-color: var(--schema-panel-highlight-bg);
  border-left: 3px solid var(--schema-panel-highlight-color);
  opacity: 0.2;
}
```

## Layout Integration

### Portal Rendering

`SchemaPanelContainer` portals both `SchemaPanel` and `SchemaPanelConnectorStrip` to `view.scrollDOM` in a single `ReactDOM.createPortal()` call. Both use `order: -1` to appear before `.cm-content`.

### Rail System

Schema panel tab in rail controls visibility. When open, sidebar panel hides via `isAnyPanelOpen` prop.

## Feature Flag

```typescript
interface Features {
  schemaPanelVisible?: boolean;
}
```

## Critical Integration Points

1. **CSS Import**: Import `schema-panel.scss` in `stylesheets/pages/all.scss`
2. **CodeMirror Extension**: Register `schemaPanelHighlights()` in `features/source-editor/extensions/index.ts`
3. **Entry Registration**: Entry components self-register to ensure proper timing
4. **Summary Key Matching**: Use `${docId}-${paragraphId}` format for summary lookup
