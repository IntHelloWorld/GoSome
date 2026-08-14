import useSelectColor from '../../hooks/use-select-color'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import ShadcnTooltip from '@/shared/components/shadcn/tooltip'
import MaterialIcon from '@/shared/components/material-icon'

const PRESET_COLORS: ReadonlyArray<{ color: string; name: string }> = [
  { color: '#A7B1C2', name: 'Grey' },
  { color: '#F04343', name: 'Red' },
  { color: '#DD8A3E', name: 'Orange' },
  { color: '#E4CA3E', name: 'Yellow' },
  { color: '#33CF67', name: 'Green' },
  { color: '#43A7F0', name: 'Light blue' },
  { color: '#434AF0', name: 'Dark blue' },
  { color: '#B943F0', name: 'Purple' },
  { color: '#FF4BCD', name: 'Pink' },
]

type ColorPickerItemProps = {
  color: string
  name: string
}

function ColorPickerItem({ color, name }: ColorPickerItemProps) {
  const { selectColor, selectedColor, pickingCustomColor } = useSelectColor()
  const { t } = useTranslation()

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter' || event.key === ' ') {
      selectColor(color)
    }
  }

  return (
    /* eslint-disable-next-line jsx-a11y/click-events-have-key-events,
      jsx-a11y/no-static-element-interactions, jsx-a11y/interactive-supports-focus */
    <div
      aria-label={`${name}, ${t('set_color')}`}
      className="color-picker-item"
      onClick={() => selectColor(color)}
      role="button"
      style={{ backgroundColor: color }}
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      <span id={name} className="tw:sr-only">
        {t('select_color', { name })}
      </span>
      {!pickingCustomColor && color === selectedColor && (
        <MaterialIcon type="check" className="color-picker-item-icon" />
      )}
    </div>
  )
}

function MoreButton() {
  const {
    selectedColor,
    selectColor,
    showCustomPicker,
    openCustomPicker,
    closeCustomPicker,
  } = useSelectColor()
  const [localColor, setLocalColor] = useState<string>()
  const [hexValue, setHexValue] = useState('')
  const { t } = useTranslation()

  useEffect(() => {
    setLocalColor(selectedColor)
    setHexValue(selectedColor?.toUpperCase() || '')
  }, [selectedColor])

  function selectCustomColor(color: string) {
    const normalizedColor = color.toUpperCase()
    setLocalColor(normalizedColor)
    setHexValue(normalizedColor)
    selectColor(normalizedColor)
  }

  function updateHexValue(value: string) {
    setHexValue(value)
    if (/^#[0-9A-F]{6}$/i.test(value)) {
      selectCustomColor(value)
    }
  }

  const isCustomColorSelected =
    localColor && !PRESET_COLORS.some(colorObj => colorObj.color === localColor)

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter' || event.key === ' ') {
      if (showCustomPicker) {
        closeCustomPicker()
      } else {
        openCustomPicker()
      }
    }
  }

  return (
    <div
      className={`color-picker-more-wrapper${showCustomPicker ? ' is-open' : ''}`}
    >
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events,
      jsx-a11y/no-static-element-interactions, jsx-a11y/interactive-supports-focus */}
      <div
        aria-expanded={showCustomPicker}
        aria-label={t('choose_a_custom_color')}
        className="color-picker-item more-button"
        role="button"
        onClick={showCustomPicker ? closeCustomPicker : openCustomPicker}
        style={{
          backgroundColor: isCustomColorSelected
            ? localColor || selectedColor
            : 'white',
        }}
        tabIndex={0}
        onKeyDown={handleKeyDown}
      >
        <ShadcnTooltip
          key="tooltip-color-picker-plus"
          id="tooltip-color-picker-plus"
          description={t('choose_a_custom_color')}
          overlayProps={{ placement: 'bottom', trigger: ['hover', 'focus'] }}
        >
          <div>
            {isCustomColorSelected ? (
              <MaterialIcon type="check" className="color-picker-item-icon" />
            ) : showCustomPicker ? (
              <MaterialIcon
                type="expand_more"
                className="color-picker-more-open"
              />
            ) : (
              <MaterialIcon type="add" className="color-picker-more" />
            )}
          </div>
        </ShadcnTooltip>
      </div>
      {showCustomPicker && (
        <>
          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events,
      jsx-a11y/no-static-element-interactions, jsx-a11y/interactive-supports-focus */}
          <button
            aria-label={t('close')}
            className="popover-backdrop"
            type="button"
            onClick={() => closeCustomPicker()}
          />
          <div
            aria-label={t('choose_a_custom_color')}
            className="custom-picker"
            role="group"
          >
            <label className="tw:sr-only" htmlFor="custom-tag-color">
              {t('choose_a_custom_color')}
            </label>
            <input
              id="custom-tag-color"
              className="custom-color-input"
              type="color"
              value={localColor}
              onChange={event => selectCustomColor(event.target.value)}
            />
            <input
              aria-label={`${t('choose_a_custom_color')} (HEX)`}
              className="shadcn-input custom-color-value"
              inputMode="text"
              maxLength={7}
              value={hexValue}
              onBlur={() => setHexValue(localColor?.toUpperCase() || '')}
              onChange={event => updateHexValue(event.target.value)}
            />
          </div>
        </>
      )}
    </div>
  )
}

export function ColorPicker({
  disableCustomColor,
  selectRandomColorWhenEmpty = true,
}: {
  disableCustomColor?: boolean
  selectRandomColorWhenEmpty?: boolean
}) {
  const { selectColor, selectedColor } = useSelectColor()

  useEffect(() => {
    if (selectRandomColorWhenEmpty && !selectedColor) {
      selectColor(
        PRESET_COLORS[Math.floor(Math.random() * PRESET_COLORS.length)].color
      )
    }
  }, [selectColor, selectRandomColorWhenEmpty, selectedColor])

  return (
    <div className="color-picker-grid">
      {PRESET_COLORS.map(({ color, name }) => (
        <ColorPickerItem color={color} name={name} key={color} />
      ))}
      {!disableCustomColor && <MoreButton />}
    </div>
  )
}
