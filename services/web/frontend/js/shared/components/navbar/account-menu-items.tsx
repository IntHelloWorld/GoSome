import { useTranslation } from 'react-i18next'
import getMeta from '@/utils/meta'
import type { NavbarSessionUser } from '@/shared/components/types/navbar'
import NavDropdownDivider from './nav-dropdown-divider'
import NavDropdownLinkItem from './nav-dropdown-link-item'
import { useDsNavStyle } from '@/features/project-list/components/use-is-ds-nav'
import { SignOut } from '@phosphor-icons/react'
import ThemeToggle from '@/features/project-list/components/sidebar/theme-toggle'
import {
  DropdownHeader,
  DropdownItem,
} from '@/shared/components/shadcn/dropdown-menu'

export function AccountMenuItems({
  sessionUser,
  showSubscriptionLink,
  showThemeToggle = false,
}: {
  sessionUser: NavbarSessionUser
  showSubscriptionLink: boolean
  showThemeToggle?: boolean
}) {
  const { t } = useTranslation()
  const logOutFormId = 'logOutForm'
  const dsNavStyle = useDsNavStyle()

  return (
    <>
      <DropdownHeader
        className="navbar-account-email tw:max-w-64 tw:truncate"
        title={sessionUser.email}
      >
        {sessionUser.email}
      </DropdownHeader>
      <NavDropdownDivider />
      <NavDropdownLinkItem href="/user/settings">
        {t('account_settings')}
      </NavDropdownLinkItem>
      {showSubscriptionLink ? (
        <NavDropdownLinkItem href="/user/subscription">
          {t('subscription')}
        </NavDropdownLinkItem>
      ) : null}
      {showThemeToggle && (
        <div role="none" className="tw:px-2 tw:py-1.5">
          <ThemeToggle />
        </div>
      )}

      <NavDropdownDivider />
      {
        // The button is outside the form but still belongs to it via the
        // form attribute. The reason to do this is that if the button is
        // inside the form, screen readers will count the menu item correctly.
      }
      <DropdownItem
        as="button"
        type="submit"
        form={logOutFormId}
        trailingIcon={dsNavStyle ? <SignOut size={16} /> : undefined}
      >
        {t('log_out')}
      </DropdownItem>
      <form id={logOutFormId} method="POST" action="/logout">
        <input type="hidden" name="_csrf" value={getMeta('ol-csrfToken')} />
      </form>
    </>
  )
}
