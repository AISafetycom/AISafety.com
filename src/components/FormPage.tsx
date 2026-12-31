'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import styles from './FormPage.module.css'

/* A page that is only a form (/suggest, /correction, /feedback, /contact): one
   column under the menu's logo. LayoutShell's logoOnlyRoutes leaves out the menu and footer.

     <FormPage>
       <h1>…</h1> <form>…</form>
     </FormPage>

   Once it's sent, <FormPageThanks /> is the heading. */
export default function FormPage({ children }: { children: ReactNode }) {
  return (
    <main className="container-default padding-top-56px padding-bottom-104px">
      <div className="flex justify-center">
        <div className="width-6-col">{children}</div>
      </div>
    </main>
  )
}

/** The heading that takes the form's place. Keyboard focus moves to it, so
 *  it's read out and isn't left on a button that's gone. */
export function FormPageThanks() {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return (
    <h1
      ref={ref}
      tabIndex={-1}
      className={`padding-bottom-16px ${styles.thanks}`}
    >
      Thanks!
    </h1>
  )
}
