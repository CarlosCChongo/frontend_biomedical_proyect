<script setup lang="ts">
import BiofindBrand from '../BiofindBrand.vue'

defineProps<{ title: string; description?: string }>()
</script>

<template>
  <div class="workspace">
    <header class="workspace-header">
      <BiofindBrand />
      <slot name="navigation" />
      <div v-if="$slots.actions" class="workspace-actions">
        <slot name="actions" />
      </div>
    </header>
    <div class="workspace-content">
      <h1 tabindex="-1">{{ title }}</h1>
      <p v-if="description">{{ description }}</p>
      <slot />
    </div>
  </div>
</template>
