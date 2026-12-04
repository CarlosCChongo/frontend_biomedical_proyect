import { webcrypto } from 'node:crypto'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import App from '../App.vue'
import { createBiofindRouter } from '../router'
import hematologyExample from './fixtures/extraccion-hematologia-v3.json?raw'
import bc5150Example from './fixtures/revision-extraccion-bc-5150.json?raw'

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

function response(extraccion: Record<string, unknown>, version = '2.0.0') {
  return Response.json({
    version_esquema: version,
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
  vi.stubGlobal('crypto', webcrypto)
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
  await vi.waitFor(() => {
    expect(view.get('button[type="submit"]').text()).not.toBe('Verificando PDF…')
  })
}

async function completeForm(view: Page, file = demoPdf()) {
  await selectPdf(view, file)
  await view.get('select').setValue('quimica_clinica')
  await view.get('input[type="checkbox"]').setValue(true)
}

describe('Extracción de documentos técnicos', () => {
  it('permite navegar entre Inicio y Extracción y mantiene la restricción por rol', async () => {
    fetchMock
      .mockResolvedValueOnce(session())
      .mockResolvedValueOnce(session())
      .mockResolvedValueOnce(session())
      .mockResolvedValueOnce(session('csrf-de-prueba', ['LECTOR']))
    const { view: workspace, router } = await open('/')
    try {
      expect(workspace.get('nav [aria-current="page"]').text()).toBe('Inicio')
      await workspace.get('nav a[href="/extraccion"]').trigger('click')

      await vi.waitFor(() => {
        expect(router.currentRoute.value.path).toBe('/extraccion')
        expect(workspace.get('nav [aria-current="page"]').text()).toBe('Extracción')
        expect(workspace.find('form').exists()).toBe(true)
      })

      await workspace.get('nav a[href="/"]').trigger('click')
      await vi.waitFor(() => {
        expect(router.currentRoute.value.path).toBe('/')
        expect(workspace.get('nav [aria-current="page"]').text()).toBe('Inicio')
        expect(workspace.find('nav a[href="/extraccion"]').exists()).toBe(true)
      })
    } finally {
      workspace.unmount()
    }
    const { view } = await open()
    try {
      expect(view.get('[role="alert"]').text()).toContain('Editor o Validador')
      expect(view.find('nav a[href="/extraccion"]').exists()).toBe(false)
      expect(view.find('form').exists()).toBe(false)
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(Array(4).fill('/api/sesion'))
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
    ['2.0.0', 'DISCREPANCIA', 'hematologia', 'corresponde a otra familia'],
    ['2.0.0', 'NO_DETERMINADA', 'no_determinada', 'No se pudo identificar la familia'],
    ['4.0.0', 'DISCREPANCIA', 'hematologia', 'corresponde a otra familia'],
    ['4.0.0', 'NO_DETERMINADA', 'no_determinada', 'No se pudo identificar la familia'],
  ])(
    'muestra el resultado %s %s sin campos técnicos',
    async (version, resultado, familia_detectada, notice) => {
      fetchMock
        .mockResolvedValueOnce(session())
        .mockResolvedValueOnce(response({ resultado, familia_detectada, datos: null }, version))
      const { view } = await open()
      try {
        await completeForm(view)
        await view.get('form').trigger('submit')
        await flushPromises()
        expect(view.text()).toContain(notice)
        expect(view.text()).toContain(version)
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

  it('muestra el ejemplo v3, copia el JSON original y bloquea el PDF tras un 200', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    fetchMock
      .mockResolvedValueOnce(session())
      .mockResolvedValueOnce(
        new Response(hematologyExample, {
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(session())
      .mockResolvedValueOnce(session())
    const { view, router } = await open()

    try {
      const file = demoPdf()
      await completeForm(view, file)
      await view.get('select').setValue('hematologia')
      await view.get('form').trigger('submit')
      await flushPromises()

      expect(view.text()).toContain('3.0.0')
      expect(view.text()).toContain('Prediluido · 20 µL')
      expect(view.text()).toContain('Sangre completa · 9 µL')
      expect(view.text()).toContain('Impedancia · WBC, RBC, PLT')
      expect(view.text()).toContain('HL7 · LAN')
      expect(view.text()).toContain('Bidireccional')
      expect(view.text()).toContain('Puerto USB')
      expect(view.text()).toContain('Lector de código de barras')

      const copyButton = view.findAll('button').find((button) => button.text() === 'Copiar JSON')
      expect(copyButton).toBeDefined()
      await copyButton?.trigger('click')
      await flushPromises()
      expect(writeText).toHaveBeenCalledWith(hematologyExample)
      expect(view.text()).toContain('JSON copiado al portapapeles')

      const submit = () => view.get('button[type="submit"]')
      expect(submit().text()).toBe('PDF procesado')
      expect(submit().attributes('disabled')).toBeDefined()
      await view.get('select').setValue('inmunologia')
      await view.get('form').trigger('submit')
      expect(fetchMock).toHaveBeenCalledTimes(2)

      await router.push('/')
      await flushPromises()
      await router.push('/extraccion')
      await flushPromises()
      await completeForm(view, new File([file], 'copia.pdf', { type: file.type, lastModified: 1 }))
      expect(submit().attributes('disabled')).toBeDefined()
      await view.get('form').trigger('submit')
      expect(
        fetchMock.mock.calls.filter(([url]) => String(url).includes('/extracciones')),
      ).toHaveLength(1)

      await completeForm(view, new File(['%PDF- otro contenido'], file.name, { type: file.type }))
      expect(submit().attributes('disabled')).toBeUndefined()
    } finally {
      view.unmount()
    }
  })

  it('bloquea el PDF tras un 200 aunque no pueda mostrar el esquema recibido', async () => {
    const original = '{ "version_esquema": "4.0.0", "id_adicional": 9007199254740993 }'
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    fetchMock
      .mockResolvedValueOnce(session())
      .mockResolvedValueOnce(
        new Response(original, { headers: { 'Content-Type': 'application/json' } }),
      )
    const { view } = await open()
    try {
      await completeForm(view)
      await view.get('form').trigger('submit')
      await flushPromises()

      expect(view.text()).toContain('no pudimos mostrar el resultado')
      expect(view.get('button[type="submit"]').attributes('disabled')).toBeDefined()
      await view.get('.ui-panel-heading button').trigger('click')
      await flushPromises()
      expect(writeText).toHaveBeenCalledWith(original)
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally {
      view.unmount()
    }
  })

  it('muestra y permite copiar la respuesta agrupada del BC-5150', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    fetchMock
      .mockResolvedValueOnce(session())
      .mockResolvedValueOnce(
        new Response(bc5150Example, { headers: { 'Content-Type': 'application/json' } }),
      )
    const { view } = await open()

    try {
      await completeForm(view)
      await view.get('select').setValue('hematologia')
      await view.get('form').trigger('submit')
      await flushPromises()

      expect(view.text()).toContain('4.0.0')
      expect(view.text()).toContain('Hay campos pendientes.')
      expect(view.findAll('.ui-review-section > h3').map((heading) => heading.text())).toEqual([
        'Instalación',
        'Información del equipo',
        'Adicionales',
      ])
      const [installation, equipment, additional] = view.findAll('.ui-review-section')
      for (const value of ['10–30 °C', '20–85 %', '70–106 kPa', '100–240 V', '50 / 60 Hz']) {
        expect(installation?.text()).toContain(value)
      }
      expect(installation?.get('.ui-review-field').text()).toContain('DimensionesNo documentado')
      expect(equipment?.text()).toContain('Sangre completa capilar · 15 µL')
      const extras = equipment
        ?.findAll('.ui-review-group')
        .find((group) => group.get('h4').text() === 'Extras')
      expect(extras?.text()).toContain('Puerto LAN')
      expect(extras?.text()).toContain('Teclado')
      expect(additional?.text()).toContain('Equipos integrablesPor confirmar')
      expect(view.get('button[type="submit"]').attributes('disabled')).toBeDefined()
      await view.get('.ui-panel-heading button').trigger('click')
      await flushPromises()
      expect(writeText).toHaveBeenCalledWith(bc5150Example)
    } finally {
      view.unmount()
    }
  })
})
