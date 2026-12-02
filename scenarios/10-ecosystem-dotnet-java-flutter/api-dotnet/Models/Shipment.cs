using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.EntityFrameworkCore;

namespace Fulfillment.Models;

public enum ShipmentStatus
{
    Pending,
    InTransit,
    Delivered
}

[Table("shipments")]
public class Shipment
{
    public int Id { get; set; }
    [ForeignKey("WarehouseId")]
    public int WarehouseId { get; set; }
    public string TrackingCode { get; set; } = string.Empty;
    public ShipmentStatus Status { get; set; }
}

public record ShipmentDto(int Id, string TrackingCode, string Status);

public class CreateShipmentRequest
{
    public string TrackingCode { get; set; } = string.Empty;
    public int WarehouseId { get; set; }
}

public class FulfillmentDbContext : DbContext
{
    public DbSet<Shipment> Shipments { get; set; } = null!;
}
