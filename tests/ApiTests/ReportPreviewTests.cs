using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace ApiTests;

public sealed class ReportPreviewTests(TestApplication app) : IClassFixture<TestApplication>
{
    [Fact]
    public async Task Preview_respects_configured_expiry_and_only_counts_enrolled_sessions()
    {
        await using var isolated=new TestApplication { ReportPreviewMinutes=1 }; await isolated.InitializeAsync();
        var (client,_,classId,_,_)=await ReportingFixture.Setup(isolated);
        using(client)
        {
            var student=await (await TestApplication.Post(client,"/api/students",new{name="Vào lớp giữa tháng"})).Content.ReadFromJsonAsync<JsonElement>();
            var id=student.GetProperty("id").GetGuid();
            await TestApplication.Post(client,$"/api/classes/{classId}/enrollments",new{studentId=id,startDate="2026-10-15"});
            await TestApplication.Post(client,$"/api/classes/{classId}/sessions",new{date="2026-10-02",startTime="18:00:00",endTime="19:00:00",kind="regular"});
            await ReportingFixture.Payments(client,classId);
            var response=await TestApplication.Post(client,$"/api/reporting/classes/{classId}/students/{id}/months/2026-10/previews",new{});
            Assert.Equal(HttpStatusCode.OK,response.StatusCode); var preview=await response.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Empty(preview.GetProperty("sources").GetProperty("classroom").GetProperty("sessions").EnumerateArray());
            Assert.Equal(isolated.Clock.GetUtcNow().AddMinutes(1),preview.GetProperty("expiresAt").GetDateTimeOffset());
        }
    }
    [Fact]
    public async Task The_editable_page_marks_the_teacher_slots_stores_nothing_and_the_pdf_page_has_no_marks()
    {
        var (client,path,_,_,_)=await ReportingFixture.Setup(app);
        using(client)
        {
            var page=await client.GetAsync(path+"/page");
            Assert.Equal(HttpStatusCode.OK,page.StatusCode);
            var csp=string.Join(";",page.Headers.GetValues("Content-Security-Policy"));
            Assert.Contains("script-src 'none'",csp); Assert.Contains("frame-ancestors 'self'",csp); Assert.DoesNotContain("sandbox",csp);
            var html=WebUtility.HtmlDecode(await page.Content.ReadAsStringAsync());
            foreach(var slot in new[]{"header","comment","roadmap"}) Assert.Contains($"data-slot='{slot}'",html);
            Assert.Contains("data-source='attendance'",html); Assert.Contains("data-source='fees'",html);
            Assert.Contains("Bấm để viết nhận xét cho phụ huynh",html);
            Assert.DoesNotContain("<script",html,StringComparison.OrdinalIgnoreCase);

            var draft=await client.GetFromJsonAsync<JsonElement>(path+"/draft");
            Assert.Equal(HttpStatusCode.OK,(await TestApplication.Put(client,path+"/draft",new{displayName=(string?)null,parentDisplayName=(string?)null,contactDisplay=(string?)null,comment="Em tiến bộ rõ",roadmap="",emoji="none",version=draft.GetProperty("version").GetInt64()})).StatusCode);
            html=WebUtility.HtmlDecode(await client.GetStringAsync(path+"/page"));
            Assert.Contains("Em tiến bộ rõ",html); Assert.Contains("Bấm để viết lộ trình tháng tới",html);

            // The PDF and the PNG use the plain page: no slot marks, no placeholders, an empty roadmap left out.
            var preview=await (await TestApplication.Post(client,path+"/previews",new{})).Content.ReadFromJsonAsync<JsonElement>();
            var plain=WebUtility.HtmlDecode(await client.GetStringAsync(path+$"/previews/{preview.GetProperty("id").GetGuid()}/html"));
            Assert.Contains("Em tiến bộ rõ",plain);
            Assert.DoesNotContain("data-slot",plain); Assert.DoesNotContain("data-source",plain); Assert.DoesNotContain("Bấm để viết",plain); Assert.DoesNotContain("Lộ trình tháng tới",plain);
        }
    }
    [Fact]
    public async Task Report_payment_table_says_how_each_receipt_arrived()
    {
        var (client,path,classId,studentId,_)=await ReportingFixture.Setup(app);
        using(client)
        {
            var billing=$"/api/billing/classes/{classId}";
            Assert.Equal(HttpStatusCode.Created,(await TestApplication.Post(client,billing+"/rates",new{effectiveFrom="2026-10-01",unitPriceVnd="500000",version=0})).StatusCode);
            await ReportingFixture.Session(client,classId,studentId,"2026-10-02"); await ReportingFixture.Payments(client,classId);
            var version=(await ReportingFixture.Payments(client,classId)).GetProperty("version").GetInt64();
            Assert.Equal(HttpStatusCode.Created,(await TestApplication.Post(client,billing+"/payments",new{studentId,amountVnd="300000",receivedOn="2026-10-05",idempotencyKey=Guid.NewGuid(),version,method="transfer"})).StatusCode);
            version=(await ReportingFixture.Payments(client,classId)).GetProperty("version").GetInt64();
            Assert.Equal(HttpStatusCode.Created,(await TestApplication.Post(client,billing+"/payments",new{studentId,amountVnd="100000",receivedOn="2026-10-06",idempotencyKey=Guid.NewGuid(),version})).StatusCode);
            var preview=await (await TestApplication.Post(client,path+"/previews",new{})).Content.ReadFromJsonAsync<JsonElement>();
            var html=WebUtility.HtmlDecode(await client.GetStringAsync(path+$"/previews/{preview.GetProperty("id").GetGuid()}/html"));
            Assert.Contains("Hình thức",html); Assert.Contains("Chuyển khoản",html);
            // A receipt recorded without a method is not presented as cash.
            Assert.Contains("Không ghi",html); Assert.DoesNotContain("Tiền mặt",html);
            // One A4 layout everywhere: a phone shows the page zoomed out instead of reflowing it into one column,
            // so a PDF saved from the phone matches the one the server makes.
            Assert.Contains("content='width=794'",html); Assert.DoesNotContain("max-width:640px",html);
        }
    }
    [Fact]
    public async Task Preview_finance_does_not_collect_future_period_and_retains_source_version()
    {
        var (client,path,classId,studentId,_)=await ReportingFixture.Setup(app);
        using(client)
        {
            var billing=$"/api/billing/classes/{classId}";
            foreach(var (month,amount,version) in new[]{("10","500000",0),("11","900000",1),("12","300000",2)})
            {
                Assert.Equal(HttpStatusCode.Created,(await TestApplication.Post(client,billing+"/rates",new{effectiveFrom=$"2026-{month}-01",unitPriceVnd=amount,version})).StatusCode);
                await ReportingFixture.Session(client,classId,studentId,$"2026-{month}-02"); await ReportingFixture.Payments(client,classId);
            }
            var payments=await ReportingFixture.Payments(client,classId);
            Assert.Equal(HttpStatusCode.Created,(await TestApplication.Post(client,billing+"/payments",new{studentId,amountVnd="700000",receivedOn="2026-11-05",idempotencyKey=Guid.NewGuid(),version=payments.GetProperty("version").GetInt64()})).StatusCode);
            var response=await TestApplication.Post(client,path.Replace("2026-10","2026-11")+"/previews",new{}); Assert.Equal(HttpStatusCode.OK,response.StatusCode);
            var preview=await response.Content.ReadFromJsonAsync<JsonElement>(); Assert.Equal("700000",preview.GetProperty("totalDueVnd").GetString());
            var finance=preview.GetProperty("sources").GetProperty("billing").GetProperty("finance");
            Assert.Equal("0",finance.GetProperty("oldDebtVnd").GetString()); Assert.Equal("900000",finance.GetProperty("periodFeesVnd").GetString());
            Assert.Equal("200000",finance.GetProperty("periodPaidVnd").GetString()); Assert.Equal("700000",finance.GetProperty("periodDebtVnd").GetString());
        }
    }
    [Fact]
    public async Task Preview_rejects_changed_sources_pending_fees_and_missing_rate()
    {
        var (client,path,classId,studentId,_)=await ReportingFixture.Setup(app);
        using(client)
        {
            await ReportingFixture.Session(client,classId,studentId,"2026-10-03");
            Assert.Equal(HttpStatusCode.Conflict,(await TestApplication.Post(client,path+"/previews",new{})).StatusCode);
            await ReportingFixture.Payments(client,classId);
            Assert.Equal(HttpStatusCode.Conflict,(await TestApplication.Post(client,path+"/previews",new{})).StatusCode);
        }
    }
    [Fact]
    public async Task Preview_changes_when_new_assessment_profile_or_recipient_changes()
    {
        var (client,path,classId,studentId,_)=await ReportingFixture.Setup(app);
        using(client)
        {
            async Task<string> Stamp() { var r=await TestApplication.Post(client,path+"/previews",new{}); Assert.Equal(HttpStatusCode.OK,r.StatusCode);return (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("sourceStamp").GetString()!; }
            var first=await Stamp(); Assert.Equal(first,await Stamp());
            await TestApplication.Post(client,$"/api/learning/classes/{classId}/assessments",new{title="Bài mới",date="2026-10-06",defaultMethod="manual"});
            var second=await Stamp();Assert.NotEqual(first,second);
            await ReportingFixture.Put(client,$"/api/students/{studentId}",new{name="An đổi tên",version=1});var third=await Stamp();Assert.NotEqual(second,third);
            await TestApplication.Post(client,"/api/billing/recipient",new{bankBin="970415",bankName="VietinBank",accountNo="123456789",accountName="NGUYEN VAN AN",version=0});Assert.NotEqual(third,await Stamp());
        }
    }
    [Fact]
    public async Task Preview_uses_confirmed_results_and_exact_month_obligations()
    {
        var (client,path,classId,studentId,_) = await ReportingFixture.Setup(app);
        using(client)
        {
            var learning=$"/api/learning/classes/{classId}/assessments";
            var assessment=await (await TestApplication.Post(client,learning,new { title="Phân số",date="2026-10-05",defaultMethod="manual" })).Content.ReadFromJsonAsync<JsonElement>();
            var id=assessment.GetProperty("id").GetGuid();
            Assert.Equal(HttpStatusCode.OK,(await ReportingFixture.Put(client,$"{learning}/{id}/submissions/{studentId}",new { status="assessed",completion=75,correctness=50,version=1,confirm=true })).StatusCode);
            Assert.Equal(HttpStatusCode.OK,(await ReportingFixture.Put(client,$"{learning}/{id}/submissions/{studentId}",new { status="assessed",completion=25,correctness=25,version=2,confirm=false })).StatusCode);
            var response=await TestApplication.Post(client,path+"/previews",new {}); Assert.Equal(HttpStatusCode.OK,response.StatusCode);
            var preview=await response.Content.ReadFromJsonAsync<JsonElement>();
            var sources=preview.GetProperty("sources");
            var result=Assert.Single(sources.GetProperty("learning").GetProperty("assessments").EnumerateArray());
            Assert.Equal(75,result.GetProperty("completion").GetInt32()); Assert.Equal(50,result.GetProperty("correctness").GetInt32());
            Assert.Equal("0",preview.GetProperty("totalDueVnd").GetString());
            Assert.True(preview.GetProperty("isExportable").GetBoolean());
        }
    }
}
