import { kServiceFactory, useServiceFactory } from '@/composables/service'
import { createApp } from 'vue'
import '@/assets/frees-craft.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/components.css'
import './styles/layout.css'
import App from './App.vue'
import { router } from './router'
import { createDownloadCenter, kDownloadCenter } from './composables/downloadCenter'

const app = createApp(App)

app.provide(kServiceFactory, useServiceFactory())
app.use(router)

const downloads = createDownloadCenter(taskMonitor)
app.provide(kDownloadCenter, downloads)
downloads.start()
window.addEventListener('beforeunload', downloads.stop, { once: true })

// Component and task failures are surfaced locally by App.vue / the page that
// owns them. Only initialization failures (handled via useFreesCraft state)
// take over the whole window, so a single bad page cannot brick the launcher.
app.config.errorHandler = (error) => {
  console.error(error)
}

window.addEventListener('error', (event) => {
  console.error(event.error ?? event.message)
})
window.addEventListener('unhandledrejection', (event) => {
  console.error(event.reason)
})

document.body.classList.remove('unloaded')
app.mount('#app')
