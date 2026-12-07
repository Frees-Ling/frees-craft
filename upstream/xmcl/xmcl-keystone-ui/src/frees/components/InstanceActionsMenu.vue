<template>
  <Teleport to="body">
    <div class="instance-menu-backdrop" @click="close" />
    <div ref="menu" class="ui-menu instance-actions-menu" role="menu" aria-label="实例操作" :style="position" @keydown="keydown">
      <button v-for="item in items" :key="item.id" role="menuitem" :class="{ danger: item.danger }" @click="select(item.id)"><FcIcon v-if="item.icon" :name="item.icon" :size="15" />{{ item.label }}</button>
    </div>
  </Teleport>
</template>
<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, type CSSProperties } from 'vue'
import FcIcon from '@/components/frees-craft/FcIcon.vue'
import { floatingMenuPosition } from '../composables/floatingMenu'
const props = defineProps<{ anchor: HTMLElement; items: { id: string; label: string; icon?: string; danger?: boolean }[] }>()
const emit = defineEmits<{ action: [id: string]; close: [] }>()
const menu = ref<HTMLElement>()
const position = ref<CSSProperties>({ left: '8px', top: '8px', maxHeight: 'calc(100vh - 16px)', maxWidth: 'calc(100vw - 16px)', visibility: 'hidden' })
function update() {
  if (!menu.value || !props.anchor.isConnected) return close()
  const p = floatingMenuPosition(props.anchor.getBoundingClientRect(), { width: menu.value.offsetWidth, height: menu.value.scrollHeight }, { width: innerWidth, height: innerHeight })
  position.value = { left: `${p.left}px`, top: `${p.top}px`, maxHeight: `${p.maxHeight}px`, maxWidth: `${p.maxWidth}px`, visibility: 'visible' }
}
function close() { emit('close'); props.anchor.focus() }
function select(id: string) { emit('action', id); emit('close') }
function keydown(event: KeyboardEvent) {
  if (event.key === 'Escape' || event.key === 'Tab') { if (event.key === 'Escape') event.preventDefault(); close(); return }
  const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End']
  if (!keys.includes(event.key) || !menu.value) return
  event.preventDefault()
  const buttons = [...menu.value.querySelectorAll('button')]
  const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (current + (event.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length
  buttons[index]?.focus()
}
function scroll(event: Event) { if (!menu.value?.contains(event.target as Node)) close() }
onMounted(async () => { await nextTick(); update(); menu.value?.querySelector('button')?.focus(); window.addEventListener('resize', update); window.addEventListener('scroll', scroll, true) })
onUnmounted(() => { window.removeEventListener('resize', update); window.removeEventListener('scroll', scroll, true) })
</script>
<style scoped>
.instance-menu-backdrop { position: fixed; inset: 0; z-index: 1200; }
.instance-actions-menu { position: fixed; z-index: 1201; width: 220px; min-width: 0; overflow-y: auto; overscroll-behavior: contain; }
.instance-actions-menu button { flex-shrink: 0; min-height: 36px; height: auto; padding: 9px 10px; }
.instance-actions-menu button.danger { margin-top: 6px; border-top: 1px solid var(--border); border-radius: 0 0 var(--radius-sm) var(--radius-sm); }
</style>
