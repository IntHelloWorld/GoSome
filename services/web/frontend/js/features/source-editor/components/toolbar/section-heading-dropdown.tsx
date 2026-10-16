import classnames from 'classnames'
import {
  useCodeMirrorStateContext,
  useCodeMirrorViewContext,
} from '../codemirror-context'
import {
  findCurrentSectionHeadingLevel,
  setSectionHeadingLevel,
} from '../../extensions/toolbar/sections'
import { useCallback, useMemo, useRef } from 'react'
import OLOverlay from '@/shared/components/ol/ol-overlay'
import OLPopover from '@/shared/components/ol/ol-popover'
import useEventListener from '../../../../shared/hooks/use-event-listener'
import useDropdown from '../../../../shared/hooks/use-dropdown'
import { emitToolbarEvent } from '../../extensions/toolbar/utils/analytics'
import AppIcon from '@/shared/components/app-icon'
import { useTranslation } from 'react-i18next'
import OLTooltip from '@/shared/components/ol/ol-tooltip'

const levels = new Map([
  ['text', 'toolbar_style_normal_text'],
  ['section', 'toolbar_style_section'],
  ['subsection', 'toolbar_style_subsection'],
  ['subsubsection', 'toolbar_style_subsubsection'],
  ['paragraph', 'toolbar_style_paragraph'],
  ['subparagraph', 'toolbar_style_subparagraph'],
])

const levelsEntries = [...levels.entries()]

export const SectionHeadingDropdown = () => {
  const state = useCodeMirrorStateContext()
  const view = useCodeMirrorViewContext()
  const { t } = useTranslation()

  const { open: overflowOpen, onToggle: setOverflowOpen } = useDropdown()

  useEventListener(
    'resize',
    useCallback(() => {
      setOverflowOpen(false)
    }, [setOverflowOpen])
  )

  const toggleButtonRef = useRef<HTMLButtonElement | null>(null)

  const currentLevel = useMemo(
    () => findCurrentSectionHeadingLevel(state),
    [state]
  )

  const currentLabel = currentLevel
    ? t(levels.get(currentLevel.level) ?? currentLevel.level)
    : '---'

  return (
    <>
      <OLTooltip
        id="section-heading-dropdown-tooltip"
        description={t('toolbar_select_style')}
        overlayProps={{ placement: 'bottom' }}
      >
        <button
          ref={toggleButtonRef}
          type="button"
          id="section-heading-menu-button"
          aria-haspopup="true"
          aria-controls="section-heading-menu"
          aria-expanded={overflowOpen}
          aria-label={t('toolbar_choose_section_heading_level')}
          className="ol-cm-toolbar-menu-toggle"
          data-state={overflowOpen ? 'open' : 'closed'}
          onMouseDown={event => event.preventDefault()}
          onClick={() => setOverflowOpen(!overflowOpen)}
        >
          <span>{currentLabel}</span>
          <AppIcon name="chevron_down" />
        </button>
      </OLTooltip>

      {overflowOpen && (
        <OLOverlay
          show
          onHide={() => setOverflowOpen(false)}
          transition={false}
          container={view.dom}
          containerPadding={8}
          placement="bottom-start"
          rootClose
          target={toggleButtonRef.current}
          popperConfig={{
            modifiers: [
              {
                name: 'offset',
                options: {
                  offset: [0, 4],
                },
              },
            ],
          }}
        >
          <OLPopover
            id="popover-toolbar-section-heading"
            className="ol-cm-toolbar-menu-popover"
          >
            <div
              className="ol-cm-toolbar-menu"
              id="section-heading-menu"
              role="menu"
              aria-labelledby="section-heading-menu-button"
            >
              {levelsEntries.map(([level, labelKey]) => (
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={level === currentLevel?.level}
                  key={level}
                  onClick={() => {
                    emitToolbarEvent(view, 'section-level-change')
                    setSectionHeadingLevel(view, level)
                    view.focus()
                    setOverflowOpen(false)
                  }}
                  className={classnames(
                    'ol-cm-toolbar-menu-item',
                    `section-level-${level}`,
                    {
                      'ol-cm-toolbar-menu-item-active':
                        level === currentLevel?.level,
                    }
                  )}
                >
                  <AppIcon
                    name="check"
                    className="ol-cm-toolbar-menu-item-check"
                  />
                  <span>{t(labelKey)}</span>
                </button>
              ))}
            </div>
          </OLPopover>
        </OLOverlay>
      )}
    </>
  )
}
