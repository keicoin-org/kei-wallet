import './style.css'
import { walletSecrets } from './sdk/connect'
import { guardKnownTransports } from './security/transport-guard'
import { App } from './ui/app'

guardKnownTransports(walletSecrets)

const container = document.querySelector<HTMLDivElement>('#app')
if (!container) {
  throw new Error('#app not found in index.html')
}

void new App(container).start()
