import { expect } from 'chai'
import { ensureSyntaxTree } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { latex } from '../../../../../../frontend/js/features/source-editor/languages/latex/latex-language'
import {
  extractLatexStructure,
  type ExtractedParagraph,
} from '../../../../../../frontend/js/features/block-structure'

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
  return extractLatexStructure({
    text,
    tree,
    docId: 'test-doc',
  }).paragraphs
}

describe('Marker-Driven Paragraph Extraction', () => {
  describe('Basic marker functionality', () => {
    it('should extract paragraphs from a single content region', () => {
      const content = `\\section{Introduction}

% para_start@blockid:para1
This is the first paragraph.
% para_end@blockid:para1`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(1)
      expect(textParas[0].text).to.equal('This is the first paragraph.')
    })

    it('should treat entire content region as a single entry (no blank-line splitting)', () => {
      const content = `% para_start@blockid:para1
First paragraph with some text.

Second paragraph with more text.

Third paragraph.
% para_end@blockid:para1`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(1)
      expect(textParas[0].text).to.include('First paragraph with some text.')
      expect(textParas[0].text).to.include('Second paragraph with more text.')
      expect(textParas[0].text).to.include('Third paragraph.')
    })

    it('should handle multiple content regions', () => {
      const content = `\\newcommand{\\toolname}{MyTool}

% para_start@blockid:para1
First region paragraph.
% para_end@blockid:para1

\\definecolor{grey}{RGB}{224,224,224}

% para_start@blockid:para2
Second region paragraph.
% para_end@blockid:para2`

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
      const content = `% para_start@blockid:para1
To assess the \\textbf{effectiveness} of \\toolname, we propose
to answer the following research questions:
\\begin{itemize}
    \\item {\\bf RQ1:} How effective is \\toolname?
\\end{itemize}
% para_end@blockid:para1`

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

% para_start@blockid:para1
Actual paragraph content here.
% para_end@blockid:para1`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(1)
      expect(textParas[0].text).to.equal('Actual paragraph content here.')
    })
  })

  describe('Section command detection', () => {
    it('should set containsSectionCommand when section command is in content region', () => {
      const content = `% para_start@blockid:para1
\\subsection{Print Debugging}

Print debugging is a straightforward technique.
% para_end@blockid:para1`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(1)
      expect(textParas[0].containsSectionCommand).to.equal(true)
      expect(textParas[0].text).to.include('\\subsection{Print Debugging}')
      expect(textParas[0].text).to.include('Print debugging is a straightforward technique.')
    })

    it('should not set containsSectionCommand when no section command present', () => {
      const content = `% para_start@blockid:para1
This is plain content without any section commands.
% para_end@blockid:para1`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(1)
      expect(textParas[0].containsSectionCommand).to.equal(false)
    })

    it('should detect various section command types', () => {
      const content = `% para_start@blockid:para1
\\section{Test Section}
Some content.
% para_end@blockid:para1`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas[0].containsSectionCommand).to.equal(true)
    })
  })

  describe('Block environment auto-extraction', () => {
    it('should auto-extract figure environments regardless of markers', () => {
      const content = `% para_start@blockid:para1
Some text before figure.
% para_end@blockid:para1

\\begin{figure}
  \\includegraphics{image.png}
  \\caption{A figure caption}
\\end{figure}

% para_start@blockid:para2
Some text after figure.
% para_end@blockid:para2`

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

% para_start@blockid:para1
Content under introduction.
% para_end@blockid:para1

\\section{Methods}

% para_start@blockid:para2
Content under methods.
% para_end@blockid:para2`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(2)
      expect(textParas[0].sectionTitle).to.equal('Introduction')
      expect(textParas[1].sectionTitle).to.equal('Methods')
    })
  })

  describe('Edge cases', () => {
    it('should ignore unclosed content regions', () => {
      const content = `% para_start@blockid:para1
This paragraph has no end marker.
It should NOT be extracted.`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(0)
    })

    it('should ignore orphan end markers', () => {
      const content = `% para_end@blockid:para1
Some text that should not be extracted.

% para_start@blockid:para2
This should be extracted.
% para_end@blockid:para2`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      expect(textParas).to.have.lengthOf(1)
      expect(textParas[0].text).to.equal('This should be extracted.')
    })

    it('should generate correct IDs with one entry per region', () => {
      const content = `% para_start@blockid:para1
First paragraph.

Second paragraph.
% para_end@blockid:para1`

      const paragraphs = extractParagraphs(content)
      const textParas = paragraphs.filter((p: ExtractedParagraph) => p.type === 'paragraph')
      // Now only one entry per region
      expect(textParas).to.have.lengthOf(1)
      expect(textParas[0].id).to.equal('para1')
    })

    it('should sort marker paragraphs and environments by position', () => {
      const content = `% para_start@blockid:para1
First paragraph.
% para_end@blockid:para1

\\begin{figure}
  content
\\end{figure}

% para_start@blockid:para2
Second paragraph.
% para_end@blockid:para2`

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
