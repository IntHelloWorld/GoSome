import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import * as eventTracking from '../../../infrastructure/event-tracking'
import classnames from 'classnames'
import { Tag } from '../../../../../app/src/Features/Tags/types'
import { Filter } from '../context/project-list-context'
import { isSmallDevice } from '../../../infrastructure/event-tracking'
import MaterialIcon from '@/shared/components/material-icon'
import { Input } from '@/shared/components/ui/input'

type SearchFormOwnProps = {
  inputValue: string
  setInputValue: (input: string) => void
  filter: Filter
  selectedTag: Tag | undefined
}

type SearchFormProps = React.FormHTMLAttributes<HTMLFormElement> &
  SearchFormOwnProps

function SearchForm({
  inputValue,
  setInputValue,
  filter,
  selectedTag,
  className,
  ...props
}: SearchFormProps) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  let placeholderMessage = t('search_projects')
  if (selectedTag) {
    placeholderMessage = `${t('search')} ${selectedTag.name}`
  } else {
    switch (filter) {
      case 'all':
        placeholderMessage = t('search_in_all_projects')
        break
      case 'owned':
        placeholderMessage = t('search_in_your_projects')
        break
      case 'shared':
        placeholderMessage = t('search_in_shared_projects')
        break
      case 'archived':
        placeholderMessage = t('search_in_archived_projects')
        break
      case 'trashed':
        placeholderMessage = t('search_in_trashed_projects')
        break
    }
  }
  const placeholder = `${placeholderMessage}…`

  const handleChange: React.ChangeEventHandler<HTMLInputElement> = e => {
    eventTracking.sendMB('project-list-page-interaction', {
      action: 'search',
      isSmallDevice,
    })
    setInputValue(e.target.value)
  }

  const handleClear = () => {
    setInputValue('')
    inputRef.current?.focus()
  }

  return (
    <form
      className={classnames('project-search', className)}
      role="search"
      onSubmit={e => e.preventDefault()}
      {...props}
    >
      <div className="tw:relative">
        <MaterialIcon
          type="search"
          className="tw:pointer-events-none tw:absolute tw:left-3 tw:top-1/2 tw:z-10 tw:-translate-y-1/2 tw:text-muted-foreground"
        />
        <Input
          ref={inputRef}
          type="text"
          value={inputValue}
          onChange={handleChange}
          placeholder={placeholder}
          aria-label={placeholder}
          className={classnames('tw:pl-10', {
            'tw:pr-10': inputValue.length > 0,
          })}
        />
        {inputValue.length > 0 ? (
          <button
            type="button"
            className="tw:absolute tw:right-1 tw:top-1/2 tw:inline-flex tw:size-8 tw:-translate-y-1/2 tw:appearance-none tw:items-center tw:justify-center tw:rounded-sm tw:border-0 tw:bg-transparent tw:text-muted-foreground tw:hover:bg-muted tw:hover:text-foreground tw:focus-visible:outline-hidden tw:focus-visible:ring-2 tw:focus-visible:ring-ring"
            aria-label={t('clear_search')}
            onClick={handleClear}
          >
            <MaterialIcon type="clear" />
          </button>
        ) : null}
      </div>
    </form>
  )
}

export default SearchForm
