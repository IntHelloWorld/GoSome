import type { HTMLAttributes, TableHTMLAttributes } from 'react'
import classnames from 'classnames'

type TableStyleProps = {
  bordered?: boolean
  hover?: boolean
  responsive?: boolean | string
  striped?: boolean
  variant?: string
}

export function TableContainer({
  responsive,
  bordered,
  striped,
  children,
  className,
  ...props
}: HTMLAttributes<HTMLDivElement> & TableStyleProps) {
  return (
    <div
      className={classnames('ol-table-container', className, {
        'ol-table-container-bordered': bordered,
        'tw:overflow-x-auto': Boolean(responsive),
        'ol-table-striped': striped,
      })}
      {...props}
    >
      {children}
    </div>
  )
}

export type TableProps = TableHTMLAttributes<HTMLTableElement> &
  TableStyleProps & {
    container?: boolean
  }

function Table({
  className,
  container = true,
  responsive,
  bordered,
  striped,
  hover,
  variant,
  ...props
}: TableProps) {
  const table = (
    <table
      className={classnames(
        'shadcn-table ol-table tw:w-full tw:caption-bottom tw:border-collapse tw:text-sm',
        className,
        {
          'ol-table-bordered': bordered,
          'ol-table-hover': hover,
          'ol-table-striped': striped,
          [`ol-table-${variant}`]: variant,
        }
      )}
      {...props}
    />
  )

  return container ? (
    <TableContainer responsive={responsive} bordered={bordered}>
      {table}
    </TableContainer>
  ) : (
    table
  )
}

export default Table
