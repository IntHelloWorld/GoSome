export type ParagraphType = 'paragraph' | 'environment'

export interface ExtractedParagraph {
  id?: string
  from: number
  to: number
  text: string
  type: ParagraphType
  sectionTitle?: string
  sectionLevel?: number

  environmentType?: string
  imagePaths?: string[]
  caption?: string
  label?: string

  /** 段落文本中是否包含 \section{} 等章节定义命令 */
  containsSectionCommand?: boolean
  isSummaryStale?: boolean
}
