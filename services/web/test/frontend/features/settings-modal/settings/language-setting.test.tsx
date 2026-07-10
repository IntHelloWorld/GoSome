import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect } from 'chai'
import sinon from 'sinon'
import LanguageSetting from '@/features/ide-redesign/components/settings/appearance-settings/language-setting'
import { location } from '@/shared/components/location'

describe('<LanguageSetting />', function () {
  beforeEach(function () {
    this.locationWrapperSandbox = sinon.createSandbox()
    this.locationWrapperStub = this.locationWrapperSandbox.stub(location)
    window.metaAttributesCache.set('ol-i18n', {
      currentLangCode: 'en',
      languageCookieName: 'i18next',
      translatedLanguages: {
        en: 'English',
        'zh-CN': '简体中文',
      },
      supportedLngs: ['en', 'zh-CN'],
    })
  })

  afterEach(function () {
    this.locationWrapperSandbox.restore()
    document.cookie = 'i18next=; Max-Age=0; Path=/'
  })

  it('lists the available interface languages', function () {
    render(<LanguageSetting />)

    const select = screen.getByLabelText('Language')
    within(select).getByRole('option', { name: 'English' })
    within(select).getByRole('option', { name: '简体中文' })
  })

  it('reloads the current page with the selected language preference', async function () {
    render(<LanguageSetting />)

    await userEvent.selectOptions(screen.getByLabelText('Language'), 'zh-CN')

    expect(document.cookie).to.contain('i18next=zh-CN')
    sinon.assert.calledOnce(this.locationWrapperStub.reload)
    sinon.assert.notCalled(this.locationWrapperStub.assign)
  })
})
