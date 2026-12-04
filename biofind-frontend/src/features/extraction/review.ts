import type { ReviewField, ReviewSection } from '../../components/ui/reviewTypes'
import { isRecord } from '../../http/json'

export const familyLabels = {
  quimica_clinica: 'Química clínica',
  hematologia: 'Hematología',
  inmunologia: 'Inmunología',
}

export type Family = keyof typeof familyLabels

export function isFamily(value: unknown): value is Family {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(familyLabels, value)
}

export function canExtract(roles: readonly string[]): boolean {
  return roles.includes('EDITOR') || roles.includes('VALIDADOR')
}

const rangeUnits = { temperature: '°C', humidity: '%', pressure: 'kPa', voltage: 'V' } as const
type RangeUnit = (typeof rangeUnits)[keyof typeof rangeUnits]

type FieldFormat =
  | 'text'
  | 'rate'
  | 'capacity'
  | 'integer'
  | 'microliters'
  | 'list'
  | 'volumesByMode'
  | 'methods'
  | 'protocols'
  | 'lis'
  | 'component'
  | 'dimensions'
  | 'frequency'
  | 'equipment'
  | keyof typeof rangeUnits
type FieldDefinition = readonly [name: string, label: string, format: FieldFormat]

const commonFields: FieldDefinition[] = [
  ['fabricante', 'Fabricante', 'text'],
  ['modelo', 'Modelo', 'text'],
]
const samplePositions: FieldDefinition = ['posiciones_muestra', 'Posiciones de muestra', 'capacity']
const reagentPositions: FieldDefinition = [
  'posiciones_reactivo',
  'Posiciones de reactivo',
  'capacity',
]
const testRate: FieldDefinition = ['rendimiento_pruebas', 'Rendimiento de pruebas', 'rate']
const installation: FieldDefinition = [
  'requisitos_instalacion',
  'Requisitos de instalación',
  'text',
]

const fieldsByFamily: Record<Family, FieldDefinition[]> = {
  quimica_clinica: [
    ['rendimiento_fotometrico_por_hora', 'Rendimiento fotométrico', 'rate'],
    ['rendimiento_con_ise_por_hora', 'Rendimiento con ISE', 'rate'],
    ['condicion_ise', 'Condición de ISE', 'text'],
    samplePositions,
    reagentPositions,
    ['formatos_codigo_barras', 'Formatos de código de barras', 'list'],
  ],
  hematologia: [
    testRate,
    ['modos_muestra', 'Modos de muestra', 'text'],
    ['diferencial', 'Diferencial', 'text'],
    ['capacidad_cargador', 'Capacidad del cargador', 'integer'],
    ['volumen_muestra_ul', 'Volumen de muestra', 'microliters'],
  ],
  inmunologia: [
    testRate,
    ['metodo_deteccion', 'Método de detección', 'text'],
    samplePositions,
    reagentPositions,
    ['ensayos_simultaneos', 'Ensayos simultáneos', 'integer'],
  ],
}

const hematologyDetails: FieldDefinition[] = [
  ['volumen_muestra_por_modo', 'Volumen de muestra por modo', 'volumesByMode'],
  ['metodos_medicion', 'Métodos de medición', 'methods'],
]

const connectionFields: FieldDefinition[] = [
  ['protocolos_comunicacion', 'Protocolos de comunicación', 'protocols'],
  ['integracion_lis', 'Integración LIS', 'lis'],
  ['puerto_lan', 'Puerto LAN', 'component'],
  ['puerto_usb', 'Puerto USB', 'component'],
  ['wifi', 'Wi-Fi', 'component'],
  ['teclado', 'Teclado', 'component'],
  ['lector_codigo_barras', 'Lector de código de barras', 'component'],
]

const dimensions: FieldDefinition = ['dimensiones', 'Dimensiones', 'dimensions']
const operatingEnvironment: FieldDefinition[] = [
  ['temperatura', 'Temperatura', 'temperature'],
  ['humedad', 'Humedad', 'humidity'],
  ['presion_aire', 'Presión de aire', 'pressure'],
]
const electricalRequirements: FieldDefinition[] = [
  ['tension', 'Tensión', 'voltage'],
  ['frecuencia', 'Frecuencia', 'frequency'],
]
const compatibleEquipment: FieldDefinition = [
  'equipos_integrables',
  'Equipos integrables',
  'equipment',
]

const componentLabels = {
  INCLUIDO: 'Incluido',
  OPCIONAL: 'Opcional',
  SOPORTADO: 'Soportado',
  NO_DISPONIBLE: 'No disponible',
}

const lisLabels = {
  BIDIRECCIONAL: 'Bidireccional',
  UNIDIRECCIONAL: 'Unidireccional',
  SOPORTADO: 'Soportado · dirección no documentada',
  NO_SOPORTADO: 'No soportado',
}

const stateLabels = {
  EXTRAIDO: { status: 'Extraído', tone: 'positive' },
  NO_DOCUMENTADO: { status: 'No documentado', tone: 'neutral' },
  POR_CONFIRMAR: { status: 'Por confirmar', tone: 'info' },
  CONTRADICTORIO: { status: 'Contradictorio', tone: 'warning' },
  NO_APLICA: { status: 'No aplica · por confirmar', tone: 'neutral' },
} as const

type FieldState = keyof typeof stateLabels

export interface ExtractionReview {
  summary: { label: string; value: string }[]
  sections: ReviewSection[]
  message: string
}

const numberFormat = new Intl.NumberFormat('es-MX', { maximumSignificantDigits: 21 })

function invalid(): never {
  throw new Error('Formato de extracción inválido')
}

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function positiveNumber(value: unknown): value is number {
  return finiteNumber(value) && value > 0
}

function positiveInteger(value: unknown): value is number {
  return positiveNumber(value) && Number.isSafeInteger(value)
}

function nonemptyText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function labelFor(value: unknown, labels: Record<string, string>): string {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(labels, value)
    ? (labels[value] ?? invalid())
    : invalid()
}

function formatVolumes(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length) return invalid()
  return value.map((row: unknown) => {
    if (!isRecord(row) || !nonemptyText(row.modo)) return invalid()
    if (row.estado === 'EXTRAIDO' && positiveNumber(row.valor) && row.unidad === 'µL') {
      return row.modo + ' · ' + numberFormat.format(row.valor) + ' µL'
    }
    if (row.estado === 'NO_DOCUMENTADO' && row.valor === null && row.unidad === null) {
      return row.modo + ' · No documentado'
    }
    if (row.estado === 'POR_CONFIRMAR' && row.unidad === null) {
      if (row.valor === null) return row.modo + ' · Por confirmar'
      if (positiveNumber(row.valor)) {
        return row.modo + ' · ' + numberFormat.format(row.valor) + ' (unidad por confirmar)'
      }
    }
    return invalid()
  })
}

function formatRange(value: unknown, unit: RangeUnit): string {
  if (
    !isRecord(value) ||
    value.unidad !== unit ||
    !finiteNumber(value.min) ||
    !finiteNumber(value.max) ||
    value.min > value.max
  ) {
    return invalid()
  }
  const { min, max } = value
  if ((unit === '%' && (min < 0 || max > 100)) || ((unit === 'kPa' || unit === 'V') && min <= 0)) {
    return invalid()
  }

  const low = numberFormat.format(min)
  return min === max ? `${low} ${unit}` : `${low}–${numberFormat.format(max)} ${unit}`
}

function formatValue(value: unknown, format: FieldFormat): string | string[] {
  switch (format) {
    case 'text':
      if (typeof value === 'string' && value.trim()) return value
      break
    case 'integer':
      if (positiveInteger(value)) return numberFormat.format(value)
      break
    case 'microliters':
      if (positiveNumber(value)) return `${numberFormat.format(value)} µL`
      break
    case 'list':
      if (Array.isArray(value) && value.length && value.every((item) => typeof item === 'string')) {
        return value.join(', ')
      }
      break
    case 'volumesByMode':
      return formatVolumes(value)
    case 'methods':
      if (!Array.isArray(value) || !value.length) return invalid()
      return value.map((item: unknown) => {
        if (
          !isRecord(item) ||
          !nonemptyText(item.metodo) ||
          !Array.isArray(item.parametros) ||
          !item.parametros.length ||
          !item.parametros.every(nonemptyText)
        ) {
          return invalid()
        }
        return item.metodo + ' · ' + item.parametros.join(', ')
      })
    case 'protocols':
      if (!Array.isArray(value) || !value.length) return invalid()
      return value.map((item: unknown) => {
        if (!isRecord(item) || !nonemptyText(item.protocolo)) return invalid()
        if (item.interfaz === null) return item.protocolo
        return nonemptyText(item.interfaz) ? item.protocolo + ' · ' + item.interfaz : invalid()
      })
    case 'lis':
      return labelFor(value, lisLabels)
    case 'component':
      return labelFor(value, componentLabels)
    case 'dimensions':
      if (
        isRecord(value) &&
        value.unidad === 'mm' &&
        positiveNumber(value.ancho) &&
        positiveNumber(value.alto) &&
        positiveNumber(value.profundidad)
      ) {
        const dimensions = [value.ancho, value.alto, value.profundidad]
        return dimensions.map((side) => numberFormat.format(side)).join(' × ') + ' mm'
      }
      break
    case 'temperature':
    case 'humidity':
    case 'pressure':
    case 'voltage':
      return formatRange(value, rangeUnits[format])
    case 'frequency':
      if (
        isRecord(value) &&
        value.unidad === 'Hz' &&
        Array.isArray(value.valores) &&
        value.valores.length &&
        value.valores.every(positiveNumber)
      ) {
        return value.valores.map((frequency) => numberFormat.format(frequency)).join(' / ') + ' Hz'
      }
      break
    case 'equipment':
      if (!Array.isArray(value) || !value.length) return invalid()
      return value.map((item: unknown) => {
        if (!isRecord(item) || !nonemptyText(item.nombre)) return invalid()
        if (item.funcion === null) return item.nombre
        return nonemptyText(item.funcion) ? item.nombre + ' · ' + item.funcion : invalid()
      })
    case 'capacity':
      if (positiveInteger(value)) return numberFormat.format(value)
      if (
        isRecord(value) &&
        positiveInteger(value.min) &&
        positiveInteger(value.max) &&
        value.min <= value.max
      ) {
        return `${numberFormat.format(value.min)} a ${numberFormat.format(value.max)}`
      }
      break
    case 'rate':
      if (
        isRecord(value) &&
        positiveNumber(value.valor) &&
        value.unidad === 'pruebas_por_hora' &&
        (value.operador === '=' || value.operador === '<=') &&
        (value.condicion === null || typeof value.condicion === 'string')
      ) {
        const prefix = value.operador === '<=' ? 'Hasta ' : ''
        const condition = value.condicion ? ` (${value.condicion})` : ''
        return `${prefix}${numberFormat.format(value.valor)} pruebas por hora${condition}`
      }
      break
  }
  return invalid()
}

function readField(field: unknown, label: string, format: FieldFormat): ReviewField {
  if (!isRecord(field)) return invalid()
  const { estado, valor, candidatos } = field
  if (
    typeof estado !== 'string' ||
    !Object.prototype.hasOwnProperty.call(stateLabels, estado) ||
    !Array.isArray(candidatos)
  ) {
    return invalid()
  }

  const base = { label, ...stateLabels[estado as FieldState] }
  if (estado === 'EXTRAIDO' && !candidatos.length) {
    const formatted = formatValue(valor, format)
    return typeof formatted === 'string'
      ? { ...base, value: formatted }
      : { ...base, details: formatted }
  }
  if (valor !== null) return invalid()
  if (estado === 'CONTRADICTORIO' && candidatos.length >= 2 && candidatos.length <= 8) {
    return {
      ...base,
      alternatives: candidatos.map((candidate: unknown) => {
        if (!isRecord(candidate)) return invalid()
        const formatted = formatValue(candidate.valor, format)
        return typeof formatted === 'string' ? formatted : formatted.join(' / ')
      }),
    }
  }
  if (estado !== 'EXTRAIDO' && estado !== 'CONTRADICTORIO' && !candidatos.length) return base
  return invalid()
}

function readFields(
  data: Record<string, unknown>,
  definitions: readonly FieldDefinition[],
): ReviewField[] {
  return definitions.map(([name, label, format]) => readField(data[name], label, format))
}

function readGroupedSections(
  data: Record<string, unknown>,
  equipmentFields: readonly FieldDefinition[],
): ReviewSection[] {
  const { instalacion, informacion_equipo, adicionales } = data
  if (!isRecord(instalacion) || !isRecord(informacion_equipo) || !isRecord(adicionales)) {
    return invalid()
  }
  const { entorno_funcionamiento, requisitos_electricos } = instalacion
  const { extras } = informacion_equipo
  if (!isRecord(entorno_funcionamiento) || !isRecord(requisitos_electricos) || !isRecord(extras)) {
    return invalid()
  }

  return [
    {
      title: 'Instalación',
      fields: readFields(instalacion, [dimensions]),
      groups: [
        {
          title: 'Entorno de funcionamiento',
          fields: readFields(entorno_funcionamiento, operatingEnvironment),
        },
        {
          title: 'Requisitos eléctricos',
          fields: readFields(requisitos_electricos, electricalRequirements),
        },
      ],
    },
    {
      title: 'Información del equipo',
      fields: readFields(informacion_equipo, equipmentFields),
      groups: [{ title: 'Extras', fields: readFields(extras, connectionFields) }],
    },
    {
      title: 'Adicionales',
      fields: readFields(adicionales, [compatibleEquipment]),
    },
  ]
}

export function readExtractionReview(payload: unknown, requestedFamily: Family): ExtractionReview {
  if (
    !isRecord(payload) ||
    (payload.version_esquema !== '2.0.0' &&
      payload.version_esquema !== '3.0.0' &&
      payload.version_esquema !== '4.0.0') ||
    !positiveInteger(payload.uso_api_ai_id) ||
    !isRecord(payload.extraccion)
  ) {
    return invalid()
  }
  const {
    resultado,
    familia_declarada,
    familia_detectada,
    modelo_equipo,
    datos,
    tiene_faltantes,
    tiene_contradicciones,
    requiere_revision,
  } = payload.extraccion

  if (
    familia_declarada !== requestedFamily ||
    (familia_detectada !== 'no_determinada' && !isFamily(familia_detectada)) ||
    (modelo_equipo !== null && typeof modelo_equipo !== 'string') ||
    typeof tiene_faltantes !== 'boolean' ||
    typeof tiene_contradicciones !== 'boolean' ||
    requiere_revision !== true
  ) {
    return invalid()
  }

  const summary = [
    { label: 'Familia declarada', value: familyLabels[requestedFamily] },
    {
      label: 'Familia detectada',
      value: isFamily(familia_detectada) ? familyLabels[familia_detectada] : 'Sin determinar',
    },
    { label: 'Modelo detectado', value: modelo_equipo ?? 'Sin identificar' },
    { label: 'Referencia de extracción', value: String(payload.uso_api_ai_id) },
    { label: 'Versión del esquema', value: payload.version_esquema },
  ]

  if (resultado === 'COINCIDE' && familia_detectada === requestedFamily && isRecord(datos)) {
    const expanded = payload.version_esquema !== '2.0.0'
    const familyFields = fieldsByFamily[requestedFamily]
    const technicalFields =
      expanded && requestedFamily === 'hematologia'
        ? [...familyFields.filter(([name]) => name !== 'volumen_muestra_ul'), ...hematologyDetails]
        : familyFields
    const equipmentFields = [...commonFields, ...technicalFields]
    const sections =
      payload.version_esquema === '4.0.0'
        ? readGroupedSections(datos, equipmentFields)
        : [
            {
              fields: readFields(datos, [
                ...equipmentFields,
                installation,
                ...(expanded ? connectionFields : []),
              ]),
            },
          ]
    const pending = tiene_faltantes ? ' Hay campos pendientes.' : ''
    const conflicting = tiene_contradicciones ? ' Hay valores contradictorios.' : ''
    return {
      summary,
      sections,
      message: `La propuesta requiere revisión humana.${pending}${conflicting}`,
    }
  }

  if (
    resultado === 'DISCREPANCIA' &&
    isFamily(familia_detectada) &&
    familia_detectada !== requestedFamily &&
    datos === null
  ) {
    return {
      summary,
      sections: [],
      message:
        'El PDF corresponde a otra familia. Selecciona otro PDF para iniciar una extracción.',
    }
  }
  if (resultado === 'NO_DETERMINADA' && familia_detectada === 'no_determinada' && datos === null) {
    return {
      summary,
      sections: [],
      message:
        'No se pudo identificar la familia. Selecciona otro PDF para iniciar una extracción.',
    }
  }
  return invalid()
}
