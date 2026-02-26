import { expect } from 'chai'
import { LanguageSupport } from '@codemirror/language'
import { EditorState, Text } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { LaTeXLanguage } from '../../../../../../frontend/js/features/source-editor/languages/latex/latex-language'
import { useParagraphExtraction } from '../../../../../../frontend/js/features/schema-panel/hooks/use-paragraph-extraction'
import type { ExtractedParagraph } from '../../../../../../frontend/js/features/schema-panel/types/schema-summary'
import { documentOutline } from '../../../../../../frontend/js/features/source-editor/languages/latex/document-outline'

const latex = new LanguageSupport(LaTeXLanguage, documentOutline.extension)

const createEditorView = (content: string): EditorView => {
  const lines = content.split('\n')
  const text = Text.of(lines)
  return new EditorView({
    state: EditorState.create({
      doc: text,
      extensions: [latex],
    }),
  })
}

const extractParagraphs = (content: string): ExtractedParagraph[] => {
  const view = createEditorView(content)
  return useParagraphExtraction(view.state)
}

describe('useParagraphExtraction', () => {
  describe('Figure Environment', () => {
    it('should extract figure environment with single image', () => {
      const content = `\\begin{figure}[htbp]
  \\centering
  \\includegraphics[width=0.5\\textwidth]{images/figure1.png}
  \\caption{A sample figure}
  \\label{fig:sample}
\\end{figure}

Text paragraph follows.`

      const paragraphs = extractParagraphs(content)

      expect(paragraphs).to.have.lengthOf(2)

      const figurePara = paragraphs.find(p => p.type === 'environment')
      expect(figurePara).to.exist
      expect(figurePara!.id).to.equal('env-para-0')
      expect(figurePara!.type).to.equal('environment')
      expect(figurePara!.environmentType).to.equal('figure')
      expect(figurePara!.imagePaths).to.deep.equal(['images/figure1.png'])
      expect(figurePara!.caption).to.equal('A sample figure')
      expect(figurePara!.label).to.equal('fig:sample')
      expect(figurePara!.text).to.include('images/figure1.png')

      const textPara = paragraphs.find(p => p.type === 'paragraph')
      expect(textPara).to.exist
      expect(textPara!.id).to.equal('para-0')
      expect(textPara!.text).to.equal('Text paragraph follows.')
    })

    it('should extract figure environment with multiple images', () => {
      const content = `\\begin{figure}
  \\centering
  \\includegraphics{image1.png}
  \\includegraphics{image2.pdf}
  \\caption{Two images}
\\end{figure}`

      const paragraphs = extractParagraphs(content)
      const figurePara = paragraphs.find(p => p.type === 'environment')

      expect(figurePara!.imagePaths).to.deep.equal(['image1.png', 'image2.pdf'])
    })

    it('should handle svg images', () => {
      const content = `\\begin{figure}
  \\includesvg{diagram}
  \\caption{SVG figure}
\\end{figure}`

      const paragraphs = extractParagraphs(content)
      const figurePara = paragraphs.find(p => p.type === 'environment')

      expect(figurePara!.imagePaths).to.deep.equal(['diagram.svg'])
    })
  })

  describe('Table Environment', () => {
    it('should extract table environment', () => {
      const content = `\\begin{table}
  \\caption{Sample table}
  \\begin{tabular}{cc}
    A & B \\\\
    C & D
  \\end{tabular}
\\end{table}

Regular paragraph.`

      const paragraphs = extractParagraphs(content)

      expect(paragraphs).to.have.lengthOf(2)

      const tablePara = paragraphs.find(p => p.type === 'environment')
      expect(tablePara).to.exist
      expect(tablePara!.id).to.equal('env-para-0')
      expect(tablePara!.type).to.equal('environment')
      expect(tablePara!.environmentType).to.equal('table')
      expect(tablePara!.caption).to.equal('Sample table')
      expect(tablePara!.text).to.include('Sample table')

      const textPara = paragraphs.find(p => p.type === 'paragraph')
      expect(textPara!.text).to.equal('Regular paragraph.')
    })
  })

  describe('Equation Environment', () => {
    it('should extract equation environment', () => {
      const content = `\\begin{equation}
  x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a} \\label{eq:quadratic}
\\end{equation}

Quadratic formula above.`

      const paragraphs = extractParagraphs(content)

      expect(paragraphs).to.have.lengthOf(2)

      const eqPara = paragraphs.find(p => p.type === 'environment')
      expect(eqPara).to.exist
      expect(eqPara!.type).to.equal('environment')
      expect(eqPara!.environmentType).to.equal('equation')
      expect(eqPara!.label).to.equal('eq:quadratic')

      const textPara = paragraphs.find(p => p.type === 'paragraph')
      expect(textPara!.text).to.equal('Quadratic formula above.')
    })
  })

  describe('List Environment', () => {
    it('should not extract list environment as separate paragraph', () => {
      const content = `\\begin{itemize}
  \\item First item
  \\item Second item
  \\item Third item
\\end{itemize}

List should not be extracted.

Another paragraph.`

      const paragraphs = extractParagraphs(content)

      expect(paragraphs).to.have.lengthOf(2)
      expect(paragraphs.every(p => p.type === 'paragraph')).to.be.true
      expect(paragraphs[0].text).to.equal('List should not be extracted.')
      expect(paragraphs[1].text).to.equal('Another paragraph.')
    })
  })

  describe('Nested Environments', () => {
    it('should only extract outer environment when nested', () => {
      const content = `\\begin{figure}
  \\begin{table}
    \\begin{tabular}{c}
      Nested table
    \\end{tabular}
    \\caption{Inner}
  \\end{table}
  \\caption{Outer figure}
\\end{figure}`

      const paragraphs = extractParagraphs(content)

      expect(paragraphs).to.have.lengthOf(1)
      expect(paragraphs[0].type).to.equal('environment')
      expect(paragraphs[0].environmentType).to.equal('figure')
      expect(paragraphs[0].text).to.include('table')
      expect(paragraphs[0].caption).to.equal('Outer figure')
    })
  })

  describe('Paragraphs with Math', () => {
    it('should preserve inline math in paragraph text', () => {
      const content = `The formula is $x^2 + y^2 = z^2$.

This equation shows Pythagorean theorem.`

      const paragraphs = extractParagraphs(content)

      expect(paragraphs).to.have.lengthOf(2)
      expect(paragraphs[0].text).to.include('$x^2 + y^2 = z^2$')
    })

    it('should handle display math environments', () => {
      const content = `\\begin{equation}
  E = mc^2
\\end{equation}

Mass-energy equivalence.`

      const paragraphs = extractParagraphs(content)

      expect(paragraphs).to.have.lengthOf(2)
      const eqPara = paragraphs.find(p => p.type === 'environment')
      expect(eqPara!.text).to.include('E = mc^2')
    })
  })

  describe('Paragraphs with Image Commands', () => {
    it('should preserve includegraphics in paragraph text', () => {
      const content = `As shown in Figure \\ref{fig:example}, we use \\includegraphics{figure1.png} to display results.

More text here.`

      const paragraphs = extractParagraphs(content)

      expect(paragraphs).to.have.lengthOf(2)
      expect(paragraphs[0].text).to.include('includegraphics')
      expect(paragraphs[0].text).to.include('figure1.png')
    })
  })

  describe('Section Headings as Boundaries', () => {
    it('should treat section headings as paragraph boundaries', () => {
      const content = `\\section{Introduction}

First paragraph.

Second paragraph.

\\subsection{Background}

Third paragraph.`

      const paragraphs = extractParagraphs(content)

      expect(paragraphs).to.have.lengthOf(3)
      expect(paragraphs[0].text).to.equal('First paragraph.')
      expect(paragraphs[1].text).to.equal('Second paragraph.')
      expect(paragraphs[2].text).to.equal('Third paragraph.')
    })
  })

  describe('Mixed Content', () => {
    it('should correctly extract mixed content', () => {
      const content = `\\section{Introduction}

First paragraph with $inline math$ formula.

\\begin{figure}
  \\includegraphics{intro.png}
  \\caption{Intro figure}
\\end{figure}

Second paragraph.

\\begin{equation}
  E = mc^2
\\end{equation}

Final paragraph.`

      const paragraphs = extractParagraphs(content)

      expect(paragraphs).to.have.lengthOf(4)

      const textParas = paragraphs.filter(p => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(3)
      expect(textParas[0].text).to.include('$inline math$')
      expect(textParas[1].text).to.equal('Second paragraph.')
      expect(textParas[2].text).to.equal('Final paragraph.')

      const envParas = paragraphs.filter(p => p.type === 'environment')
      expect(envParas).to.have.lengthOf(2)
      expect(envParas[0].environmentType).to.equal('figure')
      expect(envParas[1].environmentType).to.equal('equation')
    })
  })

  describe('Edge Cases', () => {
    it('should handle empty document', () => {
      const paragraphs = extractParagraphs('')
      expect(paragraphs).to.be.empty
    })

    it('should handle document with only environments', () => {
      const content = `\\begin{equation}
  a = b
\\end{equation}

\\begin{figure}
  content
\\end{figure}

\\begin{table}
  content
\\end{table}`

      const paragraphs = extractParagraphs(content)

      expect(paragraphs).to.have.lengthOf(3)
      expect(paragraphs.every(p => p.type === 'environment')).to.be.true
    })

    it('should handle document with only plain text', () => {
      const content = `First paragraph.

Second paragraph.

Third paragraph.`

      const paragraphs = extractParagraphs(content)

      expect(paragraphs).to.have.lengthOf(3)
      expect(paragraphs.every(p => p.type === 'paragraph')).to.be.true
    })

    it('should handle verbatim environment', () => {
      const content = `\\begin{verbatim}
  \\begin{fake}
  fake content
  \\end{fake}
\\end{verbatim}

Text after verbatim.`

      const paragraphs = extractParagraphs(content)

      expect(paragraphs).to.have.lengthOf(2)
      const verbatimPara = paragraphs.find(p => p.environmentType === 'verbatim')
      expect(verbatimPara).to.exist
      expect(verbatimPara!.text).to.include('\\begin{fake}')
    })

    it('should handle comments', () => {
      const content = `% This is a comment

First paragraph.

% Another comment

Second paragraph.`

      const paragraphs = extractParagraphs(content)

      expect(paragraphs).to.have.lengthOf(2)
      expect(paragraphs[0].text).to.equal('First paragraph.')
      expect(paragraphs[1].text).to.equal('Second paragraph.')
    })
  })

  describe('Paragraph Ordering', () => {
    it('should maintain correct document order', () => {
      const content = `First paragraph.

\\begin{figure}
  content
\\end{figure}

Second paragraph.

\\begin{table}
  content
\\end{table}

Third paragraph.`

      const paragraphs = extractParagraphs(content)

      expect(paragraphs[0].text).to.equal('First paragraph.')
      expect(paragraphs[1].type).to.equal('environment')
      expect(paragraphs[1].environmentType).to.equal('figure')
      expect(paragraphs[2].text).to.equal('Second paragraph.')
      expect(paragraphs[3].type).to.equal('environment')
      expect(paragraphs[3].environmentType).to.equal('table')
      expect(paragraphs[4].text).to.equal('Third paragraph.')
    })
  })

  describe('Paragraph IDs', () => {
    it('should generate correct IDs for paragraphs and environments', () => {
      const content = `First paragraph.

\\begin{figure}
  content
\\end{figure}

Second paragraph.

\\begin{equation}
  content
\\end{equation}`

      const paragraphs = extractParagraphs(content)

      expect(paragraphs[0].id).to.equal('para-0')
      expect(paragraphs[1].id).to.equal('env-para-0')
      expect(paragraphs[2].id).to.equal('para-1')
      expect(paragraphs[3].id).to.equal('env-para-1')
    })
  })
})
