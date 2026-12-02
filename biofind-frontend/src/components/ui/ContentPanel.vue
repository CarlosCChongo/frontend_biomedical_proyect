<script setup lang="ts">
import { useId } from 'vue'

defineProps<{ title: string }>()
const titleId = useId()
</script>

<template>
  <section class="ui-panel" :aria-labelledby="titleId">
    <h2 :id="titleId">{{ title }}</h2>
    <slot />
  </section>
</template>
