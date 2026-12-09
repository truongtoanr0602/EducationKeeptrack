using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace ApiTests;

public sealed partial class TuitionTests
{
    [Fact]
    public async Task Debt_list_spans_the_owners_classes_tracks_receipts_and_hides_other_teachers()
    {
        var (client, classId, studentId) = await PaymentSetup();
        var (other, otherClass, _) = await PaymentSetup();
        using (client) using (other)
        {
            var first = await client.GetFromJsonAsync<JsonElement>("/api/billing/debts?month=2026-10");
            Assert.Equal("500000", first.GetProperty("totalDebtVnd").GetString());
            Assert.Equal(1, first.GetProperty("count").GetInt32());
            var item = first.GetProperty("items")[0];
            Assert.Equal(classId, item.GetProperty("classId").GetString());
            Assert.Equal(studentId, item.GetProperty("studentId").GetString());
            Assert.Equal("500000", item.GetProperty("totalDebtVnd").GetString());
            Assert.DoesNotContain(first.GetProperty("classes").EnumerateArray(), x => x.GetProperty("classId").GetString() == otherClass);

            var version = (await Payments(client, classId)).GetProperty("version").GetInt64();
            Assert.Equal(version, item.GetProperty("version").GetInt64());
            Assert.Equal(HttpStatusCode.Created, (await TestApplication.Post(client, $"/api/billing/classes/{classId}/payments", new { studentId, amountVnd = "300000", receivedOn = "2026-11-05", idempotencyKey = Guid.NewGuid(), version })).StatusCode);
            var partial = await client.GetFromJsonAsync<JsonElement>($"/api/billing/debts?month=2026-10&classId={classId}");
            Assert.Equal("200000", partial.GetProperty("totalDebtVnd").GetString());
            Assert.Equal("200000", partial.GetProperty("items")[0].GetProperty("totalDebtVnd").GetString());

            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/billing/debts?month=2026-10&classId={otherClass}")).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/billing/debts?month=2026-10&pageSize=0")).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/billing/debts?month=2026-10&page=0")).StatusCode);
        }
    }

    [Fact]
    public async Task Debt_list_requires_a_signed_in_teacher()
    {
        using var anonymous = app.Client();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/billing/debts?month=2026-10")).StatusCode);
    }
}

public sealed partial class TuitionTests
{
    [Fact]
    public async Task Month_summary_combines_fees_cash_debt_and_attendance_for_the_owner_only()
    {
        var (client, classId, studentId) = await PaymentSetup();
        var (other, _, _) = await PaymentSetup();
        using (client) using (other)
        {
            var version = (await Payments(client, classId)).GetProperty("version").GetInt64();
            Assert.Equal(HttpStatusCode.Created, (await TestApplication.Post(client, $"/api/billing/classes/{classId}/payments", new { studentId, amountVnd = "200000", receivedOn = "2026-10-20", idempotencyKey = Guid.NewGuid(), version })).StatusCode);

            var money = await client.GetFromJsonAsync<JsonElement>("/api/billing/summary?month=2026-10");
            Assert.Equal("500000", money.GetProperty("feesVnd").GetString());
            Assert.Equal("200000", money.GetProperty("receivedVnd").GetString());
            Assert.Equal("300000", money.GetProperty("debtVnd").GetString());
            Assert.Single(money.GetProperty("classes").EnumerateArray());
            var november = await client.GetFromJsonAsync<JsonElement>("/api/billing/summary?month=2026-11");
            Assert.Equal("0", november.GetProperty("receivedVnd").GetString());
            Assert.Equal("300000", november.GetProperty("debtVnd").GetString());

            var attendance = await client.GetFromJsonAsync<JsonElement>("/api/reports/attendance?month=2026-10");
            Assert.Equal(1, attendance.GetProperty("held").GetInt32());
            Assert.Equal(1, attendance.GetProperty("present").GetInt32());
            Assert.Equal(0, attendance.GetProperty("absent").GetInt32());
            Assert.Equal(1.0, attendance.GetProperty("attendanceRate").GetDouble());
            Assert.Equal(JsonValueKind.Null, (await client.GetFromJsonAsync<JsonElement>("/api/reports/attendance?month=2026-09")).GetProperty("attendanceRate").ValueKind);

            Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/billing/summary?month=oops")).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/reports/attendance?month=oops")).StatusCode);
        }
    }
}

public sealed partial class TuitionTests
{
    [Fact]
    public async Task Unpriced_names_the_first_class_without_a_rate_for_the_owner_only()
    {
        var (client, _, _) = await PaymentSetup();
        var (other, _, _) = await PaymentSetup();
        using (client) using (other)
        {
            // Every class of this teacher has a rate.
            var none = await client.GetFromJsonAsync<JsonElement>("/api/billing/unpriced");
            Assert.Equal(JsonValueKind.Null, none.GetProperty("classId").ValueKind);

            var created = await TestApplication.Post(client, "/api/classes", new { name = "Lớp chưa đặt giá", subject = "Toán" });
            Assert.Equal(HttpStatusCode.Created, created.StatusCode);
            var unpricedId = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString();
            var found = await client.GetFromJsonAsync<JsonElement>("/api/billing/unpriced");
            Assert.Equal(unpricedId, found.GetProperty("classId").GetString());

            // Another teacher's classes never show up.
            var theirs = await other.GetFromJsonAsync<JsonElement>("/api/billing/unpriced");
            Assert.Equal(JsonValueKind.Null, theirs.GetProperty("classId").ValueKind);

            using var anonymous = app.Client();
            Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/billing/unpriced")).StatusCode);
        }
    }
}
