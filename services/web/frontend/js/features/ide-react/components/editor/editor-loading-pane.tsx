import { FC } from 'react'
import LoadingSpinner from '@/shared/components/loading-spinner'
import classNames from 'classnames'
import { useActiveOverallTheme } from '@/shared/hooks/use-active-overall-theme'

export const EditorLoadingPane: FC = () => {
  const activeOverallTheme = useActiveOverallTheme()

  return (
    <div
      className={classNames('loading-panel', {
        'loading-panel-dark': activeOverallTheme === 'dark',
      })}
    >
      <LoadingSpinner />
    </div>
  )
}
