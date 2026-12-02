<?php

namespace App\Controller;

use Symfony\Component\Routing\Attribute\Route;

#[Route('/api/v1/audits')]
class AuditController
{
    // Seeded orphan Symfony PHP 8 attribute route
    #[Route('/orphan-export', methods: ['GET'])]
    public function exportAudits(): array
    {
        return [];
    }
}
