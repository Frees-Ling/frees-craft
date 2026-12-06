<template>
  <div class="fc-empty" style="margin-top: 60px">
    <img :src="empty" alt="">
    <h3>页面不存在</h3>
    <p>这个地址不属于 Frees Craft。没有回退到其他启动器界面。</p>
    <button class="fc-btn" @click="router.push('/')">返回我的世界</button>
  </div>
</template>

<script lang="ts" setup>
import { useRouter } from 'vue-router'
import empty from '@/assets/frees-craft/illustrations/empty-world.svg'

const router = useRouter()
</script>
