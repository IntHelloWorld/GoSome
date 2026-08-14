import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useState,
} from 'react'
import {
  Tabs as UiTabs,
  TabsContent as UiTabsContent,
  TabsList as UiTabsList,
  TabsTrigger as UiTabsTrigger,
} from '@/shared/components/ui/tabs'

const TabsValueContext = createContext('')

export function Tabs({ value, ...props }: React.ComponentProps<typeof UiTabs>) {
  return (
    <TabsValueContext.Provider value={value ?? ''}>
      <UiTabs value={value} {...props} />
    </TabsValueContext.Provider>
  )
}

export const TabsList = forwardRef<
  React.ElementRef<typeof UiTabsList>,
  React.ComponentPropsWithoutRef<typeof UiTabsList>
>((props, ref) => <UiTabsList ref={ref} {...props} />)
TabsList.displayName = 'TabsList'

export const TabsTrigger = forwardRef<
  React.ElementRef<typeof UiTabsTrigger>,
  React.ComponentPropsWithoutRef<typeof UiTabsTrigger>
>((props, ref) => <UiTabsTrigger ref={ref} {...props} />)
TabsTrigger.displayName = 'TabsTrigger'

export function TabsContent({
  mountOnEnter = false,
  unmountOnExit = false,
  value,
  ...props
}: React.ComponentPropsWithoutRef<typeof UiTabsContent> & {
  mountOnEnter?: boolean
  unmountOnExit?: boolean
}) {
  const activeValue = useContext(TabsValueContext)
  const active = activeValue === value
  const [hasMounted, setHasMounted] = useState(active || !mountOnEnter)

  useEffect(() => {
    if (active) setHasMounted(true)
  }, [active])

  if ((!hasMounted && mountOnEnter) || (!active && unmountOnExit)) return null

  return <UiTabsContent forceMount hidden={!active} value={value} {...props} />
}
