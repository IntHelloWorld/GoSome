import Button from '@/shared/components/shadcn/button'
import Setting from './setting'

export default function ButtonSetting({
  id,
  label,
  buttonText,
  onClick,
  description,
  disabled,
}: {
  id: string
  label: string
  buttonText: string
  onClick: () => void
  description?: string
  disabled?: boolean
}) {
  return (
    <Setting controlId={id} label={label} description={description}>
      <Button
        id={id}
        variant="secondary"
        size="sm"
        onClick={onClick}
        disabled={disabled}
      >
        {buttonText}
      </Button>
    </Setting>
  )
}
