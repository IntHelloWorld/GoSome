import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import SchemaPanelStatusIcon from '@/features/schema-panel/components/schema-panel-status-icon'

describe('SchemaPanelStatusIcon', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('status states', () => {
    it('renders empty state', () => {
      render(<SchemaPanelStatusIcon status="empty" />)
      const icon = screen.getByRole('img', { name: 'No summary yet' })
      expect(icon).toBeInTheDocument()
      expect(screen.getByTitle('No summary yet')).toBeInTheDocument()
    })

    it('renders text_unsynced state', () => {
      render(<SchemaPanelStatusIcon status="text_unsynced" />)
      const icon = screen.getByRole('img', {
        name: 'Source text changed, summary may be outdated',
      })
      expect(icon).toBeInTheDocument()
    })

    it('renders summary_unsynced state', () => {
      render(<SchemaPanelStatusIcon status="summary_unsynced" />)
      const icon = screen.getByRole('img', {
        name: 'Summary edited, document not updated',
      })
      expect(icon).toBeInTheDocument()
    })

    it('renders synced state', () => {
      render(<SchemaPanelStatusIcon status="synced" />)
      const icon = screen.getByRole('img', { name: 'Summary is up to date' })
      expect(icon).toBeInTheDocument()
    })

    it('renders generating state', () => {
      render(<SchemaPanelStatusIcon status="generating" />)
      const icon = screen.getByRole('img', {
        name: 'Generating summary...',
      })
      expect(icon).toBeInTheDocument()
    })

    it('renders error state', () => {
      render(<SchemaPanelStatusIcon status="error" />)
      const icon = screen.getByRole('img', {
        name: 'Error - click to retry',
      })
      expect(icon).toBeInTheDocument()
    })
  })

  describe('tooltip', () => {
    it('shows tooltip via title attribute', () => {
      render(<SchemaPanelStatusIcon status="synced" />)
      const icon = screen.getByRole('img', { name: 'Summary is up to date' })
      expect(icon).toHaveAttribute('title', 'Summary is up to date')
    })

    it('shows correct tooltip for each status', () => {
      const statusTooltips: Record<string, string> = {
        empty: 'No summary yet',
        text_unsynced: 'Source text changed, summary may be outdated',
        summary_unsynced: 'Summary edited, document not updated',
        synced: 'Summary is up to date',
        generating: 'Generating summary...',
        error: 'Error - click to retry',
      }

      for (const [status, tooltip] of Object.entries(statusTooltips)) {
        const { container, unmount } = render(
          <SchemaPanelStatusIcon status={status as any} />
        )
        const span = container.querySelector('.schema-panel-status-icon')
        expect(span).toHaveAttribute('title', tooltip)
        unmount()
      }
    })
  })

  describe('onClick handler', () => {
    it('calls onClick when clicked', () => {
      const handleClick = vi.fn()
      render(<SchemaPanelStatusIcon status="error" onClick={handleClick} />)
      const icon = screen.getByRole('img', {
        name: 'Error - click to retry',
      })
      fireEvent.click(icon)
      expect(handleClick).toHaveBeenCalledTimes(1)
    })

    it('does not call onClick when not provided', () => {
      render(<SchemaPanelStatusIcon status="synced" />)
      const icon = screen.getByRole('img', { name: 'Summary is up to date' })
      fireEvent.click(icon)
    })

    it('has pointer cursor when onClick is provided', () => {
      const handleClick = vi.fn()
      render(<SchemaPanelStatusIcon status="error" onClick={handleClick} />)
      const icon = screen.getByRole('img', {
        name: 'Error - click to retry',
      })
      expect(icon).toHaveStyle('cursor: pointer')
    })
  })

  describe('accessibility', () => {
    it('has proper aria-label', () => {
      render(<SchemaPanelStatusIcon status="synced" />)
      const icon = screen.getByLabelText('Summary is up to date')
      expect(icon).toBeInTheDocument()
    })

    it('has role="img"', () => {
      render(<SchemaPanelStatusIcon status="synced" />)
      const icon = screen.getByRole('img')
      expect(icon).toBeInTheDocument()
    })

    it('has descriptive aria-label for each status', () => {
      const statusLabels: Record<string, string> = {
        empty: 'No summary yet',
        text_unsynced: 'Source text changed, summary may be outdated',
        summary_unsynced: 'Summary edited, document not updated',
        synced: 'Summary is up to date',
        generating: 'Generating summary...',
        error: 'Error - click to retry',
      }

      for (const [status, label] of Object.entries(statusLabels)) {
        const { unmount } = render(
          <SchemaPanelStatusIcon status={status as any} />
        )
        expect(screen.getByLabelText(label)).toBeInTheDocument()
        unmount()
      }
    })
  })

  describe('custom props', () => {
    it('applies custom className', () => {
      render(
        <SchemaPanelStatusIcon status="synced" className="custom-class" />
      )
      const icon = screen.getByRole('img', {
        name: 'Summary is up to date',
      })
      expect(icon).toHaveClass('schema-panel-status-icon')
      expect(icon).toHaveClass('custom-class')
    })

    it('applies color class based on status', () => {
      render(<SchemaPanelStatusIcon status="synced" />)
      const icon = screen.getByRole('img', {
        name: 'Summary is up to date',
      })
      expect(icon).toHaveClass('schema-panel-status-icon--synced')
    })
  })
})
