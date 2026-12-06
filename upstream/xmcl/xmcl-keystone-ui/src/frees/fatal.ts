import { ref } from 'vue'

export const fatalError = ref('')

export function reportFatal(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  if (!message) return
  fatalError.value = message
}
