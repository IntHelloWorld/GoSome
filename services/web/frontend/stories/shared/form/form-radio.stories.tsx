import type { Meta, StoryObj } from '@storybook/react'
import { figmaDesignUrl } from '../../../../.storybook/utils/figma-design-url'
import OLFormCheckbox from '@/shared/components/ol/ol-form-checkbox'

const meta: Meta<typeof OLFormCheckbox> = {
  title: 'Shared / Components / Form',
  component: OLFormCheckbox,
  parameters: {
    controls: {
      include: ['disabled'],
    },
  },
}
export default meta

type Story = StoryObj<typeof OLFormCheckbox>

export const Radio: Story = {
  args: {
    id: 'id-1',
    type: 'radio',
    label: 'Label',
    disabled: false,
  },
  parameters: figmaDesignUrl(
    'https://www.figma.com/design/V7Ogph1Ocs4ux2A4WMNAh7/Overleaf---Components?node-id=3495-259211&m=dev'
  ),
}

export const RadioChecked: Story = {
  args: {
    id: 'id-1',
    type: 'radio',
    label: 'Label',
    disabled: false,
    defaultChecked: true,
  },
  parameters: figmaDesignUrl(
    'https://www.figma.com/design/V7Ogph1Ocs4ux2A4WMNAh7/Overleaf---Components?node-id=3495-259218&m=dev'
  ),
}
