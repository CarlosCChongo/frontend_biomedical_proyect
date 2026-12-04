import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ReviewFieldList from '../components/ui/ReviewFieldList.vue'
import ReviewSections from '../components/ui/ReviewSections.vue'
import { readExtractionReview } from '../features/extraction/review'
import bc5150 from './fixtures/revision-extraccion-bc-5150.json'

const extracted = (valor: unknown) => ({ estado: 'EXTRAIDO', valor, candidatos: [] })
const undocumented = { estado: 'NO_DOCUMENTADO', valor: null, candidatos: [] }

const original = {
  fabricante: extracted('Fabricante ficticio'),
  modelo: extracted('HEM-DEMO'),
  rendimiento_pruebas: undocumented,
  modos_muestra: extracted('Sangre completa y prediluido'),
  diferencial: undocumented,
  capacidad_cargador: undocumented,
  requisitos_instalacion: undocumented,
}

function payload(version_esquema: string, datos: Record<string, unknown>) {
  return {
    version_esquema,
    uso_api_ai_id: 52,
    extraccion: {
      resultado: 'COINCIDE',
      familia_declarada: 'hematologia',
      familia_detectada: 'hematologia',
      modelo_equipo: 'HEM-DEMO',
      datos,
      tiene_faltantes: true,
      tiene_contradicciones: false,
      requiere_revision: true,
    },
  }
}

describe('detalle de extracción de Hematología', () => {
  it('renderiza volúmenes, métodos, comunicación y periféricos con el contrato 3.0.0', () => {
    const review = readExtractionReview(
      payload('3.0.0', {
        ...original,
        volumen_muestra_por_modo: extracted([
          { modo: 'Prediluido', estado: 'EXTRAIDO', valor: 20, unidad: 'µL' },
          { modo: 'Sangre completa', estado: 'EXTRAIDO', valor: 9, unidad: 'µL' },
          { modo: 'Modo de prueba', estado: 'POR_CONFIRMAR', valor: 11, unidad: null },
        ]),
        metodos_medicion: extracted([{ metodo: 'Impedancia', parametros: ['WBC', 'RBC', 'PLT'] }]),
        protocolos_comunicacion: extracted([{ protocolo: 'HL7', interfaz: 'LAN' }]),
        integracion_lis: extracted('BIDIRECCIONAL'),
        puerto_lan: extracted('INCLUIDO'),
        puerto_usb: extracted('INCLUIDO'),
        wifi: extracted('SOPORTADO'),
        teclado: undocumented,
        lector_codigo_barras: extracted('OPCIONAL'),
      }),
      'hematologia',
    )
    expect(review.sections.map(({ title }) => title)).toEqual([undefined])
    const screen = mount(ReviewFieldList, { props: { fields: review.sections[0]?.fields ?? [] } })
    expect(screen.findAll('li').map((item) => item.text())).toEqual([
      'Prediluido · 20 µL',
      'Sangre completa · 9 µL',
      'Modo de prueba · 11 (unidad por confirmar)',
      'Impedancia · WBC, RBC, PLT',
      'HL7 · LAN',
    ])
    expect(screen.text()).toContain('Bidireccional')
    expect(screen.text()).toContain('Opcional')
  })

  it('conserva la lectura del volumen único de una extracción 2.0.0', () => {
    const review = readExtractionReview(
      payload('2.0.0', { ...original, volumen_muestra_ul: extracted(20) }),
      'hematologia',
    )
    expect(
      review.sections[0]?.fields.find((field) => field.label === 'Volumen de muestra')?.value,
    ).toBe('20 µL')
  })

  it('formatea dimensiones, frecuencia única, rangos fijos y alternativas del contrato 4.0.0', () => {
    const { datos } = bc5150.extraccion
    const review = readExtractionReview(
      payload('4.0.0', {
        ...datos,
        instalacion: {
          dimensiones: extracted({ ancho: 310, alto: 450, profundidad: 580, unidad: 'mm' }),
          entorno_funcionamiento: {
            ...datos.instalacion.entorno_funcionamiento,
            temperatura: extracted({ min: -5, max: -5, unidad: '°C' }),
          },
          requisitos_electricos: {
            frecuencia: extracted({ valores: [60], unidad: 'Hz' }),
            tension: {
              estado: 'CONTRADICTORIO',
              valor: null,
              candidatos: [
                { valor: { min: 110, max: 120, unidad: 'V' } },
                { valor: { min: 220, max: 220, unidad: 'V' } },
              ],
            },
          },
        },
        adicionales: {
          equipos_integrables: extracted([
            { nombre: 'Impresora', funcion: 'Impresión de informes' },
            { nombre: 'Terminal', funcion: null },
          ]),
        },
      }),
      'hematologia',
    )
    const screen = mount(ReviewSections, { props: { sections: review.sections } })

    expect(screen.text()).toContain('310 × 450 × 580 mm')
    expect(screen.text()).toContain('-5 °C')
    expect(screen.text()).toContain('60 Hz')
    expect(screen.findAll('[aria-label="Alternativas"] li').map((item) => item.text())).toEqual([
      '110–120 V',
      '220 V',
    ])
    const additional = screen.findAll('.ui-review-section')[2]
    expect(additional?.findAll('li').map((item) => item.text())).toEqual([
      'Impresora · Impresión de informes',
      'Terminal',
    ])
  })
})
