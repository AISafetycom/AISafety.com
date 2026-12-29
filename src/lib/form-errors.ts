import { EMAIL_RE } from '@/lib/site-feedback'

// What the site's own forms (/suggest and the correction, feedback and contact
// pop-up) share when Send is pressed on something that isn't ready. The form
// is noValidate, and each box shows its own red line, instead of the browser's
// "Please fill out this field" bubble (Melissa, 29 December 2026).

/** What's wrong with an email address, or '' when it's fine or left out. The
 *  server refuses the same ones. */
export function emailError(email: string): string {
  const typed = email.trim()
  return typed && !EMAIL_RE.test(typed)
    ? "That doesn't look like an email address."
    : ''
}

/** Puts the cursor in the form's first box with an error, which also scrolls
 *  to it. */
export function focusFirstError(form: HTMLFormElement) {
  form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
}
