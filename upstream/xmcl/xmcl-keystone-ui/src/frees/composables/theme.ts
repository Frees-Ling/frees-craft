import { ref } from 'vue'

export type FreesTheme = 'dark' | 'light' | 'system'

const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('frees-theme') : null
export const theme = ref<FreesTheme>(stored === 'light' || stored === 'system' ? stored : 'dark')

export function setTheme(value: FreesTheme) {
  theme.value = value
  if (typeof document !== 'undefined') document.documentElement.dataset.theme = value
  try {
    localStorage.setItem('frees-theme', value)
  } catch {
    // Private windows can reject storage; the in-memory theme still applies.
  }
}

export function applyStoredTheme() {
  setTheme(theme.value)
}

export function toggleTheme() {
  setTheme(theme.value === 'dark' ? 'light' : 'dark')
}
