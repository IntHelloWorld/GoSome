import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import NewProjectButtonModal from './new-project-button/new-project-button-modal'
import type { NewProjectButtonModalVariant } from './new-project-button/new-project-button-modal'
import type { Nullable } from '../../../../../types/utils'
import WelcomeMessageLink from './welcome-message-new/welcome-message-link'
import WelcomeMessageCreateNewProjectDropdown from './welcome-message-new/welcome-message-create-new-project-dropdown'
import learnLatexImage from '../images/learn-latex.svg'
import browseTemplatesImage from '../images/browse-templates.svg'
import getMeta from '@/utils/meta'
import PageContentCard from '@/shared/components/shadcn/page-content-card'

export default function WelcomeMessage() {
  const { t } = useTranslation()
  const [activeModal, setActiveModal] =
    useState<Nullable<NewProjectButtonModalVariant>>(null)

  const { wikiEnabled, templatesEnabled } = getMeta('ol-ExposedSettings')

  return (
    <>
      <PageContentCard>
        <div className="welcome-new-wrapper">
          <div className="welcome tw:text-center">
            <h2 className="tw:mt-8 tw:text-3xl tw:font-bold tw:leading-tight tw:text-card-foreground! tw:sm:text-4xl">
              {t('welcome_to_sl')}
            </h2>
            <div className="tw:mt-10 tw:flex tw:flex-col tw:items-center tw:justify-between tw:lg:flex-row tw:lg:justify-center">
              <WelcomeMessageCreateNewProjectDropdown
                setActiveModal={modal => setActiveModal(modal)}
              />
              {wikiEnabled && (
                <WelcomeMessageLink
                  imgSrc={learnLatexImage}
                  title={t('learn_latex_with_tutorial')}
                  href="/learn/latex/Learn_LaTeX_in_30_minutes"
                  target="_blank"
                />
              )}
              {templatesEnabled && (
                <WelcomeMessageLink
                  imgSrc={browseTemplatesImage}
                  title={t('browse_templates')}
                  href="/templates"
                />
              )}
            </div>
          </div>
        </div>
      </PageContentCard>
      <NewProjectButtonModal
        modal={activeModal}
        onHide={() => setActiveModal(null)}
        returnFocusElementId="create-new-project-dropdown-button"
      />
    </>
  )
}
