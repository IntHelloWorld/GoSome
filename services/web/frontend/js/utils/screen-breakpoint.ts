type BreakpointName = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl'

type Breakpoint = {
  name: BreakpointName
  minWidth: number
}

/**
 * Maps window width to the Tailwind/shadcn responsive contract.
 * xs: 0-639px
 * sm: 640-767px
 * md: 768-1023px
 * lg: 1024-1279px
 * xl: 1280-1535px
 * xxl: >=1536px
 * @param {number} width - Window width in pixels
 * @returns {BreakpointName} UI breakpoint name
 */
export function getUiBreakpoint(width: number): BreakpointName | undefined {
  const breakpoints: Breakpoint[] = [
    { name: 'xxl', minWidth: 1536 },
    { name: 'xl', minWidth: 1280 },
    { name: 'lg', minWidth: 1024 },
    { name: 'md', minWidth: 768 },
    { name: 'sm', minWidth: 640 },
    { name: 'xs', minWidth: 0 },
  ]

  const breakpoint = breakpoints.find(bp => width >= bp.minWidth)
  return breakpoint?.name
}
