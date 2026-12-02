<script setup lang="ts">
defineProps<{
  fields: readonly {
    label: string
    status: string
    tone: 'info' | 'warning' | 'neutral' | 'positive'
    value?: string
    alternatives?: readonly string[]
  }[]
}>()
</script>

<template>
  <dl class="ui-review-list">
    <div v-for="field in fields" :key="field.label" class="ui-review-field">
      <dt>{{ field.label }}</dt>
      <dd>
        <span class="ui-status-label" :class="`ui-tone--${field.tone}`">{{ field.status }}</span>
        <p v-if="field.value" class="ui-review-value">{{ field.value }}</p>
        <ul v-if="field.alternatives?.length" class="ui-review-options" aria-label="Alternativas">
          <li v-for="(alternative, index) in field.alternatives" :key="index">{{ alternative }}</li>
        </ul>
      </dd>
    </div>
  </dl>
</template>
