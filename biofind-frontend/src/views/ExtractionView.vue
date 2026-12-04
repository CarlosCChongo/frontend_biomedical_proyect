<script setup lang="ts">
import AppButton from '../components/ui/AppButton.vue'
import CheckboxField from '../components/ui/CheckboxField.vue'
import ContentPanel from '../components/ui/ContentPanel.vue'
import FileField from '../components/ui/FileField.vue'
import FormLayout from '../components/ui/FormLayout.vue'
import KeyValueList from '../components/ui/KeyValueList.vue'
import NavigationBar from '../components/ui/NavigationBar.vue'
import PageLayout from '../components/ui/PageLayout.vue'
import ReviewSections from '../components/ui/ReviewSections.vue'
import SelectField from '../components/ui/SelectField.vue'
import StatusNotice from '../components/ui/StatusNotice.vue'
import { useExtractionStore } from '../features/extraction/extractionStore'
import { workspaceNavigation } from '../router/workspaceNavigation'

const store = useExtractionStore()
</script>

<template>
  <PageLayout
    title="Extracción de documentos técnicos"
    description="Carga un PDF para obtener una propuesta de datos técnicos y revisarla."
  >
    <template #navigation>
      <NavigationBar :items="workspaceNavigation(store.access === 'permitted')" />
    </template>

    <StatusNotice
      v-if="store.access === 'checking'"
      message="Verificando tu sesión…"
      announce="polite"
    />
    <StatusNotice
      v-else-if="store.access === 'denied'"
      message="La extracción está disponible para cuentas con rol Editor o Validador."
      tone="warning"
      announce="assertive"
    />
    <StatusNotice
      v-else-if="store.access === 'unavailable'"
      message="No pudimos verificar tu sesión con el servidor."
      tone="error"
      announce="assertive"
    >
      <template #actions>
        <AppButton @click="store.checkAccess">Volver a consultar</AppButton>
        <AppButton :to="{ name: 'access' }">Ir al acceso</AppButton>
      </template>
    </StatusNotice>

    <ContentPanel v-else title="Documento de origen">
      <FormLayout :busy="store.submitting" @submit="store.extract">
        <FileField
          label="Archivo PDF"
          accept=".pdf,application/pdf"
          hint="Tamaño máximo de 8 MiB."
          :file="store.file"
          :error="store.errors.file"
          required
          @change="store.selectFile"
        />
        <SelectField
          label="Familia del equipo"
          placeholder="Selecciona una familia"
          :model-value="store.family"
          :options="store.familyOptions"
          :error="store.errors.family"
          required
          @update:model-value="store.selectFamily"
        />
        <CheckboxField
          label="Confirmo que tengo autorización para enviar este documento técnico a un servicio externo de IA para su procesamiento"
          :model-value="store.authorized"
          :error="store.errors.authorization"
          required
          @update:model-value="store.confirmAuthorization"
        />
        <AppButton type="submit" variant="primary" :disabled="store.submitDisabled">
          {{ store.submitLabel }}
        </AppButton>
      </FormLayout>
      <StatusNotice
        v-if="store.submitting"
        message="Estamos procesando el PDF. La respuesta puede tardar unos 90 segundos."
        announce="polite"
      />
      <StatusNotice
        v-if="store.feedback"
        :message="store.feedback"
        tone="warning"
        announce="assertive"
      />
      <StatusNotice
        v-if="store.pdfProcessed"
        message="Este PDF ya se procesó. Selecciona otro archivo para iniciar una extracción."
        announce="polite"
      />
    </ContentPanel>

    <ContentPanel v-if="store.review || store.hasResponseJson" title="Resultado para revisión">
      <template #actions>
        <AppButton v-if="store.hasResponseJson" @click="store.copyResponseJson">
          Copiar JSON
        </AppButton>
      </template>
      <StatusNotice
        v-if="store.copyFeedback"
        :message="store.copyFeedback.message"
        :tone="store.copyFeedback.tone"
        announce="polite"
      />
      <template v-if="store.review">
        <StatusNotice :message="store.review.message" tone="warning" announce="polite" />
        <KeyValueList :items="store.review.summary" />
        <ReviewSections :sections="store.review.sections" />
      </template>
    </ContentPanel>
  </PageLayout>
</template>
