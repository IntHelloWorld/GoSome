import { useId, useMemo } from 'react'
import DOMPurify from 'dompurify'
import { marked } from 'marked'
import { AgentCopyButton } from './agent-copy-button'

const MARKDOWN_ALLOWED_TAGS = [
  'a',
  'blockquote',
  'br',
  'code',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'li',
  'ol',
  'p',
  'pre',
  'strong',
  'table',
  'tbody',
  'td',
  'th',
  'thead',
  'tr',
  'ul',
]

const MARKDOWN_ALLOWED_ATTR = ['href', 'title']
const MARKED_OPTIONS = {
  breaks: true,
  gfm: true,
}

type MarkdownToken = {
  type: string
  lang?: string
  text?: string
}

type MarkdownPart =
  | {
      type: 'html'
      html: string
    }
  | {
      type: 'code'
      code: string
      language: string
    }

type Fence = {
  marker: '`' | '~'
  length: number
}

function getFence(line: string): Fence | null {
  const match = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line)

  if (!match) {
    return null
  }

  const fence = match[1]
  return {
    marker: fence[0] as Fence['marker'],
    length: fence.length,
  }
}

function isClosingFence(line: string, fence: Fence) {
  const match = /^[ \t]{0,3}(`+|~+)[ \t]*$/.exec(line)

  if (!match) {
    return false
  }

  return match[1][0] === fence.marker && match[1].length >= fence.length
}

function completeOpenFencedCodeBlock(content: string) {
  let openFence: Fence | null = null

  for (const line of content.split('\n')) {
    if (openFence) {
      if (isClosingFence(line, openFence)) {
        openFence = null
      }
      continue
    }

    openFence = getFence(line)
  }

  if (!openFence) {
    return content
  }

  const closingFence = openFence.marker.repeat(openFence.length)

  return content.endsWith('\n')
    ? `${content}${closingFence}`
    : `${content}\n${closingFence}`
}

function sanitizeMarkdownHtml(html: string) {
  return DOMPurify.sanitize(html, {
    ALLOWED_ATTR: MARKDOWN_ALLOWED_ATTR,
    ALLOWED_TAGS: MARKDOWN_ALLOWED_TAGS,
  })
}

function getCodeLanguage(language?: string) {
  const normalizedLanguage = language?.trim().split(/\s+/)[0]

  return normalizedLanguage || 'code'
}

function parseMarkdownParts(content: string): MarkdownPart[] {
  const tokens = marked.lexer(
    completeOpenFencedCodeBlock(content),
    MARKED_OPTIONS
  ) as MarkdownToken[]
  const links = (tokens as unknown as { links?: unknown }).links
  const parts: MarkdownPart[] = []
  const htmlTokens: MarkdownToken[] = []

  const flushHtmlTokens = () => {
    if (htmlTokens.length === 0) {
      return
    }

    const tokensToParse = htmlTokens.splice(0) as unknown as {
      links?: unknown
    }
    tokensToParse.links = links

    const html = sanitizeMarkdownHtml(
      marked.parser(
        tokensToParse as Parameters<typeof marked.parser>[0],
        MARKED_OPTIONS
      ) as string
    )

    if (html) {
      parts.push({ type: 'html', html })
    }
  }

  for (const token of tokens) {
    if (token.type === 'code') {
      flushHtmlTokens()
      parts.push({
        type: 'code',
        code: token.text ?? '',
        language: getCodeLanguage(token.lang),
      })
      continue
    }

    htmlTokens.push(token)
  }

  flushHtmlTokens()
  return parts
}

function AgentMarkdownCodeBlock({
  code,
  language,
  tooltipId,
}: {
  code: string
  language: string
  tooltipId: string
}) {
  return (
    <div className="agent-markdown-code">
      <div className="agent-markdown-code__header">
        <span className="agent-markdown-code__language">{language}</span>
        <span className="agent-markdown-code__copy">
          <AgentCopyButton content={code} tooltipId={tooltipId} />
        </span>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  )
}

export function AgentMarkdown({ content }: { content: string }) {
  const tooltipIdPrefix = useId().replace(/:/g, '')
  const parts = useMemo(() => parseMarkdownParts(content), [content])

  return (
    <div className="agent-markdown">
      {parts.map((part, index) =>
        part.type === 'code' ? (
          <AgentMarkdownCodeBlock
            code={part.code}
            language={part.language}
            tooltipId={`${tooltipIdPrefix}-code-${index}`}
            key={`${index}-code`}
          />
        ) : (
          <div
            className="agent-markdown__html"
            dangerouslySetInnerHTML={{ __html: part.html }}
            key={`${index}-html`}
          />
        )
      )}
    </div>
  )
}
