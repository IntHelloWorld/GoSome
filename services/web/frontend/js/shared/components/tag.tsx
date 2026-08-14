import { useTranslation } from 'react-i18next'
import type { BadgeProps } from '@/shared/components/badge/badge'
import { badgeVariants } from '@/shared/components/ui/badge'
import { cn } from '@/lib/utils'
import MaterialIcon from '@/shared/components/material-icon'
import classnames from 'classnames'
import { forwardRef } from 'react'

type TagProps = Omit<BadgeProps, 'prepend'> & {
  prepend?: React.ReactNode
  contentProps?: React.ComponentProps<'button'>
  closeBtnProps?: React.ComponentProps<'button'>
}

const Tag = forwardRef<HTMLElement, TagProps>(
  (
    {
      as: _as,
      badgeContentRef: _badgeContentRef,
      bg: _bg,
      pill,
      prepend,
      text,
      children,
      contentProps,
      closeBtnProps,
      className,
      ...rest
    },
    ref
  ) => {
    const { t } = useTranslation()

    const content = (
      <>
        {prepend ? <span className="badge-prepend">{prepend}</span> : null}
        <span className="badge-content">{children}</span>
      </>
    )

    return (
      <span
        ref={ref as React.Ref<HTMLSpanElement>}
        className={cn(
          badgeVariants({ variant: 'secondary' }),
          'badge badge-tag',
          pill && 'tw:rounded-full',
          text === 'danger' && 'tw:text-destructive',
          className
        )}
        {...rest}
      >
        {contentProps?.onClick ? (
          <button
            type="button"
            {...contentProps}
            className={classnames(
              'badge-tag-content badge-tag-content-btn',
              contentProps.className
            )}
          >
            {content}
          </button>
        ) : (
          <span
            className={classnames('badge-tag-content', contentProps?.className)}
          >
            {content}
          </span>
        )}
        {closeBtnProps ? (
          <button
            type="button"
            className="badge-close"
            aria-label={t('remove_tag', { tagName: children })}
            {...closeBtnProps}
          >
            <MaterialIcon className="badge-close-icon" type="close" />
          </button>
        ) : null}
      </span>
    )
  }
)

Tag.displayName = 'Tag'

export default Tag
