using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace ApiTests;

// How the money arrived (cash or transfer): recorded with the receipt, part of its replay identity, carried by a
// replacement unless changed, refused on a cancel, and listed by the debt screen's "all students" view.
public sealed partial class TuitionTests
{
    [Fact]
    public async Task Receipt_method_is_recorded_validated_part_of_replay_and_carried_by_a_replacement()
    {
        var (client, classId, studentId) = await PaymentSetup();
        using (client)
        {
            var path = $"/api/billing/classes/{classId}/payments";
            var version = (await Payments(client, classId)).GetProperty("version").GetInt64();
            var bad = await TestApplication.Post(client, path, new { studentId, amountVnd = "100000", receivedOn = "2026-11-05", idempotencyKey = Guid.NewGuid(), version, method = "cheque" });
            Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);

            var key = Guid.NewGuid();
            var created = await TestApplication.Post(client, path, new { studentId, amountVnd = "200000", receivedOn = "2026-11-05", idempotencyKey = key, version, method = "transfer" });
            Assert.Equal(HttpStatusCode.Created, created.StatusCode);
            var receipt = await created.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("transfer", receipt.GetProperty("method").GetString());
            // The same key with another method is a different request, not a replay.
            var other = await TestApplication.Post(client, path, new { studentId, amountVnd = "200000", receivedOn = "2026-11-05", idempotencyKey = key, version, method = "cash" });
            Assert.Equal(HttpStatusCode.Conflict, other.StatusCode);

            var id = receipt.GetProperty("id").GetGuid();
            version = (await Payments(client, classId)).GetProperty("version").GetInt64();
            var cancelWithMethod = await TestApplication.Post(client, $"{path}/{id}/corrections", new { action = "cancel", reason = "x", idempotencyKey = Guid.NewGuid(), version, method = "cash" });
            Assert.Equal(HttpStatusCode.BadRequest, cancelWithMethod.StatusCode);
            var replaced = await TestApplication.Post(client, $"{path}/{id}/corrections", new { action = "replace", amountVnd = "150000", receivedOn = "2026-11-05", reason = "Sai số tiền", idempotencyKey = Guid.NewGuid(), version });
            Assert.Equal(HttpStatusCode.OK, replaced.StatusCode);
            var receipts = (await Payments(client, classId)).GetProperty("students")[0].GetProperty("receipts").EnumerateArray().ToArray();
            var replacement = receipts.Single(x => x.GetProperty("status").GetString() == "active");
            Assert.Equal("transfer", replacement.GetProperty("method").GetString());
            Assert.Equal("150000", replacement.GetProperty("amountVnd").GetString());

            // A receipt recorded without a method stays without one: it is not guessed as cash.
            var plain = await Receive(client, classId, studentId, "50000");
            Assert.Equal(JsonValueKind.Null, plain.GetProperty("method").ValueKind);
        }
    }

    [Fact]
    public async Task Debt_list_can_include_students_who_owe_nothing()
    {
        var (client, classId, studentId) = await PaymentSetup();
        using (client)
        {
            await Receive(client, classId, studentId, "500000");
            var owing = await client.GetFromJsonAsync<JsonElement>("/api/billing/debts?month=2026-10");
            Assert.Equal(0, owing.GetProperty("count").GetInt32());
            var all = await client.GetFromJsonAsync<JsonElement>("/api/billing/debts?month=2026-10&show=all");
            Assert.Equal(1, all.GetProperty("count").GetInt32());
            Assert.Equal("0", all.GetProperty("items")[0].GetProperty("totalDebtVnd").GetString());
            Assert.Equal(studentId, all.GetProperty("items")[0].GetProperty("studentId").GetString());
        }
    }
}
