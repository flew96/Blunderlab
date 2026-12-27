import { useI18n } from '../i18n/context.ts'

export function Privacy() {
  const { t } = useI18n()
  return (
    <main className="privacy">
      <h1>{t.privacy.title}</h1>
      {t.privacy.sections.map(({ title, text }) => (
        <section key={title}>
          <h2>{title}</h2>
          <p>{text}</p>
        </section>
      ))}
      <p>{t.privacy.contact} <a href="https://github.com/flew96/Blunderlab/issues" target="_blank" rel="noreferrer">GitHub</a></p>
      <p className="muted">{t.privacy.updated}</p>
    </main>
  )
}
