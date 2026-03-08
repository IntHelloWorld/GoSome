import { expect } from 'chai'
import { ensureSyntaxTree } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { latex } from '../../../../../../frontend/js/features/source-editor/languages/latex/latex-language'
import { extractParagraphsFromMarkers, extractSectionsFromTree } from '../../../../../../frontend/js/features/schema-panel/hooks/use-paragraph-extraction'
import type { ExtractedParagraph } from '../../../../../../frontend/js/features/schema-panel/types/schema-summary'

/**
 * Helper: create EditorState from LaTeX string, parse tree, then extract paragraphs.
 */
function extractParagraphs(content: string): ExtractedParagraph[] {
  const state = EditorState.create({
    doc: content,
    extensions: [latex()],
  })
  const tree = ensureSyntaxTree(state, state.doc.length, 5000)
  if (!tree) throw new Error('Failed to parse syntax tree')
  const text = state.doc.toString()
  const sections = extractSectionsFromTree(text, tree)
  return extractParagraphsFromMarkers(text, tree, sections, 'test-doc')
}

describe('Marker-Driven Paragraph Extraction', () => {
  describe('Basic marker functionality', () => {
    it('should extract paragraphs from a single content region', () => {
      const content = `\\section{Introduction}

% @content-start
This is the first paragraph.
% @content-end`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(1)
      expect(textParas[0].text).to.equal('This is the first paragraph.')
    })

    it('should treat entire content region as a single entry (no blank-line splitting)', () => {
      const content = `% @content-start
First paragraph with some text.

Second paragraph with more text.

Third paragraph.
% @content-end`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(1)
      expect(textParas[0].text).to.include('First paragraph with some text.')
      expect(textParas[0].text).to.include('Second paragraph with more text.')
      expect(textParas[0].text).to.include('Third paragraph.')
    })

    it('should handle multiple content regions', () => {
      const content = `\\newcommand{\\toolname}{MyTool}

% @content-start
First region paragraph.
% @content-end

\\definecolor{grey}{RGB}{224,224,224}

% @content-start
Second region paragraph.
% @content-end`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(2)
      expect(textParas[0].text).to.equal('First region paragraph.')
      expect(textParas[1].text).to.equal('Second region paragraph.')
    })

    it('should return empty array when no markers present', () => {
      const content = `\\section{Introduction}
This is some text without markers.
\\newcommand{\\foo}{bar}`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(0)
    })
  })

  describe('Content region with LaTeX commands', () => {
    it('should include inline commands in paragraph text', () => {
      const content = `% @content-start
To assess the \\textbf{effectiveness} of \\toolname, we propose
to answer the following research questions:
\\begin{itemize}
    \\item {\\bf RQ1:} How effective is \\toolname?
\\end{itemize}
% @content-end`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(1)
      expect(textParas[0].text).to.include('effectiveness')
      expect(textParas[0].text).to.include('\\begin{itemize}')
    })

    it('should not extract non-content commands outside markers', () => {
      const content = `\\newcommand{\\numBugs}{246\\xspace}
\\definecolor{grey}{RGB}{224,224,224}
\\label{sec:intro}

% @content-start
Actual paragraph content here.
% @content-end`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(1)
      expect(textParas[0].text).to.equal('Actual paragraph content here.')
    })
  })

  describe('Section command detection', () => {
    it('should set containsSectionCommand when section command is in content region', () => {
      const content = `% @content-start
\\subsection{Print Debugging}

Print debugging is a straightforward technique.
% @content-end`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(1)
      expect(textParas[0].containsSectionCommand).to.equal(true)
      expect(textParas[0].text).to.include('\\subsection{Print Debugging}')
      expect(textParas[0].text).to.include('Print debugging is a straightforward technique.')
    })

    it('should not set containsSectionCommand when no section command present', () => {
      const content = `% @content-start
This is plain content without any section commands.
% @content-end`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(1)
      expect(textParas[0].containsSectionCommand).to.equal(false)
    })

    it('should detect various section command types', () => {
      const content = `% @content-start
\\section{Test Section}
Some content.
% @content-end`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas[0].containsSectionCommand).to.equal(true)
    })
  })

  describe('Block environment auto-extraction', () => {
    it('should auto-extract figure environments regardless of markers', () => {
      const content = `% @content-start
Some text before figure.
% @content-end

\\begin{figure}
  \\includegraphics{image.png}
  \\caption{A figure caption}
\\end{figure}

% @content-start
Some text after figure.
% @content-end`

      const paragraphs = extractParagraphs(content)
      const envParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'environment')
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')

      expect(envParas).to.have.lengthOf(1)
      expect(envParas[0].environmentType).to.equal('figure')
      expect(textParas).to.have.lengthOf(2)
    })

    it('should auto-extract table environments', () => {
      const content = `\\begin{table}
  Table content
\\end{table}`

      const paragraphs = extractParagraphs(content)
      const envParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'environment')
      expect(envParas).to.have.lengthOf(1)
      expect(envParas[0].environmentType).to.equal('table')
    })
  })

  describe('Section information', () => {
    it('should assign sectionTitle to paragraphs based on position', () => {
      const content = `\\section{Introduction}

% @content-start
Content under introduction.
% @content-end

\\section{Methods}

% @content-start
Content under methods.
% @content-end`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(2)
      expect(textParas[0].sectionTitle).to.equal('Introduction')
      expect(textParas[1].sectionTitle).to.equal('Methods')
    })
  })

  describe('Edge cases', () => {
    it('should ignore unclosed content regions', () => {
      const content = `% @content-start
This paragraph has no end marker.
It should NOT be extracted.`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(0)
    })

    it('should ignore orphan end markers', () => {
      const content = `% @content-end
Some text that should not be extracted.

% @content-start
This should be extracted.
% @content-end`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(1)
      expect(textParas[0].text).to.equal('This should be extracted.')
    })

    it('should generate correct IDs with one entry per region', () => {
      const content = `% @content-start
First paragraph.

Second paragraph.
% @content-end`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      // Now only one entry per region
      expect(textParas).to.have.lengthOf(1)
      expect(textParas[0].id).to.equal('test-doc-para-0')
    })

    it('should sort marker paragraphs and environments by position', () => {
      const content = `% @content-start
First paragraph.
% @content-end

\\begin{figure}
  content
\\end{figure}

% @content-start
Second paragraph.
% @content-end`

      const paragraphs = extractParagraphs(content)
      expect(paragraphs[0].type).to.equal('paragraph')
      expect(paragraphs[1].type).to.equal('environment')
      expect(paragraphs[2].type).to.equal('paragraph')

      // Verify sorted by position
      for (let i = 1; i < paragraphs.length; i++) {
        expect(paragraphs[i].from).to.be.greaterThan(paragraphs[i - 1].from)
      }
    })
  })
})
