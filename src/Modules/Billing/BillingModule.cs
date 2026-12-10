using System.Security.Claims;
using EducationKeeptrack.Billing.Application;
using EducationKeeptrack.Billing.Domain;
using EducationKeeptrack.Billing.Infrastructure;
using EducationKeeptrack.Contracts;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
namespace EducationKeeptrack.Billing;

public static class BillingModule
{
    public static IServiceCollection AddBillingModule(this IServiceCollection services, string connection)
    {
        services.AddDbContext<BillingDatabase>(o => o.UseNpgsql(connection, p => p.MigrationsHistoryTable("__EFMigrationsHistory", "billing")));
        services.AddScoped<IBillingRepository, BillingRepository>(); services.AddScoped<BillingService>();
        services.AddScoped<PaymentService>(); services.AddScoped<DebtService>(); services.AddScoped<MonthSummaryService>(); services.AddScoped<StatsService>(); services.AddScoped<AdjustmentService>();
        services.AddScoped<StatisticsService>(); services.AddScoped<ReserveService>();
        services.AddScoped<IBillingReportSource, BillingReportSource>();
        services.AddScoped<PaymentQrService>(); services.AddScoped<ReminderService>();
        services.AddSingleton<IVietQrGenerator, LocalVietQrGenerator>();
        services.AddScoped<IClassroomChangeHandler, BillingClassroomHandler>(); services.AddHostedService<BillingWorker>();
        return services;
    }
    public static void MapBilling(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/billing/classes/{classId:guid}").RequireAuthorization(policy => policy.RequireRole("Teacher"));
        group.AddEndpointFilter(async (context, next) =>
        {
            var http = context.HttpContext;
            var access = await http.RequestServices.GetRequiredService<IAccountAccess>().GetAsync(Owner(http), http.RequestAborted);
            return (HttpMethods.IsGet(http.Request.Method) ? access.CanRead : access.CanWrite) ? await next(context)
                : Results.Json(new { message = access.Status == "expired" ? "Quyền sử dụng đã hết hạn. Bạn chỉ có thể xem học phí đã lưu." : "Tài khoản hiện không được truy cập học phí.", status = access.Status }, statusCode: 403);
        });
        group.MapGet("/rates", async (Guid classId, HttpContext http, BillingService service) => Respond(await service.RatesAsync(Owner(http), classId, http.RequestAborted)));
        group.MapPost("/rates", async (Guid classId, RateInput input, HttpContext http, BillingService service) =>
        {
            var result = await service.AddRateAsync(Owner(http), classId, input, http.RequestAborted);
            return result.Failure is null ? Results.Created($"/api/billing/classes/{classId}/rates", result.Value) : Respond(result);
        });
        group.MapPost("/adjustments", async (Guid classId, AdjustmentInput input, HttpContext http, AdjustmentService service) =>
        {
            var result = await service.AddAsync(Owner(http), classId, input, http.RequestAborted);
            return result.Failure is null ? Results.Created($"/api/billing/classes/{classId}/tuition?month={input.Month}", result.Value) : Respond(result);
        });
        group.MapGet("/tuition", async (Guid classId, string month, HttpContext http, BillingService service) => Respond(await service.ReportAsync(Owner(http), classId, month, http.RequestAborted)));
        group.MapGet("/payments", async (Guid classId, string month, HttpContext http, PaymentService service) => Respond(await service.ReportAsync(Owner(http), classId, month, http.RequestAborted)));
        group.MapGet("/cashflow", async (Guid classId, string from, string to, HttpContext http, StatisticsService service) =>
            Respond(await service.CashflowAsync(Owner(http), classId, from, to, http.RequestAborted)));
        group.MapGet("/period-balances", async (Guid classId, string month, HttpContext http, StatisticsService service) =>
            Respond(await service.PeriodAsync(Owner(http), classId, month, http.RequestAborted)));
        group.MapPost("/payments/{receiptId:guid}/corrections", async (Guid classId, Guid receiptId, ReceiptCorrectionInput input, HttpContext http, PaymentService service) =>
            Respond(await service.CorrectAsync(Owner(http), classId, receiptId, input, http.RequestAborted)));
        group.MapGet("/reminders", async (Guid classId, string month, HttpContext http, ReminderService service) =>
            Respond(await service.ListAsync(Owner(http), classId, month, http.RequestAborted)));
        group.MapPost("/reminders", async (Guid classId, ReminderInput input, HttpContext http, ReminderService service) =>
        {
            var result = await service.AddAsync(Owner(http), classId, input, http.RequestAborted);
            return result.Failure is null ? Results.Created($"/api/billing/classes/{classId}/reminders?month={input.Month}", result.Value) : Respond(result);
        });
        group.MapPost("/transfer-request", async (Guid classId, TransferInput input, HttpContext http, PaymentQrService service) => Respond(await service.CreateAsync(Owner(http), classId, input, http.RequestAborted)));
        // Cross-class debts for the "Hóa đơn" screen; reading stays allowed after expiry like the class reports.
        var debts = endpoints.MapGroup("/api/billing/debts").RequireAuthorization(policy => policy.RequireRole("Teacher"));
        debts.AddEndpointFilter(async (context, next) =>
        {
            var http = context.HttpContext;
            var access = await http.RequestServices.GetRequiredService<IAccountAccess>().GetAsync(Owner(http), http.RequestAborted);
            return access.CanRead ? await next(context)
                : Results.Json(new { message = "Tài khoản hiện không được truy cập học phí.", status = access.Status }, statusCode: 403);
        });
        debts.MapGet("/", async (string month, Guid? classId, int? page, int? pageSize, string? show, HttpContext http, DebtService service) =>
            Respond(await service.ListAsync(Owner(http), month, classId, page ?? 1, pageSize ?? 50, http.RequestAborted, show == "all")));
        var summary = endpoints.MapGroup("/api/billing/summary").RequireAuthorization(policy => policy.RequireRole("Teacher"));
        summary.AddEndpointFilter(async (context, next) =>
        {
            var http = context.HttpContext;
            var access = await http.RequestServices.GetRequiredService<IAccountAccess>().GetAsync(Owner(http), http.RequestAborted);
            return access.CanRead ? await next(context)
                : Results.Json(new { message = "Tài khoản hiện không được truy cập học phí.", status = access.Status }, statusCode: 403);
        });
        // The first class without a fee rate, for the Hôm nay setup card; readable like the class fee screens.
        var unpriced = endpoints.MapGroup("/api/billing/unpriced").RequireAuthorization(policy => policy.RequireRole("Teacher"));
        unpriced.AddEndpointFilter(async (context, next) =>
        {
            var http = context.HttpContext;
            var access = await http.RequestServices.GetRequiredService<IAccountAccess>().GetAsync(Owner(http), http.RequestAborted);
            return access.CanRead ? await next(context)
                : Results.Json(new { message = "Tài khoản hiện không được truy cập học phí.", status = access.Status }, statusCode: 403);
        });
        unpriced.MapGet("/", async (HttpContext http, BillingService service) =>
            Results.Ok(await service.FirstUnpricedAsync(Owner(http), http.RequestAborted)));
        summary.MapGet("/", async (string month, HttpContext http, MonthSummaryService service) =>
            Respond(await service.MonthAsync(Owner(http), month, http.RequestAborted)));
        // Thống kê (round 4, Q6): one month across every class, or one class with ?classId=.
        var stats = endpoints.MapGroup("/api/billing/stats").RequireAuthorization(policy => policy.RequireRole("Teacher"));
        stats.AddEndpointFilter(async (context, next) =>
        {
            var http = context.HttpContext;
            var access = await http.RequestServices.GetRequiredService<IAccountAccess>().GetAsync(Owner(http), http.RequestAborted);
            return access.CanRead ? await next(context)
                : Results.Json(new { message = "Tài khoản hiện không được truy cập học phí.", status = access.Status }, statusCode: 403);
        });
        stats.MapGet("/", async (string month, Guid? classId, HttpContext http, StatsService service) =>
                Respond(await service.MonthAsync(Owner(http), month, classId, http.RequestAborted)));
        var recipient = endpoints.MapGroup("/api/billing/recipient").RequireAuthorization(policy => policy.RequireRole("Teacher"));
        recipient.AddEndpointFilter(async (context, next) =>
        {
            var http = context.HttpContext;
            var access = await http.RequestServices.GetRequiredService<IAccountAccess>().GetAsync(Owner(http), http.RequestAborted);
            return (HttpMethods.IsGet(http.Request.Method) ? access.CanRead : access.CanWrite) ? await next(context)
                : Results.Json(new { message = "Tài khoản hiện không được thay đổi thông tin nhận tiền." }, statusCode: 403);
        });
        recipient.MapGet("", async (HttpContext http, PaymentQrService service) => Respond(await service.RecipientAsync(Owner(http), http.RequestAborted)));
        recipient.MapPost("", async (RecipientInput input, HttpContext http, PaymentQrService service) => Respond(await service.SaveAsync(Owner(http), input, http.RequestAborted)))
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(1500000));
        recipient.MapPost("/sample-qr", async (SampleQrInput input, HttpContext http, PaymentQrService service) => Respond(await service.SampleAsync(Owner(http), input, http.RequestAborted)));
        group.MapGet("/reserve", async (Guid classId, string? month, HttpContext http, ReserveService service) => Respond(await service.ReportAsync(Owner(http), classId, month, http.RequestAborted)));
        group.MapPost("/reserve/uses", async (Guid classId, ReserveUseInput input, HttpContext http, ReserveService service) =>
        {
            var result = await service.UseAsync(Owner(http), classId, input, http.RequestAborted);
            return result.Failure is null ? Results.Created($"/api/billing/classes/{classId}/reserve", result.Value) : Respond(result);
        });
        group.MapPost("/reserve/uses/{useId:guid}/reversal", async (Guid classId, Guid useId, ReserveCorrectionInput input, HttpContext http, ReserveService service) =>
            Respond(await service.ReverseUseAsync(Owner(http), classId, useId, input, http.RequestAborted)));
        group.MapPost("/reserve/requests/{requestId:guid}/cancellation", async (Guid classId, Guid requestId, ReserveCorrectionInput input, HttpContext http, ReserveService service) =>
            Respond(await service.CancelAsync(Owner(http), classId, requestId, input, http.RequestAborted)));
        group.MapPost("/reserve/requests", async (Guid classId, ReserveRequestInput input, HttpContext http, ReserveService service) =>
        {
            var result = await service.RequestAsync(Owner(http), classId, input, http.RequestAborted);
            return result.Failure is null ? Results.Created($"/api/billing/classes/{classId}/reserve", result.Value) : Respond(result);
        });
        group.MapPost("/reserve/requests/{requestId:guid}/decision", async (Guid classId, Guid requestId, ReserveDecisionInput input, HttpContext http, ReserveService service) =>
            Respond(await service.DecideAsync(Owner(http), classId, requestId, input, http.RequestAborted)));
        group.MapPost("/payments", async (Guid classId, ReceiptInput input, HttpContext http, PaymentService service) =>
        {
            var result = await service.RecordAsync(Owner(http), classId, input, http.RequestAborted);
            return result.Failure is null ? Results.Created($"/api/billing/classes/{classId}/payments", result.Value) : Respond(result);
        });
    }
    private static string Owner(HttpContext http) => http.User.FindFirstValue(ClaimTypes.NameIdentifier)!;
    private static IResult Respond<T>(BillingResult<T> result) where T : class => result.Failure switch
    {
        BillingFailure.NotFound => Results.NotFound(), BillingFailure.Invalid => Results.ValidationProblem(result.Errors!),
        BillingFailure.Conflict => Results.Conflict(new { message = result.Message }), _ => Results.Ok(result.Value)
    };
}
