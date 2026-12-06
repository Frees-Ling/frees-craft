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
  const session = computed(() => state.value ? {
    status: state.value.sessionStatus,
    roomId: state.value.sessionRoomId,
    role: state.value.sessionRole,
    remoteDeviceId: state.value.sessionRemoteDeviceId,
    remoteGameName: state.value.sessionRemoteGameName,
    provisional: state.value.sessionProvisional,
    error: state.value.sessionError,
    updatedAt: state.value.sessionUpdatedAt,
    joinPort: state.value.sessionJoinPort,
    joinMotd: state.value.sessionJoinMotd,
  } : null)
  return { service, state, identity, rooms, invalidRooms, initialized, session, error, revalidate, isValidating }
}
