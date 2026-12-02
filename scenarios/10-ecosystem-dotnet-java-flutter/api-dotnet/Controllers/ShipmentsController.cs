using System.Collections.Generic;
using Fulfillment.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Fulfillment.Controllers;

[ApiController]
[Route("api/v1/[controller]")]
public class ShipmentsController : ControllerBase
{
    [Authorize]
    [HttpGet]
    [ProducesResponseType(typeof(ShipmentDto), StatusCodes.Status200OK)]
    public ActionResult<IEnumerable<ShipmentDto>> ListShipments()
    {
        return Ok(new List<ShipmentDto>());
    }

    [Authorize]
    [HttpPost]
    [ProducesResponseType(typeof(ShipmentDto), StatusCodes.Status201Created)]
    public ActionResult<ShipmentDto> CreateShipment([FromBody] CreateShipmentRequest request)
    {
        var created = new ShipmentDto(1, request.TrackingCode, ShipmentStatus.Pending.ToString());
        return Created($"/api/v1/shipments/{created.Id}", created);
    }

    [Authorize]
    [HttpGet("{id}")]
    [ProducesResponseType(typeof(ShipmentDto), StatusCodes.Status200OK)]
    public ActionResult<ShipmentDto> GetShipmentById(int id)
    {
        return Ok(new ShipmentDto(id, "TRK-100", ShipmentStatus.InTransit.ToString()));
    }
}
