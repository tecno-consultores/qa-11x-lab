<?php

declare(strict_types=1);

use CatalogApi\CatalogService;

/**
 * Catalog API HTTP routes.
 * Note: Route::prefix('api/v1') sets the exact /api/v1 prefix explicitly.
 */
Route::prefix('api/v1')->group(function (): void {
    Route::get('/products', [CatalogService::class, 'listProducts']);
    Route::post('/products', [CatalogService::class, 'createProduct']);
    Route::get('/products/{id}', [CatalogService::class, 'findProduct']);

    // Intentionally seeded Ground-Truth defect (ORPHAN_PROVIDER_ENDPOINT):
    // No frontend client calls DELETE /api/v1/products/legacy-purge.
    Route::delete('/products/legacy-purge', [CatalogService::class, 'legacyPurge']);
});
