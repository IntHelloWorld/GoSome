import type { MergeAndOverride } from '../../../../../types/utils'
import BadgeLink, { type BadgeLinkProps } from './badge-link'
import Tooltip from '@/shared/components/shadcn/tooltip'
import { useEffect, useRef, useState } from 'react'
import classNames from 'classnames'

type BadgeLinkWithTooltipProps = MergeAndOverride<
  BadgeLinkProps,
  {
    placement?: 'top' | 'right' | 'bottom' | 'left'
    tooltipTitle: string
  }
>

function getElementWidth(el: Element) {
  const elComputedStyle = window.getComputedStyle(el)
  const elPaddingX =
    parseFloat(elComputedStyle.paddingLeft) +
    parseFloat(elComputedStyle.paddingRight)
  const elBorderX =
    parseFloat(elComputedStyle.borderLeftWidth) +
    parseFloat(elComputedStyle.borderRightWidth)
  return el.scrollWidth - elPaddingX - elBorderX
}

function BadgeLinkWithTooltip({
  children,
  tooltipTitle,
  placement = 'bottom',
  ...rest
}: BadgeLinkWithTooltipProps) {
  const badgeContentRef = useRef<HTMLElement>(null)
  const [showTooltip, setShowTooltip] = useState(true)
  const [noMaxWidth, setNoMaxWidth] = useState(false)
  const tooltipId = `badge-tooltip-${rest.href.replace(/\//g, '-')}`

  useEffect(() => {
    if (!badgeContentRef.current) return

    const badgeContentWidth = badgeContentRef.current.scrollWidth
    const badgeElement = badgeContentRef.current.parentElement
    if (badgeElement && badgeContentWidth <= getElementWidth(badgeElement)) {
      setNoMaxWidth(true)
      setShowTooltip(false)
    }
  }, [])

  return (
    <Tooltip
      id={tooltipId}
      description={tooltipTitle}
      hidden={!showTooltip}
      overlayProps={{ placement }}
    >
      <span>
        <BadgeLink
          {...rest}
          badgeContentRef={badgeContentRef}
          badgeLinkClasses={classNames({
            'badge-link-no-max-width': noMaxWidth,
          })}
        >
          {children}
        </BadgeLink>
      </span>
    </Tooltip>
  )
}

export default BadgeLinkWithTooltip
