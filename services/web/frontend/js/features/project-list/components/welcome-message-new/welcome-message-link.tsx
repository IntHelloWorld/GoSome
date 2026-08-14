import { Card } from '@/shared/components/ui/card'

type WelcomeMessageLinkProps = {
  imgSrc: string
  title: string
  href: string
  target?: string
  onClick?: () => void
}

export default function WelcomeMessageLink({
  imgSrc,
  title,
  href,
  target,
  onClick,
}: WelcomeMessageLinkProps) {
  return (
    <div className="tw:flex tw:w-[280px] tw:flex-1 tw:flex-col tw:lg:w-auto tw:lg:flex-[0_1_312px]">
      <Card className="tw:group tw:my-4 tw:h-[200px] tw:overflow-hidden tw:rounded-(--border-radius-large) tw:p-0 tw:lg:mx-6 tw:lg:my-0 tw:lg:h-[240px]">
        <a
          href={href}
          onClick={onClick}
          className="tw:flex tw:h-full tw:w-full tw:flex-col tw:items-center tw:justify-between tw:bg-transparent tw:px-6 tw:py-8 tw:text-card-foreground tw:no-underline tw:hover:bg-muted tw:hover:text-card-foreground"
          target={target || undefined}
          rel="noopener"
        >
          <p>{title}</p>
          <img className="tw:max-w-full tw:lg:mb-6" src={imgSrc} alt="" />
        </a>
      </Card>
    </div>
  )
}
