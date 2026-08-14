import { useTranslation } from 'react-i18next'
import { useProjectListContext } from '../context/project-list-context'
import Button from '@/shared/components/shadcn/button'

export default function LoadMore() {
  const {
    visibleProjects,
    hiddenProjectsCount,
    loadMoreCount,
    showAllProjects,
    loadMoreProjects,
  } = useProjectListContext()
  const { t } = useTranslation()

  return (
    <div className="tw:text-center">
      {hiddenProjectsCount > 0 ? (
        <>
          <Button
            variant="secondary"
            className="project-list-load-more-button"
            onClick={() => loadMoreProjects()}
          >
            {t('show_x_more_projects', { x: loadMoreCount })}
          </Button>
        </>
      ) : null}
      <p>
        {hiddenProjectsCount > 0 ? (
          <>
            <span aria-live="polite">
              {t('showing_x_out_of_n_projects', {
                x: visibleProjects.length,
                n: visibleProjects.length + hiddenProjectsCount,
              })}
            </span>{' '}
            <Button
              variant="link"
              onClick={() => showAllProjects()}
              className="tw:h-auto tw:p-0 tw:align-baseline tw:text-[inherit]"
            >
              {t('show_all_projects')}
            </Button>
          </>
        ) : (
          <span aria-live="polite">
            {t('showing_x_out_of_n_projects', {
              x: visibleProjects.length,
              n: visibleProjects.length,
            })}
          </span>
        )}
      </p>
    </div>
  )
}
