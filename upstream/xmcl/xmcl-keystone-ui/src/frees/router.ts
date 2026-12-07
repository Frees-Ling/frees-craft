import { createRouter, createWebHashHistory } from 'vue-router'
import { reportFatal } from './fatal'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: () => import('./pages/HomePage.vue'), meta: { title: '首页' } },
    { path: '/room/:roomId', component: () => import('./pages/RoomPage.vue'), props: true, meta: { title: '房间' } },
    { path: '/instances', component: () => import('./pages/InstancesPage.vue'), meta: { title: '游戏库' } },
    { path: '/worlds', component: () => import('./pages/WorldsPage.vue'), meta: { title: '私人世界' } },
    { path: '/instance/:id', component: () => import('./pages/InstanceDetailPage.vue'), meta: { title: '游戏详情' } },
    { path: '/packs', component: () => import('./pages/PacksPage.vue'), meta: { title: '整合包' } },
    { path: '/sync', component: () => import('./pages/SyncPage.vue'), meta: { title: '同步与备份' } },
    { path: '/downloads', component: () => import('./pages/DownloadsPage.vue'), meta: { title: '下载中心' } },
    { path: '/storage', component: () => import('./pages/StoragePage.vue'), meta: { title: '备份与存储' } },
    { path: '/running', component: () => import('./pages/RunningGamesPage.vue'), meta: { title: '运行中的游戏' } },
    { path: '/settings/game', component: () => import('./pages/GlobalLaunchSettingsPage.vue'), meta: { title: '默认游戏设置' } },
    { path: '/accounts', component: () => import('./pages/AccountPage.vue'), meta: { title: '账户与皮肤' } },
    { path: '/java', component: () => import('./pages/JavaPage.vue'), meta: { title: 'Java 管理' } },
    { path: '/resources', component: () => import('./pages/ResourcesPage.vue'), meta: { title: '资源中心' } },
    { path: '/mods', component: () => import('./pages/ResourcesPage.vue'), meta: { title: '模组市场' } },
    { path: '/diagnostics', component: () => import('./pages/DiagnosticsPage.vue'), meta: { title: '网络诊断' } },
    { path: '/settings', component: () => import('./pages/SettingsPage.vue'), meta: { title: '设置' } },
    { path: '/:pathMatch(.*)*', component: () => import('./pages/NotFoundPage.vue'), meta: { title: '页面不存在' } },
  ],
})

router.onError((error) => {
  reportFatal(error)
})
