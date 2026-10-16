import AppIcon from '@/shared/components/app-icon'
import OLTooltip from '@/shared/components/ol/ol-tooltip'
import { Button } from '@/shared/components/ui/button'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'

async function copyText(content: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(content)
      return true
    } catch {
      // Some development origins expose the API but reject writes.
    }
  }

  const textArea = document.createElement('textarea')
  textArea.value = content
  textArea.setAttribute('readonly', '')
  textArea.style.position = 'fixed'
  textArea.style.top = '0'
  textArea.style.left = '-9999px'

  document.body.appendChild(textArea)
  textArea.select()
  const copied = document.execCommand('copy')
  document.body.removeChild(textArea)
  return copied
}

export function AgentCopyButton({
  content,
  tooltipId,
}: {
  content: string
  tooltipId: string
}) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)

  const handleClick = useCallback(() => {
    copyText(content).then(didCopy => {
      if (didCopy) {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1500)
      }
    })
  }, [content])

  return (
    <OLTooltip
      id={tooltipId}
      description={copied ? `${t('copied')}!` : t('copy')}
      overlayProps={{ delay: copied ? 1000 : 250 }}
    >
      <Button
        type="button"
        onClick={handleClick}
        variant="ghost"
        size="icon-xs"
        aria-label={t('copy')}
        className="agent-copy-button"
      >
        <AppIcon name={copied ? 'check' : 'content_copy'} />
      </Button>
    </OLTooltip>
  )
}
