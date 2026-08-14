export default function NavItem(props: React.LiHTMLAttributes<HTMLLIElement>) {
  const { children, ...rest } = props
  return (
    <li role="none" {...rest}>
      {children}
    </li>
  )
}
