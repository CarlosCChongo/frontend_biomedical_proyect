<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from 'vue-router'

withDefaults(
  defineProps<{
    items: readonly { label: string; to: RouteLocationRaw }[]
    label?: string
  }>(),
  { label: 'Navegación principal' },
)
</script>

<template>
  <nav class="ui-navigation" :aria-label="label">
    <RouterLink v-for="item in items" :key="item.label" class="ui-nav-link" :to="item.to">
      {{ item.label }}
    </RouterLink>
  </nav>
</template>
