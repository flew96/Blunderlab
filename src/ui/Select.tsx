import { useId, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { Icon } from './Icon.tsx'

interface Props<T extends string> {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}

/** Своё меню вместо системного: то на каждой системе выглядит по-разному. Фокус всё время на кнопке. */
export function Select<T extends string>({ label, value, options, onChange }: Props<T>) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(false)
  const [active, setActive] = useState(0)
  const current = options.findIndex((o) => o.value === value)

  const show = (button: HTMLButtonElement) => {
    // Safari не ставит фокус на кнопку по клику, а без него меню не узнает о клике мимо.
    button.focus()
    const { top, bottom } = button.getBoundingClientRect()
    const below = innerHeight - bottom
    setUp(below < options.length * 44 + 24 && top > below)
    setActive(Math.max(0, current))
    setOpen(true)
  }
  const choose = (index: number) => {
    setOpen(false)
    if (index !== current) onChange(options[index].value)
  }

  // Enter и пробел браузер сам превращает в клик, у такого клика detail равен нулю.
  const click = (e: MouseEvent<HTMLButtonElement>) => {
    if (!open) show(e.currentTarget)
    else if (e.detail === 0) choose(active)
    else setOpen(false)
  }

  const keyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const last = options.length - 1
    if (e.key === 'Escape' && open) setOpen(false)
    else if (e.key === 'ArrowDown') { if (open) setActive(Math.min(last, active + 1)); else show(e.currentTarget) }
    else if (e.key === 'ArrowUp') { if (open) setActive(Math.max(0, active - 1)); else show(e.currentTarget) }
    else if (e.key === 'Home' && open) setActive(0)
    else if (e.key === 'End' && open) setActive(last)
    else if (e.key.length === 1 && e.key !== ' ') {
      // Буква ведёт к следующему пункту, который с неё начинается.
      const from = open ? active : current
      const next = options.map((_, i) => (from + 1 + i) % options.length).find((i) => options[i].label.toLowerCase().startsWith(e.key.toLowerCase()))
      if (next === undefined) return
      if (!open) show(e.currentTarget)
      setActive(next)
    } else return
    e.preventDefault()
  }

  return (
    <div className="select">
      <button type="button" className="button" role="combobox" aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}list`}
        aria-activedescendant={open ? `${id}${active}` : undefined} onClick={click} onKeyDown={keyDown} onBlur={() => setOpen(false)}>
        {/* Все подписи лежат друг на друге, чтобы ширина не прыгала при выборе. */}
        <span className="select-value">{options.map((o, i) => <span key={o.value} className={i === current ? 'on' : undefined}>{o.label}</span>)}</span>
        <Icon name="chevron" />
      </button>
      <ul id={`${id}list`} role="listbox" aria-label={label} className={`menu${open ? ' open' : ''}${up ? ' up' : ''}`} onMouseDown={(e) => e.preventDefault()}>
        {options.map((o, i) => (
          <li key={o.value} id={`${id}${i}`} role="option" aria-selected={i === current} className={i === active ? 'active' : undefined}
            onPointerMove={() => setActive(i)} onClick={() => choose(i)}>
            {o.label}
            {i === current && <Icon name="check" />}
          </li>
        ))}
      </ul>
    </div>
  )
}
