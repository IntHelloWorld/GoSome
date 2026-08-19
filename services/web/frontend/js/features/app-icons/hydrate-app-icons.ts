import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Eye,
  EyeOff,
  Info,
  LoaderCircle,
  Menu,
  Printer,
  RefreshCw,
  Search,
  TriangleAlert,
  X,
  type LucideIcon,
} from 'lucide-react'
import { renderAppIcon } from '@/features/utils/app-icon'

const PUG_ICONS = {
  'arrow-left': ArrowLeft,
  'arrow-right': ArrowRight,
  check: Check,
  'chevron-down': ChevronDown,
  'circle-alert': CircleAlert,
  'circle-check': CircleCheck,
  eye: Eye,
  'eye-off': EyeOff,
  info: Info,
  'loader-circle': LoaderCircle,
  menu: Menu,
  printer: Printer,
  'refresh-cw': RefreshCw,
  search: Search,
  'triangle-alert': TriangleAlert,
  x: X,
} satisfies Record<string, LucideIcon>

for (const container of document.querySelectorAll<HTMLElement>(
  '[data-lucide]'
)) {
  const name = container.dataset.lucide as keyof typeof PUG_ICONS
  const Icon = PUG_ICONS[name]
  if (!Icon) {
    throw new Error(`Unknown Pug icon: ${name}`)
  }
  container.removeAttribute('data-lucide')
  renderAppIcon(container, Icon)
}
