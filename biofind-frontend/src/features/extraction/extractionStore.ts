import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { useRouter, type Router } from 'vue-router'
import {
  readInstitutionalSession,
  type InstitutionalSession,
} from '../../session/institutionalSession'
import { requestExtraction } from './api'
import {
  canExtract,
  familyLabels,
  isFamily,
  readExtractionReview,
  type ExtractionReview,
  type Family,
} from './review'

type Access = 'checking' | 'permitted' | 'denied' | 'unavailable'
type FormErrors = Partial<Record<'file' | 'family' | 'authorization', string>>

const familyOptions = Object.entries(familyLabels).map(([value, label]) => ({ value, label }))
const maxPdfBytes = 8_388_608
const invalidPdf = 'Selecciona un PDF válido de hasta 8 MiB.'
const uncertainResult =
  'No pudimos confirmar el resultado. Verifica la conexión antes de intentar de nuevo.'
const processedByRouter = new WeakMap<Router, Set<string>>()
const fileReadError = 'No pudimos verificar el contenido del PDF. Selecciónalo de nuevo.'

function validateFile(file: File | null): string | undefined {
  if (file === null) return 'Selecciona un archivo PDF.'
  if (!file.size) return 'Selecciona un PDF que no esté vacío.'
  if (file.size > maxPdfBytes) return 'El PDF supera el límite de 8 MiB.'
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) return invalidPdf
}

async function fingerprintPdf(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function useExtractionStore() {
  const router = useRouter()
  const processedPdfs = processedByRouter.get(router) ?? reactive(new Set<string>())
  processedByRouter.set(router, processedPdfs)
  const requests = new AbortController()
  const access = ref<Access>('checking')
  const file = shallowRef<File | null>(null)
  const fingerprint = ref<string | null>(null)
  const checkingFile = ref(false)
  const pdfProcessed = computed(
    () => fingerprint.value !== null && processedPdfs.has(fingerprint.value),
  )
  const family = ref<Family | ''>('')
  const authorized = ref(false)
  const errors = ref<FormErrors>({})
  const submitting = ref(false)
  const feedback = ref('')
  const review = shallowRef<ExtractionReview | null>(null)
  const responseJson = ref<string | null>(null)
  const hasResponseJson = computed(() => responseJson.value !== null)
  const copyFeedback = ref<{ message: string; tone: 'info' | 'error' } | null>(null)
  const retrySeconds = ref(0)
  const submitDisabled = computed(
    () => submitting.value || checkingFile.value || pdfProcessed.value || retrySeconds.value > 0,
  )
  const submitLabel = computed(() => {
    if (submitting.value) return 'Extrayendo datos…'
    if (checkingFile.value) return 'Verificando PDF…'
    if (pdfProcessed.value) return 'PDF procesado'
    if (retrySeconds.value) return `Reintentar en ${retrySeconds.value} s`
    return 'Extraer datos'
  })
  let fileSelection = 0
  let retryTimer: ReturnType<typeof setInterval> | undefined
  let session: InstitutionalSession | null = null

  onMounted(() => void checkAccess())
  onBeforeUnmount(() => {
    requests.abort()
    clearInterval(retryTimer)
  })

  function clearDocument() {
    fileSelection++
    file.value = null
    fingerprint.value = null
    checkingFile.value = false
    authorized.value = false
    review.value = null
    responseJson.value = null
    copyFeedback.value = null
    errors.value = {}
    feedback.value = ''
  }

  async function checkAccess() {
    session = null
    if (!submitting.value) access.value = 'checking'

    try {
      const current = await readInstitutionalSession(requests.signal)
      if (requests.signal.aborted) return

      if (current === null) {
        clearDocument()
        processedPdfs.clear()
        access.value = 'checking'
        await router.replace({ name: 'access' })
      } else if (!canExtract(current.roles)) {
        clearDocument()
        access.value = 'denied'
      } else {
        session = current
        access.value = 'permitted'
      }
    } catch {
      if (!requests.signal.aborted) access.value = 'unavailable'
    }
  }

  async function selectFile(selected: File | null) {
    if (submitting.value) return
    clearDocument()
    file.value = selected
    if (!selected) return

    const error = validateFile(selected)
    if (error) {
      errors.value.file = error
      return
    }

    const selection = fileSelection
    checkingFile.value = true
    try {
      const hash = await fingerprintPdf(selected)
      if (selection === fileSelection && !requests.signal.aborted) fingerprint.value = hash
    } catch {
      if (selection === fileSelection && !requests.signal.aborted) errors.value.file = fileReadError
    } finally {
      if (selection === fileSelection && !requests.signal.aborted) checkingFile.value = false
    }
  }

  function selectFamily(selected: string) {
    if (submitting.value) return
    family.value = isFamily(selected) ? selected : ''
    errors.value.family = undefined
    if (!pdfProcessed.value) feedback.value = ''
  }

  function confirmAuthorization(checked: boolean) {
    if (submitting.value) return
    authorized.value = checked
    errors.value.authorization = undefined
  }

  function waitToRetry(seconds: number) {
    retrySeconds.value = seconds
    if (!seconds) return
    const deadline = Date.now() + seconds * 1000
    retryTimer = setInterval(() => {
      retrySeconds.value = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      if (!retrySeconds.value) clearInterval(retryTimer)
    }, 1000)
  }

  function reportError(status: number, code: string, retryAfter: number) {
    switch (status) {
      case 400:
      case 413:
      case 415:
        errors.value.file = status === 413 ? 'El PDF supera el límite de 8 MiB.' : invalidPdf
        return
      case 422:
        if (code === 'FAMILIA_NO_SOPORTADA') {
          errors.value.family = 'Selecciona una de las familias disponibles.'
        } else if (code === 'AUTORIZACION_DOCUMENTAL_REQUERIDA') {
          authorized.value = false
          errors.value.authorization = 'Confirma que tienes autorización para procesar el PDF.'
        } else {
          feedback.value = 'Revisa los datos del formulario e inténtalo de nuevo.'
        }
        return
      case 409:
        feedback.value =
          'Tu cuenta ya tiene una extracción en curso. Espera a que termine antes de reintentar.'
        return
      case 429:
        feedback.value =
          'El servicio recibió demasiadas solicitudes. Espera antes de intentar de nuevo.'
        waitToRetry(retryAfter)
        return
      case 503:
        feedback.value = 'La extracción está temporalmente indisponible.'
        return
      case 502:
        feedback.value = 'El servicio no devolvió datos que se puedan revisar.'
        return
      default:
        feedback.value = uncertainResult
    }
  }

  function presentResponse(body: string | null, selectedFamily: Family) {
    try {
      if (body !== null) {
        const payload: unknown = JSON.parse(body)
        responseJson.value = body
        review.value = readExtractionReview(payload, selectedFamily)
        return
      }
    } catch {
      // A valid JSON response stays available to copy even if its schema is unknown.
    }
    feedback.value = responseJson.value
      ? 'El servicio respondió correctamente, pero no pudimos mostrar el resultado. Puedes copiar el JSON recibido.'
      : 'El servicio respondió correctamente, pero la respuesta no contiene un JSON que podamos leer.'
  }

  async function copyResponseJson() {
    const body = responseJson.value
    if (body === null) return

    let result: NonNullable<typeof copyFeedback.value>
    try {
      await navigator.clipboard.writeText(body)
      result = { message: 'JSON copiado al portapapeles.', tone: 'info' }
    } catch {
      result = {
        message:
          'No se pudo copiar el JSON. Revisa el permiso del portapapeles e inténtalo de nuevo.',
        tone: 'error',
      }
    }
    if (responseJson.value === body && !requests.signal.aborted) copyFeedback.value = result
  }

  async function extract() {
    if (submitDisabled.value || access.value !== 'permitted' || !session) return

    const selectedFile = file.value
    const selectedFamily = family.value
    const hash = fingerprint.value
    const fileError = validateFile(selectedFile) ?? (hash === null ? fileReadError : undefined)
    errors.value = {
      file: fileError,
      family: selectedFamily ? undefined : 'Selecciona la familia del equipo.',
      authorization: authorized.value
        ? undefined
        : 'Confirma que tienes autorización para procesar el PDF.',
    }
    feedback.value = ''
    if (fileError || !selectedFile || !selectedFamily || !authorized.value || hash === null) return

    submitting.value = true
    review.value = null
    try {
      const outcome = await requestExtraction(
        selectedFile,
        selectedFamily,
        session.csrf,
        requests.signal,
      )
      if (outcome.kind === 'received') processedPdfs.add(hash)
      if (requests.signal.aborted) return

      if (outcome.kind === 'received') {
        presentResponse(outcome.body, selectedFamily)
      } else if (outcome.kind === 'session') {
        await checkAccess()
        if (access.value === 'permitted' && session && !requests.signal.aborted) {
          feedback.value = 'Se actualizó tu sesión. Puedes intentar la extracción de nuevo.'
        }
      } else {
        reportError(outcome.status, outcome.code, outcome.retryAfter)
      }
    } catch {
      if (!requests.signal.aborted) feedback.value = uncertainResult
    } finally {
      submitting.value = false
    }
  }

  return reactive({
    access,
    file,
    pdfProcessed,
    family,
    familyOptions,
    authorized,
    errors,
    submitting,
    feedback,
    review,
    hasResponseJson,
    copyFeedback,
    submitDisabled,
    submitLabel,
    selectFile,
    selectFamily,
    confirmAuthorization,
    checkAccess,
    copyResponseJson,
    extract,
  })
}
