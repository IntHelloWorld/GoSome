import { useTranslation } from 'react-i18next'
import Button from '@/shared/components/shadcn/button'

type UniversityNameProps = {
  name: string
  onClick: () => void
}

function UniversityName({ name, onClick }: UniversityNameProps) {
  const { t } = useTranslation()

  return (
    <p>
      {name}
      <span className="tw:text-sm">
        {' '}
        <Button
          variant="link"
          onClick={onClick}
          className="tw:h-auto tw:px-1 tw:py-0"
        >
          {t('change')}
        </Button>
      </span>
    </p>
  )
}

export default UniversityName
