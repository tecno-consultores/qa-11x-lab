<script setup lang="ts">
import { onMounted, ref } from 'vue';
import {
  getProductById,
  listProducts,
  listWarehouses,
  type ProductItem,
  type WarehouseSummary,
} from '../catalogApi';

const products = ref<ProductItem[]>([]);
const warehouses = ref<WarehouseSummary[]>([]);
const activeProduct = ref<ProductItem | null>(null);

async function inspectProduct(id: string): Promise<void> {
  activeProduct.value = await getProductById(id);
}

onMounted(async () => {
  products.value = await listProducts();
  warehouses.value = await listWarehouses();
});
</script>

<template>
  <main>
    <h1>Inventory Catalog ({{ warehouses.length }} warehouses)</h1>
    <ul>
      <li v-for="item in products" :key="item.id">
        <span>{{ item.sku }} — {{ item.name }} ({{ item.stock }})</span>
        <button type="button" @click="inspectProduct(item.id)">Details</button>
      </li>
    </ul>
    <p v-if="activeProduct">Selected SKU: {{ activeProduct.sku }}</p>
  </main>
</template>
