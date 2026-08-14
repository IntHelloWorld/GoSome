import React, { useRef, forwardRef, useImperativeHandle } from 'react'
import { SearchQuery } from '@codemirror/search'
import OLTooltip from '@/shared/components/ol/ol-tooltip'
import { useTranslation } from 'react-i18next'
import OLFormCheckbox from '@/shared/components/ol/ol-form-checkbox'

export const FullProjectSearchModifiers = forwardRef(
  function FullProjectSearchModifiers(props, ref) {
    const { t } = useTranslation()

    const caseSensitiveRef = useRef<HTMLInputElement>(null)
    const regexpRef = useRef<HTMLInputElement>(null)
    const wholeWordRef = useRef<HTMLInputElement>(null)

    useImperativeHandle(ref, () => {
      return {
        setQuery(query: SearchQuery) {
          caseSensitiveRef.current!.checked = query.caseSensitive
          regexpRef.current!.checked = query.regexp
          wholeWordRef.current!.checked = query.wholeWord
        },
      }
    }, [])

    return (
      <div className="full-project-search-modifiers" role="group">
        <OLTooltip
          id="project-search-caseSensitive"
          description={t('search_match_case')}
          overlayProps={{ placement: 'bottom' }}
        >
          <span>
            <OLFormCheckbox
              className="tw:inline-flex"
              label="Aa"
              name="caseSensitive"
              type="checkbox"
              id="project-search-caseSensitive"
              inputRef={caseSensitiveRef}
            />
          </span>
        </OLTooltip>
        <OLTooltip
          id="project-search-regexp"
          description={t('search_regexp')}
          overlayProps={{ placement: 'bottom' }}
        >
          <span>
            <OLFormCheckbox
              className="tw:inline-flex"
              label="[.*]"
              name="regexp"
              type="checkbox"
              id="project-search-regexp"
              inputRef={regexpRef}
            />
          </span>
        </OLTooltip>
        <OLTooltip
          id="project-search-wholeWord"
          description={t('search_whole_word')}
          overlayProps={{ placement: 'bottom' }}
        >
          <span>
            <OLFormCheckbox
              className="tw:inline-flex"
              label="W"
              name="wholeWord"
              type="checkbox"
              id="project-search-wholeWord"
              inputRef={wholeWordRef}
            />
          </span>
        </OLTooltip>
      </div>
    )
  }
)
