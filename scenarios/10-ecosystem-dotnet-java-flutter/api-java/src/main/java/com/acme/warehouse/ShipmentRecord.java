package com.acme.warehouse;

import jakarta.persistence.Entity;
import jakarta.persistence.Table;

@Entity
@Table(name = "shipments")
public class ShipmentRecord {
    private Long id;
    private String trackingCode;
    private String warehouseCode;

    public Long getId() {
        return id;
    }

    public String getTrackingCode() {
        return trackingCode;
    }

    public String getWarehouseCode() {
        return warehouseCode;
    }
}
