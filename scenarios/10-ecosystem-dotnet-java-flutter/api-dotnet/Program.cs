using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;

var builder = WebApplication.CreateBuilder(args);
var _connStr = builder.Configuration.GetConnectionString("DefaultConnection");
var app = builder.Build();

app.MapGet("/health", () => Results.Ok(new { status = "ok" }));
// Seeded orphan endpoint: never called by mobile-flutter
app.MapGet("/api/v1/legacy/shipments-csv", () => Results.Ok(new { exported = true }));

app.MapControllers();
app.Run();
