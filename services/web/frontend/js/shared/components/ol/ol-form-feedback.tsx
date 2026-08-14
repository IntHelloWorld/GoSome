import FormFeedback from '@/shared/components/form/form-feedback'

type OLFormFeedbackProps = React.PropsWithChildren<{
  className?: string
  type?: 'valid' | 'invalid'
}>

function OLFormFeedback(props: OLFormFeedbackProps) {
  return <FormFeedback {...props} />
}

export default OLFormFeedback
