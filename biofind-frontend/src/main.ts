import { createApp } from 'vue'
import { createWebHistory } from 'vue-router'
import App from './App.vue'
import { createBiofindRouter } from './router'
import './style.css'

const app = createApp(App)

app.use(createBiofindRouter(createWebHistory(import.meta.env.BASE_URL)))

app.mount('#app')
