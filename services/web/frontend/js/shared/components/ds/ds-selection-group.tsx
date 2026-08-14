import { FieldGroup, FieldLegend, FieldSet } from '@/shared/components/ui/field'

export default function DSSelectionGroup({
  legend,
  className,
  children,
}: {
  legend?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <FieldSet className={className}>
      {legend ? <FieldLegend>{legend}</FieldLegend> : null}
      <FieldGroup>{children}</FieldGroup>
    </FieldSet>
  )
}
