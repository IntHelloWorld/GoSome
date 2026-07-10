export type FooterItem = {
  text: string
  translatedText?: string
  url?: string
  class?: string
  label?: string
}

export type FooterMetadata = {
  showThinFooter: boolean
  showPoweredBy?: boolean
  leftItems?: FooterItem[]
  rightItems?: FooterItem[]
}
