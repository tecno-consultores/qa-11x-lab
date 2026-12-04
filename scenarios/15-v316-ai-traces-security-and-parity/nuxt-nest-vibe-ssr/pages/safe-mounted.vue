<script setup lang="ts">
import { onMounted } from 'vue';

onMounted(() => {
  localStorage.getItem('jwt');
});
</script>

<template>
  <div>Safe Mounted</div>
</template>
