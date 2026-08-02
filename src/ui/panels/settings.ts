import type { RevealPolicy } from 'kei-transaction'
import type { Settings } from '../../state/settings'
import { h } from '../dom'

export interface SettingsCallbacks {
  onNetworkChange(network: 'mock' | 'testnet', nodeUrl: string): void
  onPolicyChange(policy: RevealPolicy): void
  onStreamerModeChange(enabled: boolean): void
}

export function renderSettingsPanel(settings: Settings, callbacks: SettingsCallbacks): HTMLElement {
  const networkForm = h(
    'form',
    {
      class: 'settings-form',
      onsubmit: (event: Event) => {
        event.preventDefault()
        const form = event.currentTarget as HTMLFormElement
        const network = (form.elements.namedItem('network') as HTMLSelectElement).value as 'mock' | 'testnet'
        const nodeUrl = (form.elements.namedItem('nodeUrl') as HTMLInputElement).value
        callbacks.onNetworkChange(network, nodeUrl)
      },
    },
    h(
      'label',
      {},
      'Network',
      select('network', settings.network, [
        ['testnet', 'Public Kei testnet (default — no real value)'],
        ['mock', 'Local mock network (offline development)'],
      ]),
    ),
    h(
      'label',
      {},
      'Custom testnet node URL (leave empty for the public testnet)',
      h('input', { name: 'nodeUrl', type: 'text', value: settings.nodeUrl, placeholder: 'https://testnet.keicoin.org/rpc' }),
    ),
    h('button', { type: 'submit' }, 'Reconnect'),
  )

  const policyForm = h(
    'form',
    {
      class: 'settings-form',
      onsubmit: (event: Event) => {
        event.preventDefault()
        const form = event.currentTarget as HTMLFormElement
        const policy = (form.elements.namedItem('policy') as HTMLSelectElement).value as RevealPolicy
        callbacks.onPolicyChange(policy)
      },
    },
    h(
      'label',
      {},
      'Seed reveal policy',
      select('policy', settings.revealPolicy, [
        ['on-request', 'On request (default) — hidden until deliberately revealed'],
        ['never', 'Never — this wallet will not display its seed'],
        ['always', 'Always — testing only, never ship this'],
      ]),
    ),
    h('button', { type: 'submit' }, 'Apply and reconnect'),
  )

  const streamerToggle = h(
    'label',
    { class: 'toggle' },
    h('input', {
      type: 'checkbox',
      checked: settings.streamerMode,
      onchange: (event: Event) => callbacks.onStreamerModeChange((event.currentTarget as HTMLInputElement).checked),
    }),
    ' Streamer mode — suppresses seed reveal entirely, regardless of policy',
  )

  return h(
    'section',
    { class: 'panel', 'aria-label': 'Settings' },
    h('h2', {}, 'Settings'),
    h('h3', {}, 'Network'),
    networkForm,
    h('h3', {}, 'Seed policy'),
    h(
      'p',
      { class: 'note' },
      'Changing this reconnects your existing wallet (same seed, same address) under the new policy — it does not create a new wallet.',
    ),
    policyForm,
    h('h3', {}, 'Streaming / screen sharing'),
    streamerToggle,
  )
}

function select(name: string, value: string, options: Array<[string, string]>): HTMLSelectElement {
  const el = h('select', { name }) as HTMLSelectElement
  for (const [optionValue, label] of options) {
    const option = h('option', { value: optionValue }, label) as HTMLOptionElement
    if (optionValue === value) option.selected = true
    el.append(option)
  }
  return el
}
