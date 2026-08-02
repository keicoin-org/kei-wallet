import { h } from '../dom'

export interface ImportCallbacks {
  onImport(seed: string): void
}

export function renderImportPanel(callbacks: ImportCallbacks): HTMLElement {
  const form = h(
    'form',
    {
      class: 'import-form',
      onsubmit: (event: Event) => {
        event.preventDefault()
        const form = event.currentTarget as HTMLFormElement
        const input = form.elements.namedItem('seed') as HTMLInputElement
        callbacks.onImport(input.value)
        input.value = ''
      },
    },
    h(
      'label',
      {},
      'Seed to import (64 hex characters)',
      h('input', { name: 'seed', type: 'password', autocomplete: 'off', spellcheck: 'false' }),
    ),
    h('button', { type: 'submit', class: 'danger' }, 'Load this wallet'),
  )

  return h(
    'section',
    { class: 'panel', 'aria-label': 'Import wallet' },
    h('h2', {}, 'Import an existing wallet'),
    h(
      'p',
      { class: 'banner banner-danger' },
      'This replaces the wallet currently loaded in this browser for the selected network. Back up the current one first if you have not already — there is no undo.',
    ),
    form,
    h(
      'p',
      { class: 'note' },
      'This only loads a seed you already have. There is no account recovery: Kei is non-custodial, and nobody — including this wallet — can restore a seed that was lost.',
    ),
  )
}
