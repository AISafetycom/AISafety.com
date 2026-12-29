import { SEMANTIC_COLORS, type SemanticColor } from '@/lib/semantic-colors'
import styles from './SemanticColors.module.css'

/* Which color does which job, with a swatch of each: the guide's "Which color
   for what" table (src/lib/semantic-colors.ts). */

const GRADIENT_CLASS = { default: styles.gradient, alt: styles.gradientAlt }

export default function SemanticColors() {
  return (
    <div className="flex flex-col gap-40px">
      {SEMANTIC_COLORS.map(({ group, jobs }) => (
        <section key={group} className="flex flex-col gap-16px">
          <h3>{group}</h3>
          <dl className="flex flex-col gap-16px">
            {jobs.map(color => (
              <div
                key={color.job}
                className="flex items-center flex-col-mobile gap-8px"
              >
                <dt className="paragraph-small width-4-col">{color.job}</dt>
                <dd className="flex flex-wrap gap-24px width-8-col">
                  <Swatches color={color} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  )
}

function Swatches({ color }: { color: SemanticColor }) {
  const { colors, gradient, opacity } = color
  // A gradient is one swatch of its two colors.
  const swatches = gradient
    ? [
        {
          name: colors.map(c => `--${c}`).join(' to '),
          look: GRADIENT_CLASS[gradient],
        },
      ]
    : colors.map(c => ({
        name: opacity ? `--${c} at ${opacity}%` : `--${c}`,
        look: `color-${c}${opacity ? ` opacity-${opacity}` : ''}`,
      }))
  return swatches.map(({ name, look }) => (
    <span key={name} className="flex items-center gap-8px">
      <span className={styles.ring}>
        <span className={`block ${styles.swatch} ${look}`} />
      </span>
      <span className="paragraph-xs color-teal-grey-300">{name}</span>
    </span>
  ))
}
