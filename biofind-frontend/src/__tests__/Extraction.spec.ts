import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import App from '../App.vue'
import { createBiofindRouter } from '../router'

const fetchMock = vi.fn<typeof fetch>()
const session = (token = 'csrf-de-prueba', roles = ['EDITOR']) =>
  Response.json({
    nombre: 'Cuenta ficticia',
    roles,
    csrf: { cabecera: 'X-CSRF-TOKEN', token },
  })
const signedOut = () => Response.json({ codigo: 'SESION_REQUERIDA' }, { status: 401 })
const demoPdf = () =>
  new File(['%PDF- documento ficticio'], 'prueba.pdf', { type: 'application/pdf' })
const extracted = (valor: unknown) => ({ estado: 'EXTRAIDO', valor, candidatos: [] })
const missing = (estado: string) => ({ estado, valor: null, candidatos: [] })
const rate = (valor: number, operador: '=' | '<=', condicion: string | null) => ({
  valor,
  operador,
  condicion,
  unidad: 'pruebas_por_hora',
})

function response(extraccion: Record<string, unknown>) {
  return Response.json({
    version_esquema: '2.0.0',
    uso_api_ai_id: 42,
    extraccion: {
      familia_declarada: 'quimica_clinica',
      familia_detectada: 'quimica_clinica',
      modelo_equipo: null,
      requiere_revision: true,
      tiene_faltantes: false,
      tiene_contradicciones: false,
      ...extraccion,
    },
  })
}

beforeEach(() => {
  fetchMock.mockReset().mockImplementation(async () => {
    throw new Error('Unexpected request')
  })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

async function open(path = '/extraccion') {
  const router = createBiofindRouter(createMemoryHistory())
  await router.push(path)
  const view = mount(App, { global: { plugins: [router] } })
  await flushPromises()
  return { view, router }
}

type Page = Awaited<ReturnType<typeof open>>['view']

async function selectPdf(view: Page, file: File) {
  const field = view.get('input[type="file"]')
  Object.defineProperty(field.element, 'files', {
    configurable: true,
    value: { item: () => file },
  })
  await field.trigger('change')
}

async function completeForm(view: Page, file = demoPdf()) {
  await selectPdf(view, file)
  await view.get('select').setValue('quimica_clinica')
  await view.get('input[type="checkbox"]').setValue(true)
}

describe('Extracción de documentos técnicos', () => {
  it('ofrece el acceso desde Inicio a roles autorizados y protege la ruta directa', async () => {
    fetchMock
      .mockResolvedValueOnce(session())
      .mockResolvedValueOnce(session('csrf-de-prueba', ['LECTOR']))
    const home = await open('/')
    try {
      expect(home.view.get('a[href="/extraccion"]').text()).toBe(
        'Extracción de documentos técnicos',
      )
    } finally {
      home.view.unmount()
    }
    const { view } = await open()
    try {
      expect(view.get('[role="alert"]').text()).toContain('Editor o Validador')
      expect(view.find('form').exists()).toBe(false)
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/sesion', '/api/sesion'])
    } finally {
      view.unmount()
    }
  })

  it('valida campos, tamaño y archivo vacío, y pide confirmar cada PDF', async () => {
    fetchMock.mockResolvedValueOnce(session())
    const { view } = await open()
    try {
      await view.get('form').trigger('submit')
      expect(view.find('[aria-invalid="true"][type="file"]').exists()).toBe(true)
      expect(view.text()).toContain('Selecciona la familia del equipo')
      expect(view.text()).toContain('Confirma que tienes autorización')
      await selectPdf(view, new File([], 'vacio.pdf', { type: 'application/pdf' }))
      expect(view.text()).toContain('no esté vacío')
      await selectPdf(
        view,
        new File([new Uint8Array(8_388_609)], 'grande.pdf', { type: 'application/pdf' }),
      )
      expect(view.text()).toContain('supera el límite de 8 MiB')

      await completeForm(view)
      await selectPdf(
        view,
        new File(['%PDF- reemplazo ficticio'], 'otro.pdf', { type: 'application/pdf' }),
      )
      expect(view.get<HTMLInputElement>('input[type="checkbox"]').element.checked).toBe(false)
      await view.get('form').trigger('submit')
      expect(fetchMock).toHaveBeenCalledTimes(1)
    } finally {
      view.unmount()
    }
  })

  it('envía el PDF binario una sola vez y presenta estados, alternativas y unidades como texto', async () => {
    let complete: (value: Response) => void = () => {}
    const pending = new Promise<Response>((resolve) => {
      complete = resolve
    })
    fetchMock.mockResolvedValueOnce(session()).mockReturnValueOnce(pending)
    const { view } = await open()
    const file = demoPdf()

    try {
      await completeForm(view, file)
      await view.get('form').trigger('submit')
      await view.get('form').trigger('submit')
      expect(view.get('[role="status"]').text()).toContain('procesando el PDF')
      expect(view.get('fieldset').attributes('disabled')).toBeDefined()
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(fetchMock).toHaveBeenLastCalledWith(
        '/api/tech-docs/extracciones?familia_declarada=quimica_clinica&uso_externo_autorizado=true',
        expect.objectContaining({
          method: 'POST',
          credentials: 'same-origin',
          redirect: 'manual',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/pdf',
            'X-CSRF-TOKEN': 'csrf-de-prueba',
          },
        }),
      )
      expect(fetchMock.mock.lastCall?.[1]?.body).toBe(file)

      complete(
        response({
          resultado: 'COINCIDE',
          tiene_faltantes: true,
          tiene_contradicciones: true,
          datos: {
            fabricante: extracted('<img src=x>'),
            modelo: extracted('QC-DEMO-01'),
            rendimiento_fotometrico_por_hora: extracted(rate(200, '=', null)),
            rendimiento_con_ise_por_hora: extracted(rate(300, '<=', 'ISE opcional')),
            condicion_ise: extracted('Opcional'),
            posiciones_muestra: {
              ...missing('CONTRADICTORIO'),
              candidatos: [{ valor: 40 }, { valor: 60 }],
            },
            posiciones_reactivo: extracted({ min: 20, max: 30 }),
            formatos_codigo_barras: missing('POR_CONFIRMAR'),
            requisitos_instalacion: missing('NO_DOCUMENTADO'),
          },
        }),
      )
      await flushPromises()
      expect(view.text()).toContain('Hasta 300 pruebas por hora (ISE opcional)')
      expect(view.text()).toContain('20 a 30')
      expect(view.findAll('ul[aria-label="Alternativas"] li').map((item) => item.text())).toEqual([
        '40',
        '60',
      ])
      expect(view.text()).toContain('Hay campos pendientes. Hay valores contradictorios.')
      expect(view.text()).toContain('<img src=x>')
      expect(view.find('img').exists()).toBe(false)
    } finally {
      view.unmount()
    }
  })

  it.each([
    ['DISCREPANCIA', 'hematologia', 'corresponde a otra familia'],
    ['NO_DETERMINADA', 'no_determinada', 'No se pudo identificar la familia'],
  ])(
    'muestra %s sin campos y conserva el formulario para corregir',
    async (resultado, familia_detectada, notice) => {
      fetchMock
        .mockResolvedValueOnce(session())
        .mockResolvedValueOnce(response({ resultado, familia_detectada, datos: null }))
      const { view } = await open()
      try {
        await completeForm(view)
        await view.get('form').trigger('submit')
        await flushPromises()
        expect(view.text()).toContain(notice)
        expect(view.find('.ui-review-list').exists()).toBe(false)
        expect(view.get('select').attributes('disabled')).toBeUndefined()
        expect(fetchMock).toHaveBeenCalledTimes(2)
      } finally {
        view.unmount()
      }
    },
  )

  it('renueva el CSRF tras un 403 y deja el reintento al usuario', async () => {
    fetchMock
      .mockResolvedValueOnce(session())
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(session('csrf-renovado'))
      .mockResolvedValueOnce(Response.json({ codigo: 'EXTRACCION_EN_CURSO' }, { status: 409 }))
    const { view } = await open()
    try {
      await completeForm(view)
      await view.get('form').trigger('submit')
      await flushPromises()
      expect(fetchMock.mock.calls.map(([url]) => url).slice(-1)).toEqual(['/api/sesion'])
      expect(view.text()).toContain('Se actualizó tu sesión')
      expect(fetchMock).toHaveBeenCalledTimes(3)

      await view.get('form').trigger('submit')
      await flushPromises()
      expect(new Headers(fetchMock.mock.lastCall?.[1]?.headers).get('X-CSRF-TOKEN')).toBe(
        'csrf-renovado',
      )
      expect(view.text()).toContain('ya tiene una extracción en curso')
    } finally {
      view.unmount()
    }
  })

  it('lleva a Acceso cuando Spring confirma que la sesión terminó', async () => {
    fetchMock
      .mockResolvedValueOnce(session())
      .mockResolvedValueOnce(new Response(null, { status: 302 }))
      .mockResolvedValueOnce(signedOut())
    const { view, router } = await open()
    try {
      await completeForm(view)
      await view.get('form').trigger('submit')
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('access')
      expect(view.text()).not.toContain('prueba.pdf')
      expect(fetchMock).toHaveBeenCalledTimes(3)
    } finally {
      view.unmount()
    }
  })

  it('respeta Retry-After y vuelve a habilitar el botón sin reenviar', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    fetchMock
      .mockResolvedValueOnce(session())
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '2' } }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
    const { view } = await open()
    try {
      await completeForm(view)
      await view.get('form').trigger('submit')
      await flushPromises()
      const button = view.get('button[type="submit"]')
      expect(button.text()).toContain('Reintentar en 2 s')
      expect(button.attributes('disabled')).toBeDefined()
      await view.get('form').trigger('submit')
      expect(fetchMock).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(2000)
      expect(button.attributes('disabled')).toBeUndefined()
      expect(fetchMock).toHaveBeenCalledTimes(2)
      await view.get('form').trigger('submit')
      await flushPromises()
      expect(view.text()).toContain('demasiadas solicitudes')
      expect(button.attributes('disabled')).toBeUndefined()
    } finally {
      view.unmount()
    }
  })

  it('conserva el formulario cuando falla la red y permite una acción manual', async () => {
    fetchMock.mockResolvedValueOnce(session()).mockRejectedValueOnce(new TypeError('offline'))
    const { view } = await open()
    try {
      await completeForm(view)
      await view.get('form').trigger('submit')
      await flushPromises()
      expect(view.text()).toContain('No pudimos confirmar el resultado')
      expect(view.text()).toContain('prueba.pdf')
      expect(view.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally {
      view.unmount()
    }
  })
})
