namespace CompliantDotnet.Migrations;

public sealed class Init20261202
{
    public void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "Prices",
            columns: table => new { Id = table.Column<long>(nullable: false) }
        );
    }

    public void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "Prices");
    }
}
