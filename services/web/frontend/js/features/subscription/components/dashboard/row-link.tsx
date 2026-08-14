import MaterialIcon from '../../../../shared/components/material-icon'

type RowLinkProps = {
  href: string
  heading: string
  subtext: string
  icon: string
  onClick?: () => void
}

export function RowLink({
  href,
  heading,
  subtext,
  icon,
  onClick,
}: RowLinkProps) {
  return (
    <li className="ol-list-group-item row-link">
      <a href={href} className="row-link-inner" onClick={onClick}>
        <MaterialIcon type={icon} className="tw:p-2 tw:md:p-3" />
        <div className="tw:grow">
          <strong>{heading}</strong>
          <div>{subtext}</div>
        </div>
        <MaterialIcon
          type="keyboard_arrow_right"
          className="tw:p-2 tw:md:p-3"
        />
      </a>
    </li>
  )
}
