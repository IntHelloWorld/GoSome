import { StateEffect, StateField } from '@codemirror/state'
import { EditorView, showPanel } from '@codemirror/view'

const toggleToolbarEffect = StateEffect.define<boolean>()
let toolbarPanelDom: HTMLDivElement | null = null

const toolbarState = StateField.define<boolean>({
  create: () => true,
  update: (value, tr) => {
    for (const effect of tr.effects) {
      if (effect.is(toggleToolbarEffect)) {
        value = effect.value
      }
    }
    return value
  },
  provide: f => showPanel.from(f, on => (on ? createToolbarPanel : null)),
})

export function createToolbarPanel() {
  if (!toolbarPanelDom) {
    toolbarPanelDom = document.createElement('div')
    toolbarPanelDom.classList.add('ol-cm-toolbar-portal')
    toolbarPanelDom.id = 'ol-cm-toolbar-portal'
  }

  const dom = toolbarPanelDom
  return { dom, top: true }
}

const toolbarTheme = EditorView.theme({
  // CodeMirror's sticky panel layer uses z-index 300. Toolbar popovers are
  // portalled into the editor root, so they must sit above that layer to avoid
  // being covered by the breadcrumbs rendered inside the top panel.
  '#popover-toolbar-overflow, .ol-cm-toolbar-menu-popover, .ol-cm-toolbar-button-menu-popover':
    {
      zIndex: 301,
    },
  '.ol-cm-toolbar-wrapper': {
    backgroundColor: 'var(--editor-toolbar-bg)',
    color: 'var(--toolbar-btn-color)',
  },
  '.ol-cm-toolbar': {
    flex: 1,
    display: 'flex',
    overflowX: 'hidden',
  },
  '&.overall-theme-dark .ol-cm-toolbar': {
    '& img': {
      filter: 'invert(1)',
    },
  },
  '.ol-cm-toolbar-overflow': {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: '2px',
    width: 'max-content',
    '& > .ol-cm-toolbar-button-group': {
      borderLeft: 'none',
      margin: 0,
      padding: '2px',
    },
  },
  '#popover-toolbar-overflow': {
    width: 'max-content',
    minWidth: 0,
    gap: 0,
    padding: '4px',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'var(--popover)',
    color: 'var(--popover-foreground)',
    boxShadow: 'var(--shadow-md)',
    '& .popover-content, & .popover-body': {
      padding: 0,
    },
    '& .popover-body': {
      color: 'inherit',
    },
    '& .arrow, & .popover-arrow': {
      borderBottomColor: 'rgba(125, 125, 125, 0.2)',
      '&:after': {
        borderBottomColor: 'var(--editor-toolbar-bg)',
      },
    },
  },
  '.ol-cm-toolbar-header': {
    color: 'var(--toolbar-btn-color)',
  },
  '.ol-cm-toolbar-dropdown-divider': {
    borderBottom: '1px solid',
    borderColor: 'var(--toolbar-dropdown-divider-color)',
  },
  // here render both the icons, and hide one depending on if its dark or light mode with &.overall-theme-dark
  '.ol-cm-toolbar-ai-sparkle-gradient': {
    display: 'block',
  },
  '.ol-cm-toolbar-ai-sparkle-white': {
    display: 'none',
  },
  '&.overall-theme-dark .ol-cm-toolbar-ai-sparkle-gradient': {
    display: 'none',
  },
  '&.overall-theme-dark .ol-cm-toolbar-ai-sparkle-white': {
    display: 'block',
  },
  '.ol-cm-toolbar-button-menu-popover:not(.ol-cm-toolbar-button-menu-popover-unstyled)': {
    width: '240px',
    gap: '4px',
    padding: '8px',
    backgroundColor: 'var(--popover)',
    color: 'var(--popover-foreground)',
    borderRadius: 'var(--radius-md)',
    '& > .popover-content, & > .popover-body': {
      padding: 0,
      color: 'inherit',
    },
    '& .arrow, & .popover-arrow': {
      display: 'none',
    },
    '& .list-group': {
      marginBottom: 0,
      backgroundColor: 'var(--editor-toolbar-bg)',
      borderRadius: '4px',
    },
    '& .list-group-item': {
      width: '100%',
      textAlign: 'start',
      display: 'flex',
      alignItems: 'center',
      gap: '5px',
      color: 'var(--toolbar-btn-color)',
      borderColor: 'var(--editor-toolbar-bg)',
      background: 'none',
      '&:hover, &:focus': {
        backgroundColor: 'rgba(125, 125, 125, 0.2)',
      },
    },
    '& [data-slot="item-group"]': {
      gap: '4px',
    },
    '& [data-slot="item"]': {
      padding: '10px 12px',
      gap: '10px',
      color: 'inherit',
      borderColor: 'var(--border)',
      backgroundColor: 'transparent',
      '&:hover, &:focus-visible': {
        backgroundColor: 'var(--accent)',
        color: 'var(--accent-foreground)',
      },
    },
  },
  '.ol-cm-toolbar-button-group': {
    display: 'flex',
    alignItems: 'center',
    flexShrink: '0',
    whiteSpace: 'nowrap',
    flexWrap: 'nowrap',
    padding: '0 4px',
    margin: '2px 0',
    lineHeight: '1',
    borderLeft: '1px solid rgba(125, 125, 125, 0.3)',
    '&.ol-cm-toolbar-end': {
      borderLeft: 'none',
    },
    '&.ol-cm-toolbar-stretch': {
      flex: '1 1 auto',
      minWidth: '24px',
      '.editor-toggle-switch + &': {
        borderLeft: 'none', // avoid a left border when no toolbar buttons are shown
      },
    },
    '&.ol-cm-toolbar-button-group-overflowed': {
      borderLeft: 'none',
      width: 0,
      minWidth: 0,
      padding: 0,
      overflow: 'hidden',
    },
  },
  '.ol-cm-toolbar-button': {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: '0',
    padding: '0',
    margin: '0 1px',
    backgroundColor: 'transparent',
    border: 'none',
    borderRadius: 'var(--editor-radius-tool)',
    lineHeight: '1',
    width: '28px',
    height: '28px',
    overflow: 'hidden',
    color: 'inherit',
    '& .app-icon, & svg': {
      width: '16px',
      height: '16px',
      fontSize: '16px',
    },
    '&:hover, &:focus, &:active, &.active': {
      backgroundColor: 'rgba(125, 125, 125, 0.1)',
      color: 'inherit',
      boxShadow: 'none',
      '&[aria-disabled="true"]': {
        opacity: '0.2',
      },
    },
    '&.active, &:active': {
      backgroundColor: 'rgba(125, 125, 125, 0.2)',
    },
    '&[aria-disabled="true"]': {
      opacity: '0.2',
      cursor: 'not-allowed',
    },
    '.ol-cm-toolbar-button-group-overflowed &': {
      display: 'none',
    },
    '&.ol-cm-toolbar-button-math': {
      fontFamily: '"Noto Serif", serif',
      fontSize: '16px',
      fontWeight: 700,
    },
  },
  '&.overall-theme-dark .ol-cm-toolbar-button': {
    opacity: 0.8,
    '&:hover, &:focus, &:active, &.active': {
      backgroundColor: 'rgba(125, 125, 125, 0.2)',
    },
    '&.active, &:active': {
      backgroundColor: 'rgba(125, 125, 125, 0.4)',
    },
    '&[aria-disabled="true"]': {
      opacity: 0.2,
    },
  },
  '.ol-cm-toolbar-end': {
    justifyContent: 'flex-end',
    '& .badge': {
      marginRight: '5px',
    },
  },
  '.ol-cm-toolbar-overflow-toggle': {
    display: 'none',
    '&.ol-cm-toolbar-overflow-toggle-visible': {
      display: 'flex',
    },
  },
  '.ol-cm-toolbar-menu-toggle': {
    background: 'transparent',
    border: 'none',
    color: 'inherit',
    borderRadius: 'var(--editor-radius-tool)',
    opacity: 0.8,
    width: '112px',
    height: '28px',
    fontSize: '13px',
    fontWeight: '600',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '6px',
    padding: '0 8px',
    '& > span': {
      flex: '1 1 auto',
      minWidth: 0,
      overflow: 'hidden',
      textAlign: 'left',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    },
    '& > .app-icon': {
      flexShrink: 0,
      width: '14px',
      height: '14px',
    },
    '&:hover, &:focus, &.active, &[data-state="open"]': {
      backgroundColor: 'rgba(125, 125, 125, 0.1)',
      opacity: '1',
      color: 'inherit',
    },
    '& .caret': {
      marginTop: '0',
    },
  },
  '.ol-cm-toolbar-menu-popover': {
    width: '160px',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-md)',
    boxShadow: 'var(--shadow-md)',
    backgroundColor: 'var(--popover)',
    color: 'var(--popover-foreground)',
    padding: '4px',
    '&.bottom': {
      marginTop: '1px',
    },
    '&.top': {
      marginBottom: '1px',
    },
    '& .arrow, & .popover-arrow': {
      display: 'none',
    },
    '& .popover-content, & > .popover-body': {
      padding: '0',
      color: 'inherit',
    },
    '& .ol-cm-toolbar-menu': {
      width: '100%',
      display: 'flex',
      flexDirection: 'column',
      boxSizing: 'border-box',
      fontSize: '14px',
    },
    '& .ol-cm-toolbar-menu-item': {
      border: 'none',
      background: 'none',
      padding: '6px 8px',
      height: '32px',
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      borderRadius: 'var(--radius-sm)',
      fontWeight: '500',
      color: 'inherit',
      '&.ol-cm-toolbar-menu-item-active': {
        backgroundColor: 'var(--accent)',
        color: 'var(--accent-foreground)',
      },
      '&:hover, &:focus-visible': {
        backgroundColor: 'var(--accent)',
        color: 'var(--accent-foreground)',
      },
      '&.section-level-body': {
        fontWeight: 'normal',
      },
      '& .ol-cm-toolbar-menu-item-check': {
        width: '14px',
        height: '14px',
        opacity: 0,
      },
      '&[aria-checked="true"] .ol-cm-toolbar-menu-item-check': {
        opacity: 1,
      },
    },
  },
  '&.overall-theme-dark .ol-cm-toolbar-table-grid': {
    '& td.active': {
      outlineColor: 'white',
      background: 'rgb(125, 125, 125)',
    },
  },
  '.ol-cm-toolbar-table-grid': {
    borderCollapse: 'separate',
    tableLayout: 'fixed',
    fontSize: '6px',
    cursor: 'pointer',
    width: '160px',
    '& td': {
      outline: '1px solid #E7E9EE',
      outlineOffset: '-2px',
      width: '16px',
      height: '16px',

      '&.active': {
        outlineColor: '#3265B2',
        background: '#F1F4F9',
      },
    },
  },
  '.ol-cm-toolbar-table-size-label': {
    maxWidth: '160px',
    fontFamily: 'Lato, sans-serif',
    fontSize: '12px',
  },
  '.ol-cm-toolbar-table-grid-popover': {
    maxWidth: 'unset',
    padding: '8px',
    boxShadow: '0 5px 10px rgba(0, 0, 0, 0.2)',
    borderRadius: '4px',
    backgroundColor: 'var(--editor-toolbar-bg)',
    pointerEvents: 'all',
    color: 'var(--toolbar-btn-color)',
  },
  '.ol-cm-toolbar-button-menu-popover-unstyled': {
    maxWidth: 'unset',
    background: 'transparent',
    border: 0,
    padding: '0 8px 8px 160px',
    boxShadow: 'none',
    pointerEvents: 'none',
  },
})

const toolbarBorderTheme = EditorView.baseTheme({
  '&light.overall-theme-dark .cm-panels-top': {
    borderBottom: '1px solid var(--border-divider-dark)',
  },
})

/**
 * A panel which contains the editor toolbar, provided by a state field which allows the toolbar to be toggled,
 * and styles for the toolbar.
 */
export const toolbarPanel = () => [
  toolbarState,
  toolbarTheme,
  toolbarBorderTheme,
]
