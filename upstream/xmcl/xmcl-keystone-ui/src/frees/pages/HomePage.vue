<template>
  <FreesCraftHome
    :rooms="rooms"
    :identity="identity"
    :invalid-rooms="invalidRooms"
    @create="showCreate = true"
    @join="showJoin = true"
    @open="openRoom"
    @diagnostics="router.push('/diagnostics')"
  />
  <FreesCraftCreateDialog v-if="showCreate" @close="showCreate = false" @created="onCreated" />
  <FreesCraftJoinDialog v-if="showJoin" @close="showJoin = false" @joined="onJoined" />
</template>

<script lang="ts" setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import type { FreesCraftJoinResult, FreesCraftRoomSummary } from '@xmcl/runtime-api'
import { useFreesCraft } from '@/composables/freesCraft'
import FreesCraftHome from './FreesCraftHome.vue'
import FreesCraftCreateDialog from './FreesCraftCreateDialog.vue'
import FreesCraftJoinDialog from './FreesCraftJoinDialog.vue'

const router = useRouter()
const { identity, rooms, invalidRooms, revalidate } = useFreesCraft()
const showCreate = ref(false)
const showJoin = ref(false)

const openRoom = (roomId: string) => router.push(`/room/${roomId}`)

function onCreated(room: FreesCraftRoomSummary) {
  showCreate.value = false
  void revalidate()
  void router.push(`/room/${room.roomId}`)
}

function onJoined(result: FreesCraftJoinResult) {
  showJoin.value = false
  void revalidate()
  void router.push(`/room/${result.room.roomId}`)
}
</script>
