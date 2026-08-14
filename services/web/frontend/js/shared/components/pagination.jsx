import { useMemo } from 'react'
import PropTypes from 'prop-types'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/components/ui/button'
import MaterialIcon from '@/shared/components/material-icon'

function Pagination({ currentPage, totalPages, handlePageClick }) {
  const { t } = useTranslation()

  const maxOtherPageButtons = useMemo(() => {
    let maxOtherPageButtons = 4 // does not include current page, prev/next buttons
    if (totalPages < maxOtherPageButtons + 1) {
      maxOtherPageButtons = totalPages - 1
    }
    return maxOtherPageButtons
  }, [totalPages])

  const pageButtons = useMemo(() => {
    const result = []
    let nextPage = currentPage + 1
    let prevPage = currentPage - 1

    function calcPages() {
      if (nextPage && nextPage <= totalPages) {
        result.push(nextPage)
        nextPage++
      } else {
        nextPage = undefined
      }

      if (prevPage && prevPage > 0) {
        result.push(prevPage)
        prevPage--
      } else {
        prevPage = undefined
      }
    }

    while (result.length < maxOtherPageButtons) {
      calcPages()
    }

    result.push(currentPage) // wait until prev/next calculated to add current
    result.sort((a, b) => a - b) // sort numerically

    return result
  }, [currentPage, totalPages, maxOtherPageButtons])

  const morePrevPages = useMemo(() => {
    return pageButtons[0] !== 1 && currentPage - maxOtherPageButtons / 2 > 1
  }, [pageButtons, currentPage, maxOtherPageButtons])

  const moreNextPages = useMemo(() => {
    return pageButtons[pageButtons.length - 1] < totalPages
  }, [pageButtons, totalPages])

  return (
    <nav role="navigation" aria-label={t('pagination_navigation')}>
      <ul className="tw:m-0 tw:flex tw:list-none tw:items-center tw:gap-1 tw:p-0">
        {currentPage > 1 && (
          <li>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={event => handlePageClick(event, currentPage - 1)}
              aria-label={t('go_prev_page')}
            >
              <MaterialIcon type="chevron_left" />
            </Button>
          </li>
        )}

        {morePrevPages && (
          <li>
            <span className="tw:flex tw:size-8 tw:items-center tw:justify-center tw:text-muted-foreground">
              …
            </span>
          </li>
        )}

        {pageButtons.map(page => (
          <PaginationItem
            key={`prev-page-${page}`}
            page={page}
            currentPage={currentPage}
            handlePageClick={handlePageClick}
          />
        ))}

        {moreNextPages && (
          <li>
            <span className="tw:flex tw:size-8 tw:items-center tw:justify-center tw:text-muted-foreground">
              …
            </span>
          </li>
        )}

        {currentPage < totalPages && (
          <li>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={event => handlePageClick(event, currentPage + 1)}
              aria-label={t('go_next_page')}
            >
              <MaterialIcon type="chevron_right" />
            </Button>
          </li>
        )}
      </ul>
    </nav>
  )
}

function PaginationItem({ page, currentPage, handlePageClick }) {
  const { t } = useTranslation()
  const isCurrent = currentPage === page
  const ariaLabel =
    currentPage === page ? t('page_current', { page }) : t('go_page', { page })
  return (
    <li>
      <Button
        type="button"
        variant={isCurrent ? 'default' : 'outline'}
        size="icon-sm"
        aria-current={isCurrent ? 'page' : undefined}
        onClick={event => handlePageClick(event, page)}
        aria-label={ariaLabel}
      >
        {page}
      </Button>
    </li>
  )
}

function isPositiveNumber(value) {
  return typeof value === 'number' && value > 0
}

function isCurrentPageWithinTotalPages(currentPage, totalPages) {
  return currentPage <= totalPages
}

Pagination.propTypes = {
  currentPage: function (props, propName, componentName) {
    if (
      !isPositiveNumber(props[propName]) ||
      !isCurrentPageWithinTotalPages(props.currentPage, props.totalPages)
    ) {
      return new Error(
        'Invalid prop `' +
          propName +
          '` supplied to' +
          ' `' +
          componentName +
          '`. Validation failed.'
      )
    }
  },
  totalPages: function (props, propName, componentName) {
    if (!isPositiveNumber(props[propName])) {
      return new Error(
        'Invalid prop `' +
          propName +
          '` supplied to' +
          ' `' +
          componentName +
          '`. Validation failed.'
      )
    }
  },
  handlePageClick: PropTypes.func.isRequired,
}

PaginationItem.propTypes = {
  currentPage: PropTypes.number.isRequired,
  page: PropTypes.number.isRequired,
  handlePageClick: PropTypes.func.isRequired,
}

export default Pagination
