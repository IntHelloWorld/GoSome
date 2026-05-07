import { useMemo } from 'react'
import DOMPurify from 'dompurify'
import { marked } from 'marked'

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

export function AgentMarkdown({ content }: { content: string }) {
  const html = useMemo(() => {
    const parsed = marked.parse(content, {
      breaks: true,
      gfm: true,
    }) as string

    return DOMPurify.sanitize(parsed, {
      ALLOWED_ATTR: MARKDOWN_ALLOWED_ATTR,
      ALLOWED_TAGS: MARKDOWN_ALLOWED_TAGS,
    })
  }, [content])

  return (
    <div
      className="agent-markdown"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
