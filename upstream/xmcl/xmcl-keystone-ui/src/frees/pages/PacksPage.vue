<template>
  <FreesCraftStoragePage kind="packs" :rooms="rooms" @open-room="open" />
</template>

<script lang="ts" setup>
import { useRouter } from 'vue-router'
import { useFreesCraft } from '@/composables/freesCraft'
import FreesCraftStoragePage from './FreesCraftStoragePage.vue'

const router = useRouter()
const { rooms } = useFreesCraft()
const open = (roomId: string) => router.push(`/room/${roomId}`)
</script>
