import { Meta } from '@storybook/react'
import OLRow from '@/shared/components/ol/ol-row'
import OLCol from '@/shared/components/ol/ol-col'

type Args = React.ComponentProps<typeof OLRow>

export const ColumnRowCell = (args: Args) => {
  return (
    <div className="container" style={{ border: '3px solid green' }}>
      <OLRow {...args} style={{ border: '1px solid black' }}>
        <OLCol sm={6} style={{ border: '1px solid red' }}>
          <div style={{ backgroundColor: '#ddd' }}>Col 1</div>
        </OLCol>
        <OLCol sm={6} style={{ border: '1px solid red' }}>
          <div style={{ backgroundColor: '#ddd' }}>Col 2</div>
        </OLCol>
        <OLCol sm={{ span: 10, offset: 2 }} style={{ border: '1px solid red' }}>
          <div style={{ backgroundColor: '#ddd' }}>Col 3</div>
        </OLCol>
      </OLRow>
    </div>
  )
}

const meta: Meta<typeof OLRow> = {
  title: 'Shared / Components / Column-Row-Cell',
  component: OLRow,
}

export default meta
