using EducationKeeptrack.Contracts;
using EducationKeeptrack.Reporting.Domain;

namespace EducationKeeptrack.Reporting.Application;

/// <summary>The parent report. <paramref name="editable"/> marks the teacher's slots for the Báo cáo tháng screen (round 4,
/// Q21–Q22); the PDF, the PNG and the preview always use the plain output.</summary>
public interface IReportHtmlTemplate { string Render(ReportPreview preview, ReportPayment payment, bool editable = false); }
public interface IReportPdfRenderer
{
    Task<byte[]> RenderAsync(string html, CancellationToken ct);
    /// <summary>PNG of the element matched by <paramref name="selector"/>, laid out at <paramref name="width"/> CSS pixels.</summary>
    Task<byte[]> RenderImageAsync(string html, string selector, int width, CancellationToken ct);
}
public interface IReportObjectStore
{
    Task PutAsync(string key, byte[] pdf, CancellationToken ct);
    Task<Stream> OpenAsync(string key, CancellationToken ct);
}
public sealed class ReportStorageException(string message, Exception? inner = null) : Exception(message, inner);
public sealed class ReportRenderException(string message, Exception? inner = null) : Exception(message, inner);
