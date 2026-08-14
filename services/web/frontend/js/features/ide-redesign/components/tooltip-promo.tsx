import Close from '@/shared/components/close'
import { useEditorContext } from '@/shared/context/editor-context'
import useTutorial from '@/shared/hooks/promotions/use-tutorial'
import { isSplitTestEnabled } from '@/utils/splitTestUtils'
import classNames from 'classnames'
import { useCallback, useEffect } from 'react'
import {
  AnchoredPopover,
  AnchoredPopoverBody,
  AnchoredPopoverHeader,
  type PopoverPlacement,
} from '@/shared/components/shadcn/anchored-popover'

/** @knipignore keep this file around even when there is no current promo using it */
export default function TooltipPromotion({
  target,
  tutorialKey,
  eventData,
  className,
  content,
  header,
  placement = 'bottom',
  splitTestName,
}: {
  target: HTMLElement | null
  tutorialKey: string
  eventData: Record<string, any>
  className?: string
  content: string
  header?: string
  placement?: PopoverPlacement
  splitTestName?: string
}) {
  const { inactiveTutorials } = useEditorContext()
  const { showPopup, tryShowingPopup, hideUntilReload, dismissTutorial } =
    useTutorial(tutorialKey, eventData)

  useEffect(() => {
    if (!inactiveTutorials.includes(tutorialKey)) {
      tryShowingPopup()
    }
  }, [tryShowingPopup, inactiveTutorials, tutorialKey])

  const isInSplitTestIfNeeded = splitTestName
    ? isSplitTestEnabled(splitTestName)
    : true

  const onHide = useCallback(() => {
    hideUntilReload()
  }, [hideUntilReload])

  const onDismiss = useCallback(() => {
    dismissTutorial()
  }, [dismissTutorial])

  if (!target || !isInSplitTestIfNeeded) {
    return null
  }

  return (
    <AnchoredPopover
      placement={placement}
      open={showPopup}
      target={target}
      onOpenChange={open => {
        if (!open) onHide()
      }}
    >
        {header && (
          <AnchoredPopoverHeader>
            {header}
            <Close variant="dark" onDismiss={onDismiss} />
          </AnchoredPopoverHeader>
        )}

        <AnchoredPopoverBody className={classNames(className)}>
          {content}
          {!header && <Close variant="dark" onDismiss={onDismiss} />}
        </AnchoredPopoverBody>
    </AnchoredPopover>
  )
}
