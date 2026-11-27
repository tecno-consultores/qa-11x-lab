<?php

declare(strict_types=1);

namespace CatalogApi\Tests;

use CatalogApi\CatalogService;
use InvalidArgumentException;
use PHPUnit\Framework\TestCase;
use RuntimeException;

final class CatalogServiceTest extends TestCase
{
    public function testCreateAndFindProduct(): void
    {
        $service = new CatalogService();
        $created = $service->createProduct('INV-002', 'Optical Relay', 15);

        self::assertSame('prod-2', $created['id']);
        self::assertSame($created, $service->findProduct('prod-2'));
        self::assertCount(2, $service->listProducts());
    }

    public function testCreateRejectsNegativeStock(): void
    {
        $service = new CatalogService();
        $this->expectException(InvalidArgumentException::class);
        $service->createProduct('INV-003', 'Broken Item', -1);
    }

    public function testFindMissingProductThrows(): void
    {
        $service = new CatalogService();
        $this->expectException(RuntimeException::class);
        $service->findProduct('prod-999');
    }
}
