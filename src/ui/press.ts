const HOLD = 90

/**
 * Быстрый клик длится меньше кадра, и состояния :active не видно, а у Enter его нет вовсе.
 * Поэтому нажатие держится не меньше HOLD мс: стили смотрят и на :active, и на data-pressed.
 */
export function startPress() {
  let down = 0
  addEventListener('pointerdown', (e) => { down = e.pointerType === 'touch' ? Infinity : e.timeStamp }, true)
  addEventListener('click', (e) => {
    const el = (e.target as Element).closest('button, a, label, [role=option]')
    const held = e.detail === 0 ? 0 : Math.max(0, e.timeStamp - down)
    if (!el || held >= HOLD) return
    el.setAttribute('data-pressed', '')
    setTimeout(() => el.removeAttribute('data-pressed'), HOLD - held)
  }, true)
}
