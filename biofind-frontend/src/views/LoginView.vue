<script setup lang="ts">
import { useRouter } from 'vue-router'
import BiofindBrand from '../components/BiofindBrand.vue'
import { demoSession } from '../session/demoSession'

const router = useRouter()

async function signIn() {
  if (demoSession.signIn()) {
    await router.replace({ name: 'home' })
  }
}
</script>

<template>
  <div class="login-layout">
    <div class="login-brand">
      <BiofindBrand />
      <div class="brand-intro">
        <p class="brand-title">Consulta técnica posventa</p>
        <p>Requisitos de instalación y puesta en marcha de equipos médicos.</p>
      </div>
      <div class="brand-pattern" aria-hidden="true"></div>
    </div>

    <div class="login-content">
      <section class="login-panel" aria-labelledby="login-title">
        <h1 id="login-title" tabindex="-1">Iniciar sesión</h1>
        <p>Usa tu cuenta institucional para entrar a Biofind.</p>
        <a class="primary-button" href="/login?origen=vue">Continuar al acceso institucional</a>
        <div v-if="demoSession.isAvailable" class="demo-note">
          <div id="demo-note">
            <strong>Entorno de demostración</strong>
            <p>Usa datos ficticios y se cierra al recargar la página.</p>
          </div>
          <button
            class="secondary-button demo-button"
            type="button"
            aria-describedby="demo-note"
            @click="signIn"
          >
            Entrar a la demostración
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
