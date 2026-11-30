<script setup>
import Icon from './Icon.vue'

const props = defineProps({
  activePath: { type: String, required: true },
  collapsed: { type: Boolean, default: false },
})

const emit = defineEmits(['navigate', 'toggle'])

function isActive(path) {
  if (path === '/') return props.activePath === '/'
  return props.activePath === path || props.activePath.startsWith(`${path}/`)
}

const navItems = [
  { label: '首页', path: '/', icon: 'grid' },
  { label: '智能质检', path: '/quality-inspection', icon: 'search' },
  { label: '质检统计', path: '/quality-statistics', icon: 'bar-chart' },
  { label: '质检规则', path: '/quality-rules', icon: 'clipboard' },
  { label: '模型管理', path: '/model-management', icon: 'settings' },
]
</script>

<template>
  <aside class="sidebar" :class="{ 'is-collapsed': collapsed }">
    <div class="brand">
      <div class="brand-mark">云</div>
      <div v-if="!collapsed" class="brand-copy"><strong>云南高速</strong><span>ETC 智能质检系统</span></div>
    </div>
    <div v-if="!collapsed" class="sidebar-section-label">系统功能</div>
    <nav class="nav-list" aria-label="系统功能导航">
      <button v-for="item in navItems" :key="item.path" class="nav-row" :class="{ 'is-active': isActive(item.path) }" :title="collapsed ? item.label : undefined" @click="emit('navigate', item.path)">
        <Icon :name="item.icon" :size="18" />
        <span v-if="!collapsed">{{ item.label }}</span>
      </button>
    </nav>
    <div v-if="!collapsed" class="sidebar-bottom"><div class="sidebar-status"><i />系统运行中</div><div class="sidebar-caption">云南高速 ETC 智能质检</div></div>
    <button class="sidebar-toggle" :aria-label="collapsed ? '展开菜单' : '收起菜单'" @click="emit('toggle')"><Icon name="chevron-right" :size="17" /></button>
  </aside>
</template>
