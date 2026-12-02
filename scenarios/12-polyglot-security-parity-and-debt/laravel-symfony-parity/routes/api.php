<?php

use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::get('/invoices', [InvoiceController::class, 'index']);
    // Seeded orphan Laravel route: never called by frontend/src/api.ts
    Route::delete('/invoices/legacy-purge', [InvoiceController::class, 'purge']);
});
