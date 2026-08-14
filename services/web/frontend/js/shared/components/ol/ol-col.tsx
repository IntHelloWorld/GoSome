import { cn } from '@/lib/utils'

type Breakpoint = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl'
type BreakpointValue =
  | boolean
  | number
  | 'auto'
  | {
      offset?: number
      order?: number | 'first' | 'last'
      span?: boolean | number | 'auto'
    }

type OLColProps = React.HTMLAttributes<HTMLElement> & {
  as?: React.ElementType
  xs?: BreakpointValue
  sm?: BreakpointValue
  md?: BreakpointValue
  lg?: BreakpointValue
  xl?: BreakpointValue
  xxl?: BreakpointValue
}

const breakpoints: Breakpoint[] = ['xs', 'sm', 'md', 'lg', 'xl', 'xxl']

const spanClasses: Record<Breakpoint, Record<string, string>> = {
  xs: {
    true: 'tw:w-0! tw:flex-1',
    auto: 'tw:w-auto! tw:flex-none',
    1: 'tw:w-1/12!',
    2: 'tw:w-2/12!',
    3: 'tw:w-3/12!',
    4: 'tw:w-4/12!',
    5: 'tw:w-5/12!',
    6: 'tw:w-6/12!',
    7: 'tw:w-7/12!',
    8: 'tw:w-8/12!',
    9: 'tw:w-9/12!',
    10: 'tw:w-10/12!',
    11: 'tw:w-11/12!',
    12: 'tw:w-full!',
  },
  sm: {
    true: 'tw:sm:w-0! tw:sm:flex-1',
    auto: 'tw:sm:w-auto! tw:sm:flex-none',
    1: 'tw:sm:w-1/12!',
    2: 'tw:sm:w-2/12!',
    3: 'tw:sm:w-3/12!',
    4: 'tw:sm:w-4/12!',
    5: 'tw:sm:w-5/12!',
    6: 'tw:sm:w-6/12!',
    7: 'tw:sm:w-7/12!',
    8: 'tw:sm:w-8/12!',
    9: 'tw:sm:w-9/12!',
    10: 'tw:sm:w-10/12!',
    11: 'tw:sm:w-11/12!',
    12: 'tw:sm:w-full!',
  },
  md: {
    true: 'tw:md:w-0! tw:md:flex-1',
    auto: 'tw:md:w-auto! tw:md:flex-none',
    1: 'tw:md:w-1/12!',
    2: 'tw:md:w-2/12!',
    3: 'tw:md:w-3/12!',
    4: 'tw:md:w-4/12!',
    5: 'tw:md:w-5/12!',
    6: 'tw:md:w-6/12!',
    7: 'tw:md:w-7/12!',
    8: 'tw:md:w-8/12!',
    9: 'tw:md:w-9/12!',
    10: 'tw:md:w-10/12!',
    11: 'tw:md:w-11/12!',
    12: 'tw:md:w-full!',
  },
  lg: {
    true: 'tw:lg:w-0! tw:lg:flex-1',
    auto: 'tw:lg:w-auto! tw:lg:flex-none',
    1: 'tw:lg:w-1/12!',
    2: 'tw:lg:w-2/12!',
    3: 'tw:lg:w-3/12!',
    4: 'tw:lg:w-4/12!',
    5: 'tw:lg:w-5/12!',
    6: 'tw:lg:w-6/12!',
    7: 'tw:lg:w-7/12!',
    8: 'tw:lg:w-8/12!',
    9: 'tw:lg:w-9/12!',
    10: 'tw:lg:w-10/12!',
    11: 'tw:lg:w-11/12!',
    12: 'tw:lg:w-full!',
  },
  xl: {
    true: 'tw:xl:w-0! tw:xl:flex-1',
    auto: 'tw:xl:w-auto! tw:xl:flex-none',
    1: 'tw:xl:w-1/12!',
    2: 'tw:xl:w-2/12!',
    3: 'tw:xl:w-3/12!',
    4: 'tw:xl:w-4/12!',
    5: 'tw:xl:w-5/12!',
    6: 'tw:xl:w-6/12!',
    7: 'tw:xl:w-7/12!',
    8: 'tw:xl:w-8/12!',
    9: 'tw:xl:w-9/12!',
    10: 'tw:xl:w-10/12!',
    11: 'tw:xl:w-11/12!',
    12: 'tw:xl:w-full!',
  },
  xxl: {
    true: 'tw:2xl:w-0! tw:2xl:flex-1',
    auto: 'tw:2xl:w-auto! tw:2xl:flex-none',
    1: 'tw:2xl:w-1/12!',
    2: 'tw:2xl:w-2/12!',
    3: 'tw:2xl:w-3/12!',
    4: 'tw:2xl:w-4/12!',
    5: 'tw:2xl:w-5/12!',
    6: 'tw:2xl:w-6/12!',
    7: 'tw:2xl:w-7/12!',
    8: 'tw:2xl:w-8/12!',
    9: 'tw:2xl:w-9/12!',
    10: 'tw:2xl:w-10/12!',
    11: 'tw:2xl:w-11/12!',
    12: 'tw:2xl:w-full!',
  },
}

const offsetClasses: Record<Breakpoint, Record<number, string>> = {
  xs: {
    0: 'tw:ms-0!',
    1: 'tw:ms-[8.333333%]!',
    2: 'tw:ms-[16.666667%]!',
    3: 'tw:ms-1/4!',
    4: 'tw:ms-1/3!',
    5: 'tw:ms-[41.666667%]!',
    6: 'tw:ms-1/2!',
    7: 'tw:ms-[58.333333%]!',
    8: 'tw:ms-2/3!',
    9: 'tw:ms-3/4!',
    10: 'tw:ms-[83.333333%]!',
    11: 'tw:ms-[91.666667%]!',
  },
  sm: {
    0: 'tw:sm:ms-0!',
    1: 'tw:sm:ms-[8.333333%]!',
    2: 'tw:sm:ms-[16.666667%]!',
    3: 'tw:sm:ms-1/4!',
    4: 'tw:sm:ms-1/3!',
    5: 'tw:sm:ms-[41.666667%]!',
    6: 'tw:sm:ms-1/2!',
    7: 'tw:sm:ms-[58.333333%]!',
    8: 'tw:sm:ms-2/3!',
    9: 'tw:sm:ms-3/4!',
    10: 'tw:sm:ms-[83.333333%]!',
    11: 'tw:sm:ms-[91.666667%]!',
  },
  md: {
    0: 'tw:md:ms-0!',
    1: 'tw:md:ms-[8.333333%]!',
    2: 'tw:md:ms-[16.666667%]!',
    3: 'tw:md:ms-1/4!',
    4: 'tw:md:ms-1/3!',
    5: 'tw:md:ms-[41.666667%]!',
    6: 'tw:md:ms-1/2!',
    7: 'tw:md:ms-[58.333333%]!',
    8: 'tw:md:ms-2/3!',
    9: 'tw:md:ms-3/4!',
    10: 'tw:md:ms-[83.333333%]!',
    11: 'tw:md:ms-[91.666667%]!',
  },
  lg: {
    0: 'tw:lg:ms-0!',
    1: 'tw:lg:ms-[8.333333%]!',
    2: 'tw:lg:ms-[16.666667%]!',
    3: 'tw:lg:ms-1/4!',
    4: 'tw:lg:ms-1/3!',
    5: 'tw:lg:ms-[41.666667%]!',
    6: 'tw:lg:ms-1/2!',
    7: 'tw:lg:ms-[58.333333%]!',
    8: 'tw:lg:ms-2/3!',
    9: 'tw:lg:ms-3/4!',
    10: 'tw:lg:ms-[83.333333%]!',
    11: 'tw:lg:ms-[91.666667%]!',
  },
  xl: {
    0: 'tw:xl:ms-0!',
    1: 'tw:xl:ms-[8.333333%]!',
    2: 'tw:xl:ms-[16.666667%]!',
    3: 'tw:xl:ms-1/4!',
    4: 'tw:xl:ms-1/3!',
    5: 'tw:xl:ms-[41.666667%]!',
    6: 'tw:xl:ms-1/2!',
    7: 'tw:xl:ms-[58.333333%]!',
    8: 'tw:xl:ms-2/3!',
    9: 'tw:xl:ms-3/4!',
    10: 'tw:xl:ms-[83.333333%]!',
    11: 'tw:xl:ms-[91.666667%]!',
  },
  xxl: {
    0: 'tw:2xl:ms-0!',
    1: 'tw:2xl:ms-[8.333333%]!',
    2: 'tw:2xl:ms-[16.666667%]!',
    3: 'tw:2xl:ms-1/4!',
    4: 'tw:2xl:ms-1/3!',
    5: 'tw:2xl:ms-[41.666667%]!',
    6: 'tw:2xl:ms-1/2!',
    7: 'tw:2xl:ms-[58.333333%]!',
    8: 'tw:2xl:ms-2/3!',
    9: 'tw:2xl:ms-3/4!',
    10: 'tw:2xl:ms-[83.333333%]!',
    11: 'tw:2xl:ms-[91.666667%]!',
  },
}

function getTailwindBreakpointClasses(
  breakpoint: Breakpoint,
  value: BreakpointValue | undefined
) {
  if (value === undefined || value === false) return []
  if (typeof value !== 'object') {
    return [spanClasses[breakpoint][String(value)]]
  }

  return [
    value.span === undefined || value.span === false
      ? undefined
      : spanClasses[breakpoint][String(value.span)],
    value.offset === undefined
      ? undefined
      : offsetClasses[breakpoint][value.offset],
  ]
}

function OLCol({
  as: Component = 'div',
  className,
  xs,
  sm,
  md,
  lg,
  xl,
  xxl,
  ...props
}: OLColProps) {
  const values = { xs, sm, md, lg, xl, xxl }
  const tailwindGridClasses = breakpoints.flatMap(breakpoint =>
    getTailwindBreakpointClasses(breakpoint, values[breakpoint])
  )
  const hasSpan = breakpoints.some(breakpoint => {
    const value = values[breakpoint]
    return (
      value !== undefined &&
      value !== false &&
      (typeof value !== 'object' ||
        (value.span !== undefined && value.span !== false))
    )
  })

  return (
    <Component
      className={cn(
        'ol-col tw:w-full tw:max-w-full tw:shrink-0 tw:px-3',
        !hasSpan && 'tw:w-0! tw:flex-1',
        tailwindGridClasses,
        className
      )}
      data-ol-layout="column"
      {...props}
    />
  )
}

export default OLCol
