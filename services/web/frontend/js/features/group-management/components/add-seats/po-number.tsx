import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import FormText from '@/shared/components/form/form-text'
import OLFormCheckbox from '@/shared/components/ol/ol-form-checkbox'
import OLFormControl from '@/shared/components/ol/ol-form-control'
import OLFormGroup from '@/shared/components/ol/ol-form-group'
import OLFormLabel from '@/shared/components/ol/ol-form-label'

type PoNumberProps = {
  error: string | undefined
  validate: (value: string | undefined) => Promise<boolean>
}

function PoNumber({ error, validate }: PoNumberProps) {
  const { t } = useTranslation()
  const [isPoNumberChecked, setIsPoNumberChecked] = useState(false)

  return (
    <>
      <OLFormGroup className="tw:mt-3">
        <OLFormCheckbox
          label={t('i_want_to_add_a_po_number')}
          id="po-number-checkbox"
          checked={isPoNumberChecked}
          onChange={e => setIsPoNumberChecked(e.target.checked)}
        />
      </OLFormGroup>
      {isPoNumberChecked && (
        <OLFormGroup className="tw:mt-2" controlId="po-number">
          <OLFormLabel>{t('po_number')}</OLFormLabel>
          <OLFormControl
            type="text"
            required
            className="tw:w-1/4"
            name="po_number"
            onChange={async e => await validate(e.target.value)}
            isInvalid={Boolean(error)}
          />
          {Boolean(error) && <FormText type="error">{error}</FormText>}
        </OLFormGroup>
      )}
    </>
  )
}

export default PoNumber
