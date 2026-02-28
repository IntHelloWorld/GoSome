import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import SchemaPanelStatusIcon from '@/features/schema-panel/components/schema-panel-status-icon'

describe('SchemaPanelStatusIcon', () => {
  const defaultProps = {
    status: 'empty' as const,
  }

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

    it('renders unsynced state', () => {
      render(<SchemaPanelStatusIcon status="unsynced" />)
      const icon = screen.getByRole('img', {
        name: 'Summary out of sync with document',
      })
      expect(icon).toBeInTheDocument()
      expect(
        screen.getByTitle('Summary out of sync with document')
      ).toBeInTheDocument()
    })

    it('renders synced state', () => {
      render(<SchemaPanelStatusIcon status="synced" />)
      const icon = screen.getByRole('img', { name: 'Summary is up to date' })
      expect(icon).toBeInTheDocument()
      expect(screen.getByTitle('Summary is up to date')).toBeInTheDocument()
    })

    it('renders edited state', () => {
      render(<SchemaPanelStatusIcon status="edited" />)
      const icon = screen.getByRole('img', {
        name: 'Summary has been edited',
      })
      expect(icon).toBeInTheDocument()
      expect(screen.getByTitle('Summary has been edited')).toBeInTheDocument()
    })

    it('renders generating state', () => {
      render(<SchemaPanelStatusIcon status="generating" />)
      const icon = screen.getByRole('img', {
        name: 'Generating summary...',
      })
      expect(icon).toBeInTheDocument()
      expect(screen.getByTitle('Generating summary...')).toBeInTheDocument()
    })

    it('renders error state', () => {
      render(<SchemaPanelStatusIcon status="error" />)
      const icon = screen.getByRole('img', {
        name: 'Error - click to retry',
      })
      expect(icon).toBeInTheDocument()
      expect(screen.getByTitle('Error - click to retry')).toBeInTheDocument()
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
        unsynced: 'Summary out of sync with document',
        synced: 'Summary is up to date',
        edited: 'Summary has been edited',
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
      // Should not throw or have any effect
    })

    it('has pointer cursor when onClick is provided', () => {
      const handleClick = vi.fn()
      render(<SchemaPanelStatusIcon status="error" onClick={handleClick} />)
      const span = screen.getByRole('img', {
        name: 'Error - click to retry',
      }).parentElement
      expect(span).toHaveStyle('cursor: pointer')
    })

    it('does not have pointer cursor when onClick is not provided', () => {
      render(<SchemaPanelStatusIcon status="synced" />)
      const span = screen.getByRole('img', {
        name: 'Summary is up to date',
      }).parentElement
      expect(span).not.toHaveStyle('cursor: pointer')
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
        unsynced: 'Summary out of sync with document',
        synced: 'Summary is up to date',
        edited: 'Summary has been edited',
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
    it('accepts custom size', () => {
      render(<SchemaPanelStatusIcon status="synced" size={24} />)
      const svg = screen.getByRole('img', {
        name: 'Summary is up to date',
      }).querySelector('svg')
      expect(svg).toHaveAttribute('width', '24')
      expect(svg).toHaveAttribute('height', '24')
    })

    it('accepts custom className', () => {
      render(
        <SchemaPanelStatusIcon status="synced" className="custom-class" />
      )
      const span = screen.getByRole('img', {
        name: 'Summary is up to date',
      }).parentElement
      expect(span).toHaveClass('schema-panel-status-icon')
      expect(span).toHaveClass('custom-class')
    })
  })
})
