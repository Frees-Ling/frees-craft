import { kServiceFactory, useServiceFactory } from '@/composables/service'
import { createApp } from 'vue'
import '@/assets/frees-craft.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/components.css'
import './styles/layout.css'
import App from './App.vue'
import { reportFatal } from './fatal'
import { router } from './router'

const app = createApp(App)

app.provide(kServiceFactory, useServiceFactory())
app.use(router)

app.config.errorHandler = (error) => {
  console.error(error)
  reportFatal(error)
}

window.addEventListener('error', (event) => {
  reportFatal(event.error ?? event.message)
})
window.addEventListener('unhandledrejection', (event) => {
  reportFatal(event.reason)
})

document.body.classList.remove('unloaded')
app.mount('#app')
