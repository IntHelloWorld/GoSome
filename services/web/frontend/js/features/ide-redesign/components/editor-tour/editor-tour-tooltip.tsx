import {
  NewEditorTourStage,
  useNewEditorTourContext,
} from '../../contexts/new-editor-tour-context'
import Close from '@/shared/components/close'
import Button from '@/shared/components/shadcn/button'
import { useTranslation } from 'react-i18next'
import { useEffect } from 'react'
import { useEditorAnalytics } from '@/shared/hooks/use-editor-analytics'
import {
  AnchoredPopover,
  AnchoredPopoverBody,
  AnchoredPopoverHeader,
  type PopoverPlacement,
} from '@/shared/components/shadcn/anchored-popover'

export default function EditorTourTooltip({
  children,
  target,
  header,
  stage,
  placement,
}: {
  children: React.ReactNode
  target: HTMLElement | null
  header: string
  stage: NewEditorTourStage
  placement?: PopoverPlacement
}) {
  const { t } = useTranslation()
  const {
    shouldShowTourStage,
    dismissTour,
    goToNextStage,
    stageNumber,
    totalStages,
    finishTour,
  } = useNewEditorTourContext()
  const { sendEvent } = useEditorAnalytics()

  const show = shouldShowTourStage(stage)

  useEffect(() => {
    if (show) {
      sendEvent('new-editor-tour-shown', { stage: stageNumber })
    }
  }, [show, stageNumber, sendEvent])

  const isFinalStage = stageNumber === totalStages

  if (!show) {
    return null
  }

  return (
    <AnchoredPopover
      open
      placement={placement}
      target={target}
      onOpenChange={open => {
        if (!open) dismissTour()
      }}
      className="editor-tour-tooltip"
    >
        <AnchoredPopoverHeader>
          {header}
          <Close variant="dark" onDismiss={dismissTour} />
        </AnchoredPopoverHeader>
        <AnchoredPopoverBody>
          {children}
          <div className="editor-tour-tooltip-footer">
            <div>
              {stageNumber}/{totalStages}
            </div>
            {isFinalStage ? (
              <Button onClick={finishTour} variant="link">
                {t('finish')}
              </Button>
            ) : (
              <Button onClick={goToNextStage} variant="link">
                {t('next')}
              </Button>
            )}
          </div>
        </AnchoredPopoverBody>
    </AnchoredPopover>
  )
}
