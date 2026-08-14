import { useLayoutContext } from '../../../shared/context/layout-context'
import LeftMenuMask from './left-menu-mask'
import classNames from 'classnames'
import { lazy, memo, Suspense } from 'react'
import { FullSizeLoadingSpinner } from '@/shared/components/loading-spinner'
import { EditorLeftMenuProvider } from './editor-left-menu-context'
import withErrorBoundary from '@/infrastructure/error-boundary'
import OLNotification from '@/shared/components/ol/ol-notification'
import { useTranslation } from 'react-i18next'
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/shared/components/ui/dialog'

const EditorLeftMenuBody = lazy(() => import('./editor-left-menu-body'))

const LazyEditorLeftMenuWithErrorBoundary = withErrorBoundary(
  () => (
    <Suspense fallback={<FullSizeLoadingSpinner delay={500} />}>
      <EditorLeftMenuBody />
    </Suspense>
  ),
  () => {
    const { t } = useTranslation()
    return <OLNotification type="error" content={t('something_went_wrong')} />
  }
)

function EditorLeftMenu() {
  const { leftMenuShown, setLeftMenuShown } = useLayoutContext()
  const { t } = useTranslation()

  const closeLeftMenu = () => {
    setLeftMenuShown(false)
  }

  return (
    <EditorLeftMenuProvider>
      <Dialog
        open={leftMenuShown}
        onOpenChange={open => {
          if (!open) closeLeftMenu()
        }}
      >
        <DialogContent
          showOverlay={false}
          showCloseButton={false}
          aria-describedby={undefined}
          className={classNames(
            'full-size left-menu tw:fixed tw:inset-y-0 tw:left-0 tw:top-0 tw:z-1055 tw:block tw:h-full tw:w-[340px] tw:max-h-none tw:max-w-none tw:translate-x-0 tw:translate-y-0 tw:rounded-none tw:border-0 tw:p-0',
            {
              shown: leftMenuShown,
            }
          )}
          id="left-menu-offcanvas"
        >
          <DialogTitle className="tw:sr-only">{t('menu')}</DialogTitle>
          <div className="tw:h-full" id="left-menu" data-testid="left-menu">
            <LazyEditorLeftMenuWithErrorBoundary />
          </div>
        </DialogContent>
      </Dialog>
      {leftMenuShown && <LeftMenuMask />}
    </EditorLeftMenuProvider>
  )
}

export default memo(EditorLeftMenu)
