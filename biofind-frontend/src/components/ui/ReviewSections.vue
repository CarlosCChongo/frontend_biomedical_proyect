<script setup lang="ts">
import ReviewFieldList from './ReviewFieldList.vue'
import type { ReviewSection } from './reviewTypes'

defineProps<{ sections: readonly ReviewSection[] }>()
</script>

<template>
  <div v-for="section in sections" :key="section.title ?? ''" class="ui-review-section">
    <h3 v-if="section.title">{{ section.title }}</h3>
    <ReviewFieldList v-if="section.fields.length" :fields="section.fields" />
    <div v-for="group in section.groups" :key="group.title" class="ui-review-group">
      <h4>{{ group.title }}</h4>
      <ReviewFieldList :fields="group.fields" />
    </div>
  </div>
</template>

<style scoped>
.ui-review-section {
  margin-block-start: 1.5rem;
}

.ui-review-section > h3 {
  margin: 0;
  font-size: 1.15rem;
}

.ui-review-group {
  margin-block-start: 1.25rem;
}

.ui-review-group > h4 {
  margin: 0;
  font-size: 1rem;
}
</style>
