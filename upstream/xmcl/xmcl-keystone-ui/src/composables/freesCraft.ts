import { computed } from 'vue'
import { FreesCraftServiceKey, FreesCraftState } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'

export function useFreesCraft() {
  const service = useService(FreesCraftServiceKey)
  const { state, error, revalidate, isValidating } = useState(
    () => service.getFreesCraftState(),
    FreesCraftState,
  )
  const identity = computed(() => state.value?.identity ?? null)
  const rooms = computed(() => state.value?.rooms ?? [])
  const invalidRooms = computed(() => state.value?.invalidRooms ?? [])
  const initialized = computed(() => state.value?.initialized ?? false)
  return { service, state, identity, rooms, invalidRooms, initialized, error, revalidate, isValidating }
}
