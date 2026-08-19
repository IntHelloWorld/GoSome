import type { AppIconName } from '@/shared/components/app-icon'

export const COMPOSER_BLOCK_ICON: Record<string, AppIconName> = {
  file: 'description',
  include: 'account_tree',
  'create-file': 'note_add',
  section: 'format_h1',
  subsection: 'format_h2',
  subsubsection: 'format_h3',
  paragraph: 'notes',
  figure: 'image',
  table: 'table_chart',
}

export function getComposerBlockIcon(type: string) {
  return COMPOSER_BLOCK_ICON[type] || 'notes'
}
