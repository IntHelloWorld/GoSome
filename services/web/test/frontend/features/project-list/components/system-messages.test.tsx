import { expect } from 'chai'
import { render, screen, fireEvent } from '@testing-library/react'
import fetchMock from 'fetch-mock'
import SystemMessages from '@/shared/components/system-messages'

describe('<SystemMessages />', function () {
  beforeEach(function () {
    fetchMock.removeRoutes().clearHistory()
    localStorage.clear()
  })

  afterEach(function () {
    fetchMock.removeRoutes().clearHistory()
    localStorage.clear()
  })

  it('renders non-dismissable system message', async function () {
    const data = {
      _id: 'protected',
      content: 'Random content',
    }
    fetchMock.get(/\/system\/messages/, [data])
    render(<SystemMessages />)

    await fetchMock.callHistory.flush(true)

    await screen.findByText(data.content)
    expect(screen.queryByRole('button', { name: /close/i })).to.be.null
  })

  it('renders and closes dismissable system message', async function () {
    const data = {
      _id: 1,
      content: 'Random content',
    }
    fetchMock.get(/\/system\/messages/, [data])
    render(<SystemMessages />)

    await fetchMock.callHistory.flush(true)

    await screen.findByText(data.content)
    const closeBtn = screen.getByRole('button', { name: /close/i })
    fireEvent.click(closeBtn)

    expect(screen.queryByText(data.content)).to.be.null

    const dismissed = localStorage.getItem(`systemMessage.hide.${data._id}`)
    expect(dismissed).to.equal('true')
  })
})
