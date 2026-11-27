<script setup lang="ts">
import { onMounted, ref } from 'vue';
import {
  createOrder,
  deleteOrderById,
  getMonthlyInvoiceSummary,
  getOrderById,
  listOrders,
  type InvoiceMonthlySummary,
  type OrderDto,
} from '../api/ordersClient';

const orders = ref<OrderDto[]>([]);
const selectedOrder = ref<OrderDto | null>(null);
const invoiceSummary = ref<InvoiceMonthlySummary | null>(null);
const customerName = ref('');
const sku = ref('SKU-STD');
const quantity = ref(1);

async function refreshOrders(): Promise<void> {
  orders.value = await listOrders();
}

async function handleCreate(): Promise<void> {
  if (!customerName.value.trim()) return;
  await createOrder({
    customer_name: customerName.value.trim(),
    sku: sku.value,
    quantity: quantity.value,
  });
  customerName.value = '';
  await refreshOrders();
}

async function handleInspect(id: string): Promise<void> {
  selectedOrder.value = await getOrderById(id);
}

async function handleDelete(id: string): Promise<void> {
  await deleteOrderById(id);
  await refreshOrders();
}

onMounted(async () => {
  await refreshOrders();
  invoiceSummary.value = await getMonthlyInvoiceSummary();
});
</script>

<template>
  <main class="orders-dashboard">
    <header>
      <h1>Orders Dashboard</h1>
      <p v-if="invoiceSummary">Monthly Total: {{ invoiceSummary.total_cents }} cents</p>
    </header>

    <form @submit.prevent="handleCreate">
      <input v-model="customerName" placeholder="Customer name" />
      <input v-model="sku" placeholder="SKU" />
      <input v-model.number="quantity" type="number" min="1" />
      <button type="submit">Create Order</button>
    </form>

    <ul>
      <li v-for="order in orders" :key="order.id">
        <span>{{ order.id }} — {{ order.customer_name }} ({{ order.total_cents }})</span>
        <button type="button" @click="handleInspect(order.id)">Inspect</button>
        <button type="button" @click="handleDelete(order.id)">Delete</button>
      </li>
    </ul>

    <section v-if="selectedOrder">
      <h2>Selected Order {{ selectedOrder.id }}</h2>
      <p>Status: {{ selectedOrder.status }}</p>
    </section>
  </main>
</template>
