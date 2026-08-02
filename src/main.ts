import './style.css'
import { storedSeeds } from './sdk/connect'
import { installSeedTransportGuard } from './security/transport-guard'
import { App } from './ui/app'

installSeedTransportGuard(storedSeeds)

const container = document.querySelector<HTMLDivElement>('#app')
if (!container) {
  throw new Error('#app not found in index.html')
}

void new App(container).start()
