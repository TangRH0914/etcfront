<script setup>
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Footer from './components/Footer.vue'
import Header from './components/Header.vue'
import Sidebar from './components/Sidebar.vue'

const route = useRoute()
const router = useRouter()
const collapsed = ref(false)
const mobileNav = ref(false)
const pageTitle = computed(() => route.meta.title || '智能质检')

function navigate(path) {
  router.push(path)
  mobileNav.value = false
}
</script>

<template>
  <div class="app-shell" :class="{ 'sidebar-collapsed': collapsed }">
    <Sidebar :active-path="route.path" :collapsed="collapsed" @navigate="navigate" @toggle="collapsed = !collapsed" />
    <div class="app-main">
      <Header :page-title="pageTitle" @menu="mobileNav = true" />
      <div v-if="mobileNav" class="mobile-nav-overlay" @click="mobileNav = false"><div class="mobile-nav" @click.stop><Sidebar :active-path="route.path" :collapsed="false" @navigate="navigate" @toggle="mobileNav = false" /></div></div>
      <main class="page-content"><router-view /></main>
      <Footer />
    </div>
  </div>
</template>
