import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import {
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  ExternalLink,
  Info,
  Pencil,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'

const DOM_ICONS = {
  edit: Pencil,
  error: CircleAlert,
  expand_more: ChevronDown,
  help: CircleHelp,
  info: Info,
  open_in_new: ExternalLink,
  check_circle: CircleCheck,
  warning: TriangleAlert,
} satisfies Record<string, LucideIcon>

const ICON_ROOTS = new WeakMap<HTMLElement, Root>()

export type DOMAppIconName = keyof typeof DOM_ICONS

export function renderAppIcon(container: HTMLElement, Icon: LucideIcon) {
  const root = createRoot(container)
  ICON_ROOTS.set(container, root)
  flushSync(() => {
    root.render(
      createElement(Icon, {
        'aria-hidden': true,
        focusable: false,
        style: { display: 'block', height: '100%', width: '100%' },
      })
    )
  })
}

export function createAppIcon(name: DOMAppIconName) {
  const container = document.createElement('span')
  container.className = 'app-icon'
  container.setAttribute('aria-hidden', 'true')
  renderAppIcon(container, DOM_ICONS[name])
  return container
}
