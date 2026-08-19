import AppIcon from '@/shared/components/app-icon'

const ICON_SIZE = 40

describe('AppIcon', function () {
  it('renders the requested Lucide icon at the inherited size', function () {
    cy.mount(<AppIcon name="home" style={{ fontSize: ICON_SIZE }} />)

    cy.get('.app-icon')
      .should('have.attr', 'data-lucide', 'house')
      .invoke('width')
      .should('be.within', ICON_SIZE - 1, ICON_SIZE + 1)
  })
})
