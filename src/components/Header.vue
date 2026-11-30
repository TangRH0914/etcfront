<script setup>
import Icon from './Icon.vue'

defineProps({
  pageTitle: { type: String, required: true },
})

const emit = defineEmits(['menu'])
</script>

<template>
  <header class="app-header">
    <button class="mobile-menu" aria-label="打开菜单" @click="emit('menu')"><Icon name="menu" :size="22" /></button>
    <div class="system-title">云南高速 ETC 智能质检系统</div>
    <div class="header-page-title"><span>当前模块</span><strong>{{ pageTitle }}</strong></div>
    <div class="header-actions"><button class="header-icon" aria-label="通知"><Icon name="bell" :size="18" /><i /></button><div class="header-divider" /><button class="profile-button" aria-label="当前用户"><Icon name="user" :size="16" /></button></div>
  </header>
</template>
