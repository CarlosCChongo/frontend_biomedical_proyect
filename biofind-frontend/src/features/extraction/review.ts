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

type FieldFormat = 'text' | 'rate' | 'capacity' | 'integer' | 'microliters' | 'list'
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
const testRate: FieldDefinition = ['rendimiento_pruebas_por_hora', 'Rendimiento de pruebas', 'rate']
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

const stateLabels = {
  EXTRAIDO: { status: 'Extraído', tone: 'positive' },
  NO_DOCUMENTADO: { status: 'No documentado', tone: 'neutral' },
  POR_CONFIRMAR: { status: 'Por confirmar', tone: 'info' },
  CONTRADICTORIO: { status: 'Contradictorio', tone: 'warning' },
  NO_APLICA: { status: 'No aplica · por confirmar', tone: 'neutral' },
} as const

type FieldState = keyof typeof stateLabels
type ReviewField = (typeof stateLabels)[FieldState] & {
  label: string
  value?: string
  alternatives?: string[]
}

export interface ExtractionReview {
  summary: { label: string; value: string }[]
  fields: ReviewField[]
  message: string
}

const numberFormat = new Intl.NumberFormat('es-MX', { maximumSignificantDigits: 21 })

function invalid(): never {
  throw new Error('Formato de extracción inválido')
}

function positiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

function positiveInteger(value: unknown): value is number {
  return positiveNumber(value) && Number.isSafeInteger(value)
}

function formatValue(value: unknown, format: FieldFormat): string {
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
    return { ...base, value: formatValue(valor, format) }
  }
  if (valor !== null) return invalid()
  if (estado === 'CONTRADICTORIO' && candidatos.length >= 2 && candidatos.length <= 8) {
    return {
      ...base,
      alternatives: candidatos.map((candidate: unknown) =>
        isRecord(candidate) ? formatValue(candidate.valor, format) : invalid(),
      ),
    }
  }
  if (estado !== 'EXTRAIDO' && estado !== 'CONTRADICTORIO' && !candidatos.length) return base
  return invalid()
}

export function readExtractionReview(payload: unknown, requestedFamily: Family): ExtractionReview {
  if (
    !isRecord(payload) ||
    payload.version_esquema !== '2.0.0' ||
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
  ]

  if (resultado === 'COINCIDE' && familia_detectada === requestedFamily && isRecord(datos)) {
    const fields = [...commonFields, ...fieldsByFamily[requestedFamily], installation].map(
      ([name, label, format]) => readField(datos[name], label, format),
    )
    const pending = tiene_faltantes ? ' Hay campos pendientes.' : ''
    const conflicting = tiene_contradicciones ? ' Hay valores contradictorios.' : ''
    return {
      summary,
      fields,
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
      fields: [],
      message:
        'El PDF corresponde a otra familia. Corrige la selección y vuelve a extraer los datos.',
    }
  }
  if (resultado === 'NO_DETERMINADA' && familia_detectada === 'no_determinada' && datos === null) {
    return {
      summary,
      fields: [],
      message: 'No se pudo identificar la familia. Revisa tu selección o elige otro PDF.',
    }
  }
  return invalid()
}
