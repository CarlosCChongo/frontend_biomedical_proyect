<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import AppButton from '../components/ui/AppButton.vue'
import NavigationBar from '../components/ui/NavigationBar.vue'
import PageLayout from '../components/ui/PageLayout.vue'
import { canExtract } from '../features/extraction/review'
import { workspaceNavigation } from '../router/workspaceNavigation'
import { demoSession } from '../session/demoSession'
import {
  closeInstitutionalSession,
  readInstitutionalSession,
  type InstitutionalSession,
} from '../session/institutionalSession'

type SessionState =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'active'; session: InstitutionalSession; logoutFailed: boolean }

const isDemo = demoSession.isActive
const router = useRouter()
const sessionState = shallowRef<SessionState>({ kind: 'loading' })
const isSigningOut = ref(false)
const requests = new AbortController()

onMounted(() => {
  if (!isDemo.value) {
    void refreshSession()
  }
})

onBeforeUnmount(() => requests.abort())

async function refreshSession(logoutFailed = false) {
  sessionState.value = { kind: 'loading' }
  try {
    const session = await readInstitutionalSession(requests.signal)
    if (requests.signal.aborted) {
      return
    }

    if (session === null) {
      await router.replace({ name: 'access' })
      return
    }

    sessionState.value = { kind: 'active', session, logoutFailed }
  } catch {
    if (!requests.signal.aborted) {
      sessionState.value = { kind: 'unavailable' }
    }
  }
}

async function signOut() {
  if (isDemo.value) {
    demoSession.signOut()
    await router.replace({ name: 'access' })
    return
  }

  if (sessionState.value.kind !== 'active' || isSigningOut.value) {
    return
  }

  isSigningOut.value = true
  try {
    await closeInstitutionalSession(sessionState.value.session.csrf, requests.signal)
    if (!requests.signal.aborted) {
      sessionState.value = { kind: 'loading' }
      await router.replace({ name: 'access' })
    }
  } catch {
    if (!requests.signal.aborted) {
      await refreshSession(true)
    }
  } finally {
    isSigningOut.value = false
  }
}
</script>

<template>
  <PageLayout title="Inicio" description="Consulta técnica posventa de equipos médicos.">
    <template #navigation>
      <NavigationBar
        :items="
          workspaceNavigation(
            sessionState.kind === 'active' && canExtract(sessionState.session.roles),
          )
        "
      />
    </template>
    <template #actions>
      <AppButton
        v-if="isDemo || sessionState.kind === 'active'"
        :disabled="isSigningOut"
        @click="signOut"
      >
        {{ isSigningOut ? 'Cerrando sesión…' : 'Cerrar sesión' }}
      </AppButton>
    </template>

    <section v-if="isDemo" class="session-panel" aria-labelledby="session-title">
      <h2 id="session-title">Sesión de demostración</h2>
      <dl>
        <div>
          <dt>Cuenta</dt>
          <dd>Usuario de demostración</dd>
        </div>
        <div>
          <dt>Estado</dt>
          <dd>Sesión activa</dd>
        </div>
      </dl>
    </section>
    <section
      v-else-if="sessionState.kind === 'active'"
      class="session-panel"
      aria-labelledby="session-title"
    >
      <h2 id="session-title">Sesión institucional</h2>
      <dl>
        <div>
          <dt>Cuenta</dt>
          <dd>{{ sessionState.session.nombre }}</dd>
        </div>
        <div>
          <dt>Roles</dt>
          <dd>{{ sessionState.session.roles.join(', ') || 'Sin roles asignados' }}</dd>
        </div>
      </dl>
      <p v-if="sessionState.logoutFailed" class="session-feedback" role="alert">
        Tu sesión sigue activa. Intenta cerrarla de nuevo.
      </p>
    </section>
    <div v-else class="session-panel">
      <p v-if="sessionState.kind === 'loading'" role="status">Consultando tu sesión…</p>
      <template v-else>
        <p role="alert">No pudimos verificar tu sesión con el servidor.</p>
        <div class="session-actions session-feedback">
          <button class="secondary-button" type="button" @click="refreshSession()">
            Volver a consultar
          </button>
          <RouterLink :to="{ name: 'access' }">Ir al acceso</RouterLink>
        </div>
      </template>
    </div>
  </PageLayout>
</template>
