using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Billing.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class ReceiptMethod : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Method",
                schema: "billing",
                table: "Receipts",
                type: "character varying(10)",
                maxLength: 10,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_Receipt_Method",
                schema: "billing",
                table: "Receipts",
                sql: "\"Method\" IS NULL OR \"Method\" IN ('cash', 'transfer')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Receipt_Method",
                schema: "billing",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "Method",
                schema: "billing",
                table: "Receipts");
        }
    }
}
