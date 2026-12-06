<script setup lang="ts">
defineProps<{ title: string }>();
</script>

<template>
  <section aria-label="Status">
    <h2>{{ title }}</h2>
  </section>
</template>
