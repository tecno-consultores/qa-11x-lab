package com.acme.warehouse;

import java.util.List;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/warehouses")
public class WarehouseController {

    @GetMapping
    public List<String> listWarehouses() {
        return List.of("WH-NORTH", "WH-SOUTH");
    }

    @PostMapping
    public String registerWarehouse() {
        return "created";
    }

    // Seeded orphan endpoint: no consumer calls DELETE /api/v1/warehouses/legacy-sync
    @DeleteMapping("/legacy-sync")
    public void purgeLegacySync() {
    }
}
