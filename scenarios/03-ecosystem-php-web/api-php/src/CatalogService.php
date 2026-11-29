<?php

declare(strict_types=1);

namespace CatalogApi;

use InvalidArgumentException;
use RuntimeException;

/**
 * In-memory catalog and inventory service.
 *
 * @phpstan-type ProductRecord array{id: string, sku: string, name: string, stock: int}
 */
final class CatalogService
{
    /** @var array<string, ProductRecord> */
    private array $products;
    private int $nextId = 2;

    public function __construct()
    {
        $this->products = [
            'prod-1' => [
                'id' => 'prod-1',
                'sku' => 'INV-001',
                'name' => 'Industrial Thermal Sensor',
                'stock' => 42,
            ],
        ];
    }

    public function getListenPort(): int
    {
        $raw = getenv('APP_PORT');
        return is_string($raw) && ctype_digit($raw) ? (int) $raw : 8080;
    }

    /** @return list<ProductRecord> */
    public function listProducts(): array
    {
        return array_values($this->products);
    }

    /** @return ProductRecord */
    public function createProduct(string $sku, string $name, int $stock): array
    {
        $cleanSku = trim($sku);
        $cleanName = trim($name);
        if ($cleanSku === '' || $cleanName === '' || $stock < 0) {
            throw new InvalidArgumentException('Invalid product attributes.');
        }

        $id = 'prod-' . $this->nextId;
        $this->nextId++;
        $record = [
            'id' => $id,
            'sku' => $cleanSku,
            'name' => $cleanName,
            'stock' => $stock,
        ];
        $this->products[$id] = $record;
        return $record;
    }

    /** @return ProductRecord */
    public function findProduct(string $id): array
    {
        if (!isset($this->products[$id])) {
            throw new RuntimeException("Product not found: {$id}");
        }
        return $this->products[$id];
    }

    public function legacyPurge(): int
    {
        $removed = 0;
        foreach ($this->products as $id => $product) {
            if ($product['stock'] === 0) {
                unset($this->products[$id]);
                $removed++;
            }
        }
        return $removed;
    }
}
