<script setup lang="ts">
import FormField from './FormField.vue'

defineProps<{
  label: string
  accept?: string
  hint?: string
  error?: string
  required?: boolean
  file: File | null
}>()
const emit = defineEmits<{ change: [file: File | null] }>()

function selectFile(event: Event) {
  const input = event.currentTarget as HTMLInputElement
  emit('change', input.files?.item(0) ?? null)
  // The caller owns the selected file. Reset the picker so the same file can be chosen again.
  input.value = ''
}
</script>

<template>
  <FormField :label="label" :hint="hint" :error="error">
    <template #default="{ id, description }">
      <div class="ui-file-control">
        <input
          :id="id"
          class="ui-file-input"
          type="file"
          :accept="accept"
          :aria-required="required || undefined"
          :aria-describedby="
            [description, file && `${id}-file`].filter(Boolean).join(' ') || undefined
          "
          :aria-invalid="error ? 'true' : undefined"
          @change="selectFile"
        />
        <label :for="id" class="ui-file-trigger">
          {{ file ? 'Cambiar archivo' : 'Elegir archivo' }}
        </label>
        <p v-if="file" :id="`${id}-file`" class="ui-file-name">{{ file.name }}</p>
      </div>
    </template>
  </FormField>
</template>
