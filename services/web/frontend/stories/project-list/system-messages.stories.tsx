import SystemMessages from '@/shared/components/system-messages'
import useFetchMock from '../hooks/use-fetch-mock'
import { type FetchMock } from 'fetch-mock'

export const SystemMessage = (args: any) => {
  useFetchMock((fetchMock: FetchMock) => {
    fetchMock.get(/\/system\/messages/, [
      {
        _id: 1,
        content: `
          Closing this message will mark it as hidden.
          Remove it from the local storage to make it appear again.
        `,
      },
      {
        _id: 'protected',
        content: 'A protected message content - cannot be closed',
      },
    ])
  })

  return <SystemMessages {...args} />
}

export default {
  title: 'Project List / System Messages',
  component: SystemMessages,
}
