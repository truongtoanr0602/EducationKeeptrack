using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Billing.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class PaymentQrMode : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "QrMode",
                schema: "billing",
                table: "PaymentRecipient",
                type: "character varying(10)",
                maxLength: 10,
                nullable: false,
                defaultValue: "vietqr");

            migrationBuilder.AddCheckConstraint(
                name: "CK_PaymentRecipient_QrMode",
                schema: "billing",
                table: "PaymentRecipient",
                sql: "\"QrMode\" IN ('vietqr', 'static') AND (\"QrMode\" = 'vietqr' OR \"StaticQr\" IS NOT NULL)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_PaymentRecipient_QrMode",
                schema: "billing",
                table: "PaymentRecipient");

            migrationBuilder.DropColumn(
                name: "QrMode",
                schema: "billing",
                table: "PaymentRecipient");
        }
    }
}
