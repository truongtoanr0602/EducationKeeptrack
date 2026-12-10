using System.Globalization;
using EducationKeeptrack.Contracts;
using EducationKeeptrack.Reporting.Domain;
using EducationKeeptrack.Reporting.Infrastructure;
using Microsoft.Extensions.Options;

namespace EducationKeeptrack.Reporting.Application;

public record PreviewView(Guid Id, long DraftVersion, string SourceStamp, DateTimeOffset ExpiresAt, bool IsExportable, string TotalDueVnd,
    IReadOnlyList<string> Warnings, ReportSourceSnapshot Sources);
public sealed class PreviewService(IReportingRepository repository, ReportSourceCoordinator coordinator, TimeProvider clock, IOptions<ReportingOptions> options)
{
    /// <summary>
    /// The page the teacher edits on the Báo cáo tháng screen (round 4, Q21–Q22): the same sources and draft as a preview, but
    /// nothing is stored. A preview is created only when the report is exported.
    /// </summary>
    public async Task<ReportResult<ReportPreview>> PageAsync(ReportScope scope, CancellationToken ct)
    {
        var sources = await coordinator.CaptureAsync(scope, ct); if (sources.Value is null) return new(null, sources.Status, sources.Errors, sources.Message);
        var draft = await repository.DraftAsync(scope, ct) ?? new(scope);
        return new(new ReportPreview(scope, DraftService.View(draft), sources.Value, clock.GetUtcNow(), options.Value.PreviewMinutes));
    }
    public async Task<ReportResult<PreviewView>> CreateAsync(ReportScope scope, CancellationToken ct)
    {
        var sources = await coordinator.CaptureAsync(scope, ct); if (sources.Value is null) return new(null, sources.Status, sources.Errors, sources.Message);
        var draft = await repository.DraftAsync(scope, ct) ?? new(scope);
        var preview = new ReportPreview(scope, DraftService.View(draft), sources.Value, clock.GetUtcNow(), options.Value.PreviewMinutes); repository.Add(preview); await repository.SaveAsync(ct);
        return new(new(preview.Id, draft.Version, sources.Value.Stamp, preview.ExpiresAt, true,
            (sources.Value.Billing.Finance.OldDebtVnd + sources.Value.Billing.Finance.PeriodDebtVnd).ToString("0", CultureInfo.InvariantCulture), [], sources.Value));
    }
}
