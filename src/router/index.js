import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'Home', component: () => import('@/views/Home.vue'), meta: { title: '首页' } },
    { path: '/quality-inspection', name: 'InspectionList', component: () => import('@/views/InspectionList.vue'), meta: { title: '智能质检' } },
    { path: '/quality-inspection/:id', name: 'QualityInspection', component: () => import('@/views/QualityInspection.vue'), meta: { title: '智能质检' } },
    { path: '/quality-statistics', name: 'QualityStatistics', component: () => import('@/views/QualityStatistics.vue'), meta: { title: '质检统计' } },
    { path: '/quality-rules', name: 'QualityRules', component: () => import('@/views/QualityRules.vue'), meta: { title: '质检规则' } },
    { path: '/model-management', name: 'ModelManagement', component: () => import('@/views/ModelManagement.vue'), meta: { title: '模型管理' } },
  ],
})

export default router
