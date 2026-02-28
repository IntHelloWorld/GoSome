import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { SchemaPanelAiButtons } from '../../components/schema-panel-ai-buttons'
import { useSchemaSummaries } from '../../context/schema-summaries-context'
import { useAiConfig } from '../../hooks/use-ai-config'

// Mock the hooks
vi.mock('../../context/schema-summaries-context', () => ({
  useSchemaSummaries: vi.fn(),
}))

vi.mock('@/features/schema-panel/hooks/use-ai-config', () => ({
  useAiConfig: vi.fn(),
}))

describe('SchemaPanelAiButtons', () => {
  const defaultProps = {
    paragraphId: 'para-1',
    paragraphText: 'Test paragraph text',
    summary: 'Test summary',
    sectionTitle: 'Test Section',
    disabled: false,
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('AI enabled/disabled', () => {
    it('returns null when AI is disabled', () => {
      ;(useAiConfig as any).mockReturnValue({ enabled: false })
      ;(useSchemaSummaries as any).mockReturnValue({
        state: { summaries: {} },
        actions: {},
      })

      const { container } = render(<SchemaPanelAiButtons {...defaultProps} />)
      expect(container.firstChild).toBeNull()
    })

    it('renders buttons when AI is enabled', () => {
      ;(useAiConfig as any).mockReturnValue({ enabled: true })
      ;(useSchemaSummaries as any).mockReturnValue({
        state: { summaries: {} },
        actions: { generateSummary: vi.fn(), generateDocument: vi.fn() },
      })

      render(<SchemaPanelAiButtons {...defaultProps} />)
      expect(
        screen.getByRole('button', { name: 'Generate Summary' })
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Generate Document' })
      ).toBeInTheDocument()
    })
  })

  describe('button states', () => {
    it('shows Generate Summary button when no summary exists', () => {
      ;(useAiConfig as any).mockReturnValue({ enabled: true })
      ;(useSchemaSummaries as any).mockReturnValue({
        state: { summaries: {} },
        actions: { generateSummary: vi.fn(), generateDocument: vi.fn() },
      })

      render(
        <SchemaPanelAiButtons
          {...defaultProps}
          summary={undefined}
          sectionTitle={undefined}
        />
      )
      expect(
        screen.getByRole('button', { name: 'Generate Summary' })
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: 'Generate Document' })
      ).not.toBeInTheDocument()
    })

    it('shows both buttons when summary exists', () => {
      ;(useAiConfig as any).mockReturnValue({ enabled: true })
      ;(useSchemaSummaries as any).mockReturnValue({
        state: { summaries: {} },
        actions: { generateSummary: vi.fn(), generateDocument: vi.fn() },
      })

      render(<SchemaPanelAiButtons {...defaultProps} />)
      expect(
        screen.getByRole('button', { name: 'Generate Summary' })
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Generate Document' })
      ).toBeInTheDocument()
    })

    it('shows Retry button when there is an error', () => {
      ;(useAiConfig as any).mockReturnValue({ enabled: true })
      ;(useSchemaSummaries as any).mockReturnValue({
        state: {
          summaries: {
            'para-1': {
              id: 'para-1',
              status: 'error',
            } as any,
          },
        },
        actions: { retry: vi.fn(), generateSummary: vi.fn(), generateDocument: vi.fn() },
      })

      render(<SchemaPanelAiButtons {...defaultProps} />)
      expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: 'Generate Summary' })
      ).not.toBeInTheDocument()
    })
  })

  describe('loading state', () => {
    it('shows loading state on Generate Summary button', () => {
      ;(useAiConfig as any).mockReturnValue({ enabled: true })
      ;(useSchemaSummaries as any).mockReturnValue({
        state: {
          summaries: {
            'para-1': {
              id: 'para-1',
              status: 'generating',
            } as any,
          },
        },
        actions: { generateSummary: vi.fn(), generateDocument: vi.fn() },
      })

      render(<SchemaPanelAiButtons {...defaultProps} />)
      const generateButton = screen.getByRole('button', {
        name: 'Generate Summary',
      })
      expect(generateButton).toHaveAttribute('aria-busy', 'true')
      expect(generateButton).toBeDisabled()
    })

    it('shows loading state on Generate Document button', () => {
      ;(useAiConfig as any).mockReturnValue({ enabled: true })
      ;(useSchemaSummaries as any).mockReturnValue({
        state: {
          summaries: {
            'para-1': {
              id: 'para-1',
              status: 'generating',
            } as any,
          },
        },
        actions: { generateSummary: vi.fn(), generateDocument: vi.fn() },
      })

      render(<SchemaPanelAiButtons {...defaultProps} />)
      const generateDocButton = screen.getByRole('button', {
        name: 'Generate Document',
      })
      expect(generateDocButton).toHaveAttribute('aria-busy', 'true')
      expect(generateDocButton).toBeDisabled()
    })
  })

  describe('click handlers', () => {
    it('calls generateSummary when Generate Summary is clicked', async () => {
      const mockGenerateSummary = vi.fn().mockResolvedValue(undefined)
      ;(useAiConfig as any).mockReturnValue({ enabled: true })
      ;(useSchemaSummaries as any).mockReturnValue({
        state: { summaries: {} },
        actions: { generateSummary: mockGenerateSummary, generateDocument: vi.fn() },
      })

      render(<SchemaPanelAiButtons {...defaultProps} />)
      const generateButton = screen.getByRole('button', {
        name: 'Generate Summary',
      })
      fireEvent.click(generateButton)

      await waitFor(() => {
        expect(mockGenerateSummary).toHaveBeenCalledWith(
          'para-1',
          'Test paragraph text',
          'en'
        )
      })
    })

    it('calls generateDocument when Generate Document is clicked', async () => {
      const mockGenerateDocument = vi.fn().mockResolvedValue(undefined)
      ;(useAiConfig as any).mockReturnValue({ enabled: true })
      ;(useSchemaSummaries as any).mockReturnValue({
        state: { summaries: {} },
        actions: { generateSummary: vi.fn(), generateDocument: mockGenerateDocument },
      })

      render(<SchemaPanelAiButtons {...defaultProps} />)
      const generateDocButton = screen.getByRole('button', {
        name: 'Generate Document',
      })
      fireEvent.click(generateDocButton)

      await waitFor(() => {
        expect(mockGenerateDocument).toHaveBeenCalledWith(
          'para-1',
          'Test summary'
        )
      })
    })

    it('calls retry when Retry button is clicked', async () => {
      const mockRetry = vi.fn().mockResolvedValue(undefined)
      ;(useAiConfig as any).mockReturnValue({ enabled: true })
      ;(useSchemaSummaries as any).mockReturnValue({
        state: {
          summaries: {
            'para-1': {
              id: 'para-1',
              status: 'error',
            } as any,
          },
        },
        actions: { retry: mockRetry, generateSummary: vi.fn(), generateDocument: vi.fn() },
      })

      render(<SchemaPanelAiButtons {...defaultProps} />)
      const retryButton = screen.getByRole('button', { name: 'Retry' })
      fireEvent.click(retryButton)

      await waitFor(() => {
        expect(mockRetry).toHaveBeenCalledWith('para-1')
      })
    })

    it('does not call generateSummary when already generating', () => {
      const mockGenerateSummary = vi.fn()
      ;(useAiConfig as any).mockReturnValue({ enabled: true })
      ;(useSchemaSummaries as any).mockReturnValue({
        state: {
          summaries: {
            'para-1': {
              id: 'para-1',
              status: 'generating',
            } as any,
          },
        },
        actions: { generateSummary: mockGenerateSummary, generateDocument: vi.fn() },
      })

      render(<SchemaPanelAiButtons {...defaultProps} />)
      const generateButton = screen.getByRole('button', {
        name: 'Generate Summary',
      })
      fireEvent.click(generateButton)

      expect(mockGenerateSummary).not.toHaveBeenCalled()
    })

    it('does not call generateDocument when generating or no summary', () => {
      const mockGenerateDocument = vi.fn()
      ;(useAiConfig as any).mockReturnValue({ enabled: true })
      ;(useSchemaSummaries as any).mockReturnValue({
        state: {
          summaries: {
            'para-1': {
              id: 'para-1',
              status: 'generating',
            } as any,
          },
        },
        actions: { generateSummary: vi.fn(), generateDocument: mockGenerateDocument },
      })

      render(<SchemaPanelAiButtons {...defaultProps} />)
      const generateDocButton = screen.getByRole('button', {
        name: 'Generate Document',
      })
      fireEvent.click(generateDocButton)

      expect(mockGenerateDocument).not.toHaveBeenCalled()
    })
  })

  describe('disabled state', () => {
    it('disables buttons when disabled prop is true', () => {
      ;(useAiConfig as any).mockReturnValue({ enabled: true })
      ;(useSchemaSummaries as any).mockReturnValue({
        state: { summaries: {} },
        actions: { generateSummary: vi.fn(), generateDocument: vi.fn() },
      })

      render(<SchemaPanelAiButtons {...defaultProps} disabled={true} />)
      const generateButton = screen.getByRole('button', {
        name: 'Generate Summary',
      })
      const generateDocButton = screen.getByRole('button', {
        name: 'Generate Document',
      })
      expect(generateButton).toBeDisabled()
      expect(generateDocButton).toBeDisabled()
    })

    it('disables Retry button when disabled prop is true', () => {
      ;(useAiConfig as any).mockReturnValue({ enabled: true })
      ;(useSchemaSummaries as any).mockReturnValue({
        state: {
          summaries: {
            'para-1': {
              id: 'para-1',
              status: 'error',
            } as any,
          },
        },
        actions: { retry: vi.fn(), generateSummary: vi.fn(), generateDocument: vi.fn() },
      })

      render(<SchemaPanelAiButtons {...defaultProps} disabled={true} />)
      const retryButton = screen.getByRole('button', { name: 'Retry' })
      expect(retryButton).toBeDisabled()
    })
  })

  describe('accessibility', () => {
    it('has proper button roles', () => {
      ;(useAiConfig as any).mockReturnValue({ enabled: true })
      ;(useSchemaSummaries as any).mockReturnValue({
        state: { summaries: {} },
        actions: { generateSummary: vi.fn(), generateDocument: vi.fn() },
      })

      render(<SchemaPanelAiButtons {...defaultProps} />)
      expect(screen.getByRole('button', { name: 'Generate Summary' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Generate Document' })).toBeInTheDocument()
    })

    it('has proper button labels', () => {
      ;(useAiConfig as any).mockReturnValue({ enabled: true })
      ;(useSchemaSummaries as any).mockReturnValue({
        state: { summaries: {} },
        actions: { generateSummary: vi.fn(), generateDocument: vi.fn() },
      })

      render(<SchemaPanelAiButtons {...defaultProps} />)
      expect(screen.getByText('Generate Summary')).toBeInTheDocument()
      expect(screen.getByText('Generate Document')).toBeInTheDocument()
    })
  })
})
