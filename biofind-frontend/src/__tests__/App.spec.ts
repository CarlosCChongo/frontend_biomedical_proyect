import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import App from '../App.vue'
import { createBiofindRouter } from '../router'
import { demoSession } from '../session/demoSession'

const sessionFetch = vi.fn<typeof fetch>()

beforeEach(() => {
  demoSession.signOut()
  sessionFetch
    .mockReset()
    .mockImplementation(async () => Response.json({ codigo: 'SESION_REQUERIDA' }, { status: 401 }))
  vi.stubGlobal('fetch', sessionFetch)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

async function mountAt(path: string) {
  const router = createBiofindRouter(createMemoryHistory())
  await router.push(path)
  const view = mount(App, { attachTo: document.body, global: { plugins: [router] } })
  await flushPromises()
  return { view, router }
}

function institutionalSession(token: string) {
  return Response.json({
    nombre: 'Validador de prueba',
    roles: ['VALIDADOR'],
    csrf: { cabecera: 'X-CSRF-TOKEN', token },
  })
}

describe('Acceso a Biofind', () => {
  it('redirige desde Inicio a Acceso y delega el login a Spring', async () => {
    const { view, router } = await mountAt('/')

    try {
      expect(router.currentRoute.value.path).toBe('/acceso')
      expect(view.get('h1').text()).toBe('Iniciar sesión')
      expect(view.get('a').attributes('href')).toBe('/login?origen=vue')
      expect(router.hasRoute('login')).toBe(false)
      expect(view.find('input').exists()).toBe(false)
      expect(sessionFetch).toHaveBeenCalledWith(
        '/api/sesion',
        expect.objectContaining({
          credentials: 'same-origin',
          redirect: 'error',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        }),
      )
    } finally {
      view.unmount()
    }
  })

  it('entra y sale con destinos internos fijos, mueve el foco y limpia la sesión', async () => {
    const { view, router } = await mountAt('/acceso?next=https://example.invalid')

    try {
      await view.get('button').trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.fullPath).toBe('/')
      expect(view.get('h1').text()).toBe('Inicio')
      expect(document.activeElement).toBe(view.get('h1').element)
      expect(sessionFetch).not.toHaveBeenCalled()

      await router.push('/acceso')
      expect(router.currentRoute.value.path).toBe('/')

      await view.get('button').trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.path).toBe('/acceso')
      expect(document.activeElement).toBe(view.get('h1').element)

      await router.push('/')
      await flushPromises()
      expect(router.currentRoute.value.path).toBe('/acceso')
    } finally {
      view.unmount()
    }
  })

  it('mantiene el estado de la sesión solo en memoria', () => {
    const localBefore = Object.entries(localStorage)
    const sessionBefore = Object.entries(sessionStorage)
    const cookiesBefore = document.cookie

    expect(demoSession.signIn()).toBe(true)
    expect(demoSession.isActive.value).toBe(true)
    expect(Object.entries(localStorage)).toEqual(localBefore)
    expect(Object.entries(sessionStorage)).toEqual(sessionBefore)
    expect(document.cookie).toBe(cookiesBefore)

    demoSession.signOut()
    expect(demoSession.isActive.value).toBe(false)
  })

  it('impide iniciar sesión demo cuando el entorno no es de desarrollo', async () => {
    vi.stubEnv('DEV', false)
    vi.resetModules()
    const { demoSession: productionSession } = await import('../session/demoSession')

    expect(productionSession.isAvailable).toBe(false)
    expect(productionSession.signIn()).toBe(false)
    expect(productionSession.isActive.value).toBe(false)
  })
})

describe('Sesión institucional', () => {
  it('consulta al abrir y volver a cargar Inicio, y cierra con el token vigente', async () => {
    sessionFetch
      .mockResolvedValueOnce(institutionalSession('token-inicial-de-prueba'))
      .mockResolvedValueOnce(institutionalSession('token-de-recarga-de-prueba'))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))

    const initial = await mountAt('/')
    try {
      expect(initial.view.get('.session-panel').text()).toContain('Validador de prueba')
    } finally {
      initial.view.unmount()
    }

    const { view, router } = await mountAt('/')
    try {
      expect(view.get('.session-panel').text()).toContain('VALIDADOR')
      expect(view.text()).not.toContain('token-de-recarga-de-prueba')
      await view.get('button').trigger('click')
      await flushPromises()

      expect(sessionFetch).toHaveBeenNthCalledWith(
        3,
        '/logout',
        expect.objectContaining({
          method: 'POST',
          credentials: 'same-origin',
          redirect: 'error',
          headers: { Accept: 'application/json', 'X-CSRF-TOKEN': 'token-de-recarga-de-prueba' },
        }),
      )
      expect(router.currentRoute.value.path).toBe('/acceso')
      expect(view.find('.session-panel').exists()).toBe(false)

      await router.push('/')
      await flushPromises()
      expect(router.currentRoute.value.path).toBe('/acceso')
    } finally {
      view.unmount()
    }
  })

  it('vuelve a consultar ante un 403 y solo reintenta el cierre bajo solicitud del usuario', async () => {
    sessionFetch
      .mockResolvedValueOnce(institutionalSession('token-anterior-de-prueba'))
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(institutionalSession('token-nuevo-de-prueba'))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))

    const { view, router } = await mountAt('/')
    try {
      await view.get('button').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.path).toBe('/')
      expect(view.get('[role="alert"]').text()).toContain('Tu sesión sigue activa')
      expect(sessionFetch).toHaveBeenCalledTimes(3)
      expect(sessionFetch).toHaveBeenNthCalledWith(3, '/api/sesion', expect.any(Object))

      await view.get('button').trigger('click')
      await flushPromises()
      expect(sessionFetch).toHaveBeenNthCalledWith(
        4,
        '/logout',
        expect.objectContaining({
          headers: { Accept: 'application/json', 'X-CSRF-TOKEN': 'token-nuevo-de-prueba' },
        }),
      )
      expect(router.currentRoute.value.path).toBe('/acceso')
    } finally {
      view.unmount()
    }
  })

  it('muestra un error verificable si la consulta entrega HTML y permite reintentar', async () => {
    sessionFetch
      .mockResolvedValueOnce(new Response('<h1>Login</h1>', { status: 200 }))
      .mockResolvedValueOnce(institutionalSession('token-de-prueba'))

    const { view, router } = await mountAt('/')
    try {
      expect(router.currentRoute.value.path).toBe('/')
      expect(view.get('[role="alert"]').text()).toContain('No pudimos verificar')
      expect(view.text()).not.toContain('Cerrar sesión')

      await view.get('button').trigger('click')
      await flushPromises()
      expect(view.get('.session-panel').text()).toContain('Validador de prueba')
    } finally {
      view.unmount()
    }
  })
})
