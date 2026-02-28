# Schema Panel Feature

## Overview

The Schema Panel is a left-side panel displaying AI-generated summaries for each paragraph of a LaTeX document, helping users quickly understand and navigate long academic documents.

**Key Features:**
- Paragraph extraction using blank lines and section headers as delimiters
- Section title tracking (without numbering) for context
- Visual correspondence: Bezier curves with range highlight bars connecting entries to paragraphs
- **Bidirectional sync system** with 6 status states
- **AI-powered summary and document generation**
- **Auto-expiry detection** when document content changes
- Summary folding (200 character threshold)
- Two views: Current File and Overview
- Integrated with new editor's rail system

---

## Bidirectional Sync System

### Status States

The sync system tracks 6 states for each summary entry:

| Status | Icon | Color | Meaning |
|--------|------|-------|---------|
| `empty` | Hollow circle | Gray | No summary yet |
| `unsynced` | Solid circle | Orange | Summary out of sync with document |
| `synced` | Checkmark | Green | Summary is up to date |
| `edited` | Pencil | Blue | User has manually edited |
| `generating` | Spinner | - | AI is generating |
| `error` | Exclamation | Red | Save/AI failed |

### Status Transitions

```
Initial: empty (shows "No Summary")

On user edit → edited → auto-save
On AI generate start → generating
On AI generate success → synced
On AI generate failure → error (retryable)
On document change → unsynced (if paragraph modified)
```

### AI Generation

**Two directions:**
1. **Document → Summary**: Generate concise summary from paragraph text
2. **Summary → Document**: Generate paragraph content from summary

**Configuration** (in `settings.defaults.js`):
```javascript
ai: {
  enabled: process.env.AI_ENABLED === 'true',
  model: process.env.AI_MODEL || 'gpt-4o-mini',
  baseUrl: process.env.AI_BASE_URL || 'https://api.openai.com/v1',
  apiKey: process.env.AI_API_KEY,
}
```

**API Endpoints:**
- `PUT /project/:projectId/docs/:docId/summaries/:paragraphId` - Save summary
- `GET /project/:projectId/docs/:docId/summaries` - Get all summaries
- `POST /project/:projectId/docs/:docId/summaries/:paragraphId/generate` - AI generate summary
- `POST /project/:projectId/docs/:docId/summaries/:paragraphId/generate-doc` - AI generate document

### Error Handling

- **Auto-retry**: 3 attempts with exponential backoff (1s, 2s, 4s)
- **Manual retry**: Click error icon to retry
- **Graceful degradation**: Local edits preserved on failure

---

## Architecture

### Component Hierarchy

```
SchemaPanelRoot
  └── SchemaPanelWidthProvider
        └── SchemaPanelConnectorProvider
              └── SchemaPanelContainer (portal to scrollDOM)
                    ├── SchemaPanel
                    │    ├── SchemaPanelHeader (includes batch generate button)
                    │    ├── SchemaPanelCurrentFile
                    │    │    └── SchemaPanelEntry[]
                    │    │         └── SchemaPanelSummary
                    │    │              ├── SchemaPanelStatusIcon (NEW)
                    │    │              └── SchemaPanelAiButtons (NEW)
                    │    ├── SchemaPanelOverview
                    │    └── SchemaPanelTabs
                    └── SchemaPanelConnectorStrip
                          └── SchemaPanelConnectorLayer[]
```

### Context Structure

- **SchemaSummariesContext**: Summary data, actions, and sync status management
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
│   ├── schema-panel-summary.tsx          # Updated: status icon, AI buttons, empty state
│   ├── schema-panel-overview.tsx
│   ├── schema-panel-header.tsx           # Updated: batch generate button
│   ├── schema-panel-tabs.tsx
│   ├── schema-panel-empty-state.tsx
│   ├── schema-panel-status-icon.tsx      # NEW: 6-state icon component
│   ├── schema-panel-ai-buttons.tsx       # NEW: AI action buttons
│   └── schema-language-selector.tsx
├── context/
│   ├── schema-summaries-context.tsx      # Updated: sync status, retry logic
│   ├── schema-panel-view-context.tsx
│   ├── schema-panel-hover-context.tsx
│   ├── schema-panel-connector-context.tsx
│   └── schema-panel-providers.tsx
├── extensions/
│   ├── schema-panel-highlights.ts
│   └── schema-panel-change-listener.ts   # NEW: document change detection
├── hooks/
│   ├── use-paragraph-extraction.ts
│   ├── use-schema-panel-layout.ts
│   ├── use-schema-language.ts
│   ├── use-schema-panel-styles.ts
│   ├── use-sync-status.ts                # NEW: sync status computation
│   └── use-ai-config.ts                  # NEW: AI configuration
└── utils/
    ├── paragraph-icon.ts
    └── paragraph-numbering.ts
```

### Backend Structure

```
modules/schema-panel/app/src/
├── SchemaPanelRouter.mjs           # Updated: AI generation routes
├── SchemaPanelController.mjs       # Updated: AI controller methods
└── AiSummaryService.mjs            # NEW: AI service using Vercel AI SDK

app/src/
├── Features/SchemaPanel/
│   └── SchemaSummaryHandler.mjs    # Updated: projectId parameter
└── models/
    └── SchemaSummary.mjs           # Updated: syncStatus, paragraphHash fields
```

---

## Core Features

### Paragraph Extraction

**File:** `hooks/use-paragraph-extraction.ts`

**Process:**
1. **Section extraction**: Uses Lezer syntax tree to extract section nodes
2. **Environment detection**: Identifies content environments (figure, table, equation, etc.)
3. **Paragraph segmentation**: Uses line-based approach with blank line detection
4. **Section matching**: Each paragraph matched to most recent preceding section

**Paragraph Types:**
- Regular paragraphs: Extracted via blank line delimiters
- Environment paragraphs: Extracted via syntax tree, caption takes priority

### Entry Header Display

**Header Layout:** `[Status Icon] [Type Icon] [Section Title (75%)] [Number]`

**Type Icons:**
- 📄 Regular paragraph
- 🖼️ Figure environment
- 📊 Table environment
- 🔢 Algorithm environment

**Numbering (by type, independent counters):**
- Regular: P1, P2, P3...
- Figures: F1, F2, F3...
- Tables: T1, T2, T3...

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

**Style Parameters:**

| State   | Curve Width | Bar Width | Color   | Opacity |
|---------|-------------|-----------|---------|---------|
| Default | 1px         | 2px       | #999    | 0.6     |
| Hover   | 2px         | 3px       | #098842 | 1.0     |

### Document Change Detection

**File:** `extensions/schema-panel-change-listener.ts`

- Listens to CodeMirror `update` events
- Compares changed ranges with summary `from`/`to` ranges
- Uses 300ms debounce to avoid excessive updates
- Marks affected summaries as `unsynced`

### Empty State UI

When no summary exists:
- Shows "No Summary" placeholder with icon
- "Generate" button to trigger AI generation
- Consistent styling with panel design

---

## Data Models

### SchemaSummary (TypeScript)

```typescript
interface SchemaSummary {
  id: string
  docId: string
  projectId: string              // Required for MongoDB
  paragraphId: string
  from: number
  to: number
  summary: string
  sectionTitle?: string
  sectionLevel?: number
  createdAt: Date
  updatedAt: Date
  status: 'pending' | 'generating' | 'completed' | 'error'
  syncStatus?: 'empty' | 'unsynced' | 'synced' | 'edited' | 'generating' | 'error'
  paragraphHash?: string         // For change detection
  lastSyncAt?: Date
  language: string
}
```

---

## Layout Integration

### Portal Rendering

`SchemaPanelContainer` portals both `SchemaPanel` and `SchemaPanelConnectorStrip` to `view.scrollDOM`. Both use `order: -1` to appear before `.cm-content`.

### Rail System

Schema panel tab in rail controls visibility. When open, sidebar panel hides via `isAnyPanelOpen` prop.

---

## Feature Flags

```typescript
interface Features {
  schemaPanelVisible?: boolean;
}

// AI Configuration (settings)
interface AiConfig {
  enabled: boolean;
  model: string;
  baseUrl: string;
  apiKey: string | null;
}
```

---

## Critical Integration Points

1. **CSS Import**: Import `schema-panel.scss` in `stylesheets/pages/all.scss`
2. **CodeMirror Extension**: Register `schemaPanelHighlights()` and `schemaPanelChangeListener()` in `features/source-editor/extensions/index.ts`
3. **Entry Registration**: Entry components self-register to ensure proper timing
4. **Summary Key Matching**: Use `${docId}-${paragraphId}` format for summary lookup
5. **projectId Required**: All summary operations must include `projectId` for MongoDB validation

---

## Testing

- **Backend Unit Tests**: `test/unit/src/Features/SchemaPanel/`
- **Frontend Component Tests**: `test/frontend/features/schema-panel/`
- **E2E Tests**: `test/acceptance/src/SchemaPanelE2ETests.mjs`
