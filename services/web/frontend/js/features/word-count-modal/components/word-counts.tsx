import { type FC } from 'react'
import { type ServerWordCountData } from '@/features/word-count-modal/components/word-count-data'
import { useTranslation } from 'react-i18next'
import OLNotification from '@/shared/components/ol/ol-notification'

export const WordCounts: FC<{
  data: ServerWordCountData
}> = ({ data }) => {
  const { t } = useTranslation()
  const rows = [
    [t('total_words'), data.textWords],
    [t('headers'), data.headers],
    [t('math_inline'), data.mathInline],
    [t('math_display'), data.mathDisplay],
  ]

  return (
    <div className="tw:w-full">
      {data.messages ? (
        <OLNotification
          type="error"
          content={<p style={{ whiteSpace: 'pre-wrap' }}>{data.messages}</p>}
        />
      ) : null}

      <dl className="tw:grid tw:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] tw:gap-x-4 tw:gap-y-2">
        {rows.map(([label, value]) => (
          <div key={label} className="tw:contents">
            <dt className="tw:text-right tw:font-normal">{label}:</dt>
            <dd className="tw:m-0">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
