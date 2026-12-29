import Image from 'next/image'
import Link from 'next/link'
import styles from '@/components/Navigation.module.css'

/* The top of a page that stands alone, such as a form: the menu's logo and
   nothing else. It uses the menu's own styles, so the logo is where it is on
   every other page (Melissa, 29 December 2026). */
export default function LogoHeader() {
  return (
    <header className={styles.nav}>
      <div className={styles['nav-container']}>
        <Link href="/">
          <Image
            src="/images/logo.svg"
            alt="AISafety.com home"
            width={139}
            height={24}
            className="block"
          />
        </Link>
      </div>
    </header>
  )
}
