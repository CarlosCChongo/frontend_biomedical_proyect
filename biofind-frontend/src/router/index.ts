import { createRouter, type RouterHistory } from 'vue-router'
import { demoSession } from '../session/demoSession'
import HomeView from '../views/HomeView.vue'
import LoginView from '../views/LoginView.vue'

export function createBiofindRouter(history: RouterHistory) {
  const router = createRouter({
    history,
    routes: [
      { path: '/acceso', name: 'access', component: LoginView, meta: { title: 'Iniciar sesión' } },
      { path: '/', name: 'home', component: HomeView, meta: { title: 'Inicio' } },
      {
        path: '/extraccion',
        name: 'extraction',
        component: () => import('../views/ExtractionView.vue'),
        meta: { title: 'Extracción de documentos técnicos' },
      },
    ],
  })

  router.beforeEach((to) => {
    if (to.name === 'access' && demoSession.isActive.value) {
      return { name: 'home', replace: true }
    }
  })

  return router
}
