import { Badge } from '@/shared/components/ui/badge'

type RailIndicatorProps = {
  type: 'danger' | 'warning' | 'info'
  count: number
}

function formatNumber(num: number) {
  if (num > 99) {
    return '99+'
  }
  return Math.floor(num).toString()
}

export const RailIndicator = ({ count, type }: RailIndicatorProps) => {
  const variant = type === 'danger' ? 'destructive' : 'secondary'
  return <Badge variant={variant}>{formatNumber(count)}</Badge>
}
