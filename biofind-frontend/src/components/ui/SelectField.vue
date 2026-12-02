<script setup lang="ts">
import FormField from './FormField.vue'

defineProps<{
  label: string
  placeholder: string
  options: readonly { value: string; label: string }[]
  error?: string
  required?: boolean
}>()
const value = defineModel<string>({ required: true })
</script>

<template>
  <FormField :label="label" :error="error">
    <template #default="{ id, description }">
      <select
        :id="id"
        v-model="value"
        class="ui-select"
        :required="required"
        :aria-describedby="description"
        :aria-invalid="error ? 'true' : undefined"
      >
        <option value="" disabled>{{ placeholder }}</option>
        <option v-for="option in options" :key="option.value" :value="option.value">
          {{ option.label }}
        </option>
      </select>
    </template>
  </FormField>
</template>
