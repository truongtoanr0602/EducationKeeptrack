using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace ApiTests;

public sealed partial class TuitionTests
{
    private static async Task<JsonElement> Stats(HttpClient client, string month, string? classId = null)
    {
        var response = await client.GetAsync($"/api/billing/stats?month={month}" + (classId is null ? "" : $"&classId={classId}"));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    [Fact]
    public async Task Thong_ke_matches_the_month_summary_and_counts_teaching_time_absences_and_new_students_of_every_class()
    {
        await using var isolated = new TestApplication(); await isolated.InitializeAsync();
        var (client, classId, studentId) = await PaymentSetup(isolated);
        using (client)
        {
            foreach (var date in new[] { "2026-10-03", "2026-10-04", "2026-10-05" }) await Session(client, classId, studentId, date, mark: "absent");
            await Session(client, classId, studentId, "2026-10-06", status: "cancelled", mark: "unmarked");
            await Ready(client, classId);
            await Receive(client, classId, studentId, "300000", "2026-10-20");
            await Receive(client, classId, studentId, "100000", "2026-09-30");

            // A class with sessions but no rate still has teaching time and students.
            var other = await (await TestApplication.Post(client, "/api/classes", new { name = "Lý chưa giá", subject = "Lý" })).Content.ReadFromJsonAsync<JsonElement>();
            var otherId = other.GetProperty("id").GetString()!;
            var binh = (await (await TestApplication.Post(client, "/api/students", new { name = "Bình" })).Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;
            Assert.Equal(HttpStatusCode.Created, (await TestApplication.Post(client, $"/api/classes/{otherId}/enrollments", new { studentId = binh, startDate = "2026-10-10" })).StatusCode);
            await Session(client, otherId, binh, "2026-10-12");

            var summary = await client.GetFromJsonAsync<JsonElement>("/api/billing/summary?month=2026-10");
            var stats = await Stats(client, "2026-10");
            var month = stats.GetProperty("thisMonth");
            Assert.Equal(summary.GetProperty("feesVnd").GetString(), month.GetProperty("feesVnd").GetString());
            Assert.Equal(summary.GetProperty("receivedVnd").GetString(), month.GetProperty("receivedVnd").GetString());
            Assert.Equal(summary.GetProperty("debtVnd").GetString(), stats.GetProperty("debtVnd").GetString());
            Assert.Equal("300000", month.GetProperty("receivedVnd").GetString());
            Assert.Equal("2026-09", stats.GetProperty("previousMonth").GetProperty("month").GetString());
            Assert.Equal("100000", stats.GetProperty("previousMonth").GetProperty("receivedVnd").GetString());
            var months = stats.GetProperty("months");
            Assert.Equal(6, months.GetArrayLength());
            Assert.Equal("2026-05", months[0].GetProperty("month").GetString());
            Assert.Equal("2026-10", months[5].GetProperty("month").GetString());

            // Held sessions only: 4 in Toán and 1 in Lý, one hour each; the cancelled one is counted apart.
            Assert.Equal(5, stats.GetProperty("sessionsHeld").GetInt32());
            Assert.Equal(300, stats.GetProperty("minutes").GetInt32());
            var fees = decimal.Parse(month.GetProperty("feesVnd").GetString()!);
            Assert.Equal(Math.Round(fees / 5, 0, MidpointRounding.AwayFromZero).ToString("0"), stats.GetProperty("feePerHourVnd").GetString());
            var classes = stats.GetProperty("classes").EnumerateArray().ToDictionary(x => x.GetProperty("classId").GetString()!);
            Assert.Equal(2, classes.Count);
            Assert.Equal(1, classes[classId].GetProperty("sessionsCancelled").GetInt32());
            Assert.Equal(1, classes[otherId].GetProperty("sessionsHeld").GetInt32());
            Assert.Equal("0", classes[otherId].GetProperty("feesVnd").GetString());
            Assert.Equal(JsonValueKind.Null, classes[otherId].GetProperty("feePerHourVnd").ValueKind);

            var absence = Assert.Single(stats.GetProperty("absences").EnumerateArray());
            Assert.Equal(studentId, absence.GetProperty("studentId").GetString());
            Assert.Equal(3, absence.GetProperty("absent").GetInt32());
            Assert.Equal(4, absence.GetProperty("held").GetInt32());
            Assert.Equal(2, stats.GetProperty("joined").GetArrayLength());
            Assert.Equal(0, stats.GetProperty("left").GetArrayLength());

            var one = await Stats(client, "2026-10", otherId);
            Assert.Equal(otherId, Assert.Single(one.GetProperty("classes").EnumerateArray()).GetProperty("classId").GetString());
            Assert.Equal(0, one.GetProperty("absences").GetArrayLength());
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/billing/stats?month=2026-10&classId={Guid.NewGuid()}")).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/billing/stats?month=10-2026")).StatusCode);
            using var anonymous = isolated.Client();
            Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/billing/stats?month=2026-10")).StatusCode);
        }
    }
}
