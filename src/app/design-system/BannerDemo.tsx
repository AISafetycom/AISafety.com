'use client'

import Banner from '@/components/Banner'
import Button from '@/components/Button'

/* <Banner> with and without its action and ×, for the /design-system page.
   A client component because the × takes a click handler (here it does
   nothing). */
export default function BannerDemo() {
  return (
    <div className="flex flex-col gap-16px">
      <Banner>A message on its own.</Banner>
      <Banner onClose={() => {}}>A message the visitor can close.</Banner>
      <Banner
        onClose={() => {}}
        action={
          <Button
            as="a"
            href="#"
            size="small"
            icon="/images/icons/arrow-up-right.svg"
            iconColor="teal-400"
          >
            Example link
          </Button>
        }
      >
        A message with an action, as the callcongress.ai banner uses it.
      </Banner>
    </div>
  )
}
