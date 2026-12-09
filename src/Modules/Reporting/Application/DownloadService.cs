using EducationKeeptrack.Contracts;
using EducationKeeptrack.Reporting.Infrastructure;
using Microsoft.Extensions.Options;

namespace EducationKeeptrack.Reporting.Application;

/// <param name="ImageUrl">PNG of page 1, for exports made since the image was added; null for older ones.</param>
public record DownloadLinkView(string Url,DateTimeOffset ExpiresAt,string? ImageUrl=null);
public record ReportFile(Stream Stream,string FileName,long ByteLength,string ContentType="application/pdf");
public sealed class DownloadService(IReportingRepository repository,IReportObjectStore store,DownloadTokens tokens,IAccountAccess access,TimeProvider clock,IOptions<ReportingOptions> options)
{
    public async Task<ReportResult<DownloadLinkView>> IssueAsync(ReportScope scope,Guid id,CancellationToken ct)
    {
        var export=await repository.ExportAsync(scope,id,ct);
        if(export is null) return new(null,404);
        if(!(await access.GetAsync(scope.OwnerId,ct)).CanRead) return new(null,403);
        if(export.State!="ready") return new(null,409,Message:"PDF chưa sẵn sàng.");
        var expires=clock.GetUtcNow().AddMinutes(Math.Clamp(options.Value.DownloadMinutes,1,30));
        var token=tokens.Issue(scope.OwnerId,id,expires);
        var file=$"/api/reporting/classes/{scope.ClassId}/students/{scope.StudentId}/months/{scope.Month:yyyy-MM}/exports/{id}/file?token={Uri.EscapeDataString(token)}";
        return new(new(file,expires,export.ImageKey is null ? null : file+"&image=true"));
    }
    public async Task<ReportResult<ReportFile>> OpenAsync(ReportScope scope,Guid id,string token,bool image,CancellationToken ct)
    {
        var export=await repository.ExportAsync(scope,id,ct);
        if(export is null) return new(null,404);
        if(!tokens.Validate(token,scope.OwnerId,id,clock.GetUtcNow()) || !(await access.GetAsync(scope.OwnerId,ct)).CanRead) return new(null,403);
        if(export.State!="ready" || export.ObjectKey is null) return new(null,409,Message:"PDF chưa sẵn sàng.");
        if(image && export.ImageKey is null) return new(null,404,Message:"Bản xuất này chỉ có PDF. Xuất lại để có ảnh.");
        try
        {
            var stream=await store.OpenAsync(image ? export.ImageKey! : export.ObjectKey,ct);
            if(!(await access.GetAsync(scope.OwnerId,ct)).CanRead || !tokens.Validate(token,scope.OwnerId,id,clock.GetUtcNow())) { await stream.DisposeAsync(); return new(null,403); }
            return image ? new(new(stream,$"bao-cao-{scope.Month:yyyy-MM}-{scope.StudentId:N}.png",-1,"image/png"))
                : new(new(stream,$"bao-cao-{scope.Month:yyyy-MM}-{scope.StudentId:N}.pdf",export.ByteLength));
        }
        catch(ReportStorageException e) { return new(null,503,Message:e.Message); }
    }
}
