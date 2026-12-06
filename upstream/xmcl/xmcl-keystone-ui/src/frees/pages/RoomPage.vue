<template>
  <FreesCraftRoomDetail
    :room-id="roomId"
    @back="router.push('/')"
    @changed="revalidate"
  />
</template>

<script lang="ts" setup>
import { useRouter } from 'vue-router'
import { useFreesCraft } from '@/composables/freesCraft'
import FreesCraftRoomDetail from './FreesCraftRoomDetail.vue'

defineProps<{ roomId: string }>()
const router = useRouter()
const { revalidate } = useFreesCraft()
</script>
