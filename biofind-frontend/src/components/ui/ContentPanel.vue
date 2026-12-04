<script setup lang="ts">
import { useId } from 'vue'

defineProps<{ title: string }>()
const titleId = useId()
</script>

<template>
  <section class="ui-panel" :aria-labelledby="titleId">
    <div class="ui-panel-heading">
      <h2 :id="titleId">{{ title }}</h2>
      <slot name="actions" />
    </div>
    <slot />
  </section>
</template>
