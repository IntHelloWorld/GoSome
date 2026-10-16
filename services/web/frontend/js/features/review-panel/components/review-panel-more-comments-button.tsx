import {
  type CSSProperties,
  FC,
  memo,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import AppIcon from '@/shared/components/app-icon'
import classNames from 'classnames'
import { useTranslation } from 'react-i18next'
import OLButton from '@/shared/components/ol/ol-button'

const FLOATING_BUTTON_EDGE_GAP = 12

const MoreCommentsButton: FC<{
  onClick: () => void
  direction: 'upward' | 'downward'
}> = ({ onClick, direction }) => {
  const { t } = useTranslation()
  const containerRef = useRef<HTMLDivElement>(null)
  const [floatingStyle, setFloatingStyle] = useState<CSSProperties>()

  useLayoutEffect(() => {
    const buttonContainer = containerRef.current
    const dockedPanel = buttonContainer?.closest<HTMLElement>(
      '.editor-right-docked-panel'
    )

    // Keep the legacy editor positioning contract outside the docked workspace.
    if (!buttonContainer || !dockedPanel) return

    const viewport = buttonContainer.closest<HTMLElement>(
      '.review-panel-scroll-container'
    )!
    const footer = dockedPanel.querySelector<HTMLElement>(
      '.review-panel-footer'
    )!

    const updatePosition = () => {
      const viewportRect = viewport.getBoundingClientRect()
      const footerRect = footer.getBoundingClientRect()

      setFloatingStyle({
        left: viewportRect.left,
        width: viewportRect.width,
        ...(direction === 'upward'
          ? { top: viewportRect.top + FLOATING_BUTTON_EDGE_GAP, bottom: 'auto' }
          : {
              top: 'auto',
              bottom:
                window.innerHeight - footerRect.top + FLOATING_BUTTON_EDGE_GAP,
            }),
      })
    }

    updatePosition()

    const resizeObserver = new ResizeObserver(updatePosition)
    resizeObserver.observe(dockedPanel)
    resizeObserver.observe(viewport)
    resizeObserver.observe(footer)
    window.addEventListener('resize', updatePosition)

    return () => {
      resizeObserver.disconnect()
      window.removeEventListener('resize', updatePosition)
    }
  }, [direction])

  return (
    <div
      ref={containerRef}
      style={floatingStyle}
      className={classNames('review-panel-more-comments-button-container', {
        downwards: direction === 'downward',
        upwards: direction === 'upward',
      })}
    >
      <OLButton variant="secondary" size="sm" onClick={onClick}>
        <AppIcon name={`arrow_${direction}_alt`} />
        {t('more_comments')}
      </OLButton>
    </div>
  )
}

export default memo(MoreCommentsButton)
