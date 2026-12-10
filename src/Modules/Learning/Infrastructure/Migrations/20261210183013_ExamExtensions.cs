using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Learning.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class ExamExtensions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "ExtraMinutes",
                schema: "learning",
                table: "ExamSeats",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateTable(
                name: "ExamExtensions",
                schema: "learning",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ExamId = table.Column<Guid>(type: "uuid", nullable: false),
                    SeatId = table.Column<Guid>(type: "uuid", nullable: false),
                    Minutes = table.Column<int>(type: "integer", nullable: false),
                    ByOwnerId = table.Column<string>(type: "character varying(450)", maxLength: 450, nullable: false),
                    At = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ExamExtensions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ExamExtensions_ExamSeats_SeatId",
                        column: x => x.SeatId,
                        principalSchema: "learning",
                        principalTable: "ExamSeats",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ExamExtensions_Exams_ExamId",
                        column: x => x.ExamId,
                        principalSchema: "learning",
                        principalTable: "Exams",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ExamExtensions_ExamId",
                schema: "learning",
                table: "ExamExtensions",
                column: "ExamId");

            migrationBuilder.CreateIndex(
                name: "IX_ExamExtensions_SeatId",
                schema: "learning",
                table: "ExamExtensions",
                column: "SeatId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ExamExtensions",
                schema: "learning");

            migrationBuilder.DropColumn(
                name: "ExtraMinutes",
                schema: "learning",
                table: "ExamSeats");
        }
    }
}
