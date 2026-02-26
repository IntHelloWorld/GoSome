# Schema Panel Feature

## Overview

The Schema Panel is a left-side panel displaying LLM-generated summaries for each paragraph of a LaTeX document, helping users quickly understand and navigate long academic documents.

**Key Features:**
- Paragraph extraction using blank lines and section headers as delimiters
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
└── hooks/
    ├── use-paragraph-extraction.ts
    ├── use-schema-panel-layout.ts
    ├── use-schema-language.ts
    └── use-schema-panel-styles.ts
```

## Core Features

### Paragraph Extraction

**File:** `hooks/use-paragraph-extraction.ts`

Identifies paragraph boundaries via blank lines and section commands, extracts text between boundaries, generates unique IDs (`para-0`, `para-1`, etc.).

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

## Common Pitfalls

### Entry Ref Not Set

**Symptom:** `positionedEntries` always empty, connector lines not rendered

**Root Cause:** Parent's `registerEntry` runs after child's `updateEntry`, so entry doesn't exist when ref is set

**Fix:** Entry component calls `registerEntry` before `updateEntry` in its useEffect:
```typescript
useEffect(() => {
  registerEntry(paragraph.id, paragraph.from, paragraph.to)
  updateEntry(paragraph.id, { entryRef })
}, [paragraph.id, paragraph.from, paragraph.to])
```

### Hover State Stuck

**Symptom:** Multiple entries stay highlighted after hovering

**Fix:** Clear all hover states before setting new one in `handleEntryHover`

### Initial Curve Misalignment

**Symptom:** Curve doesn't connect to entry on first render, requires scroll to fix

**Fix:** Use `requestAnimationFrame` loop for first 5 frames to catch layout shifts
