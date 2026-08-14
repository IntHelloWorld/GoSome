import moment from 'moment'

export function formatDate(
  date: moment.MomentInput,
  format?: string,
  locale?: string
) {
  if (!date) return 'N/A'
  if (locale && format == null) {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(moment(date).toDate())
  }
  if (format == null) {
    format = 'Do MMM YYYY, h:mm a'
  }
  return moment(date).format(format)
}

export function fromNowDate(
  date: moment.MomentInput | string,
  locale?: string
) {
  if (locale) {
    const milliseconds = moment(date).valueOf() - Date.now()
    const absoluteMilliseconds = Math.abs(milliseconds)
    const units: Array<{
      limit: number
      milliseconds: number
      unit: Intl.RelativeTimeFormatUnit
    }> = [
      { limit: 45_000, milliseconds: 1_000, unit: 'second' },
      { limit: 45 * 60_000, milliseconds: 60_000, unit: 'minute' },
      { limit: 22 * 3_600_000, milliseconds: 3_600_000, unit: 'hour' },
      { limit: 26 * 86_400_000, milliseconds: 86_400_000, unit: 'day' },
      { limit: 11 * 2_629_746_000, milliseconds: 2_629_746_000, unit: 'month' },
      {
        limit: Number.POSITIVE_INFINITY,
        milliseconds: 31_556_952_000,
        unit: 'year',
      },
    ]
    const selectedUnit = units.find(
      ({ limit }) => absoluteMilliseconds < limit
    )!
    const value = Math.round(milliseconds / selectedUnit.milliseconds)

    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(
      value,
      selectedUnit.unit
    )
  }
  return moment(date).fromNow()
}
