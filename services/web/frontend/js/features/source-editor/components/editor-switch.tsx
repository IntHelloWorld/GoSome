import { ChangeEvent, FC, memo, useCallback } from 'react'
import OLTooltip from '@/shared/components/ol/ol-tooltip'
import { sendMB } from '../../../infrastructure/event-tracking'
import { useTranslation } from 'react-i18next'
import { useEditorPropertiesContext } from '@/features/ide-react/context/editor-properties-context'

function EditorSwitch() {
  const { t } = useTranslation()
  const { showVisual: visual, setShowVisual: setVisual } =
    useEditorPropertiesContext()

  const handleChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const editorType = event.target.value

      switch (editorType) {
        case 'cm6':
          setVisual(false)
          break

        case 'composer':
          setVisual(true)
          break
      }

      sendMB('editor-switch-change', { editorType })
    },
    [setVisual]
  )

  return (
    <div
      className="editor-toggle-switch"
      aria-label={t('toolbar_code_visual_editor_switch')}
    >
      <fieldset className="toggle-switch">
        <legend className="tw:sr-only">
          {t('toolbar_code_visual_editor_switch')}
        </legend>

        <input
          type="radio"
          name="editor"
          value="cm6"
          id="editor-switch-cm6"
          className="toggle-switch-input"
          checked={!visual}
          onChange={handleChange}
        />
        <label htmlFor="editor-switch-cm6" className="toggle-switch-label">
          <span>{t('code_editor')}</span>
        </label>

        <RichTextToggle checked={visual} handleChange={handleChange} />
      </fieldset>
    </div>
  )
}

const RichTextToggle: FC<{
  checked: boolean
  handleChange: (event: ChangeEvent<HTMLInputElement>) => void
}> = ({ checked, handleChange }) => {
  const { t } = useTranslation()

  return (
    <OLTooltip
      id="rich-text-toggle-tooltip"
      description={t('toolbar_change_editor_mode')}
      overlayProps={{ placement: 'bottom' }}
      tooltipProps={{ className: 'tooltip-wide' }}
    >
      <span>
        <input
          type="radio"
          name="editor"
          value="composer"
          id="editor-switch-composer"
          className="toggle-switch-input"
          checked={checked}
          onChange={handleChange}
        />
        <label htmlFor="editor-switch-composer" className="toggle-switch-label">
          <span>{t('visual_editor')}</span>
        </label>
      </span>
    </OLTooltip>
  )
}

export default memo(EditorSwitch)
