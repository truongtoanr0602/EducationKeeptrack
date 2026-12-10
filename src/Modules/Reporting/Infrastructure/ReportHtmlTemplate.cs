using System.Globalization;
using System.Net;
using System.Text;
using EducationKeeptrack.Contracts;
using EducationKeeptrack.Reporting.Application;
using EducationKeeptrack.Reporting.Domain;

namespace EducationKeeptrack.Reporting.Infrastructure;

/// <summary>
/// Parent-facing report. Page 1 (<c>.page1</c>) stands on its own: teachers send a screenshot of it on Zalo, so it carries the
/// student, attendance, results, the teacher's comment and roadmap, and the amount due with its QR. Page 2 holds the
/// reconciliation detail. Output is self-contained HTML/CSS because the renderer disables JavaScript and network.
/// </summary>
public sealed class ReportHtmlTemplate : IReportHtmlTemplate
{
    /// <summary>Selector of page 1, the part rendered as the PNG image of an export.</summary>
    public const string FirstPage = ".page1";
    /// <summary>Viewport width of the image: the A4 content box (210mm minus 2 × 14mm margins = 688px) plus the screen padding of
    /// <c>.page1</c>, so the image lays out like page 1 of the PDF.</summary>
    public const int ImageWidth = 736;
    private const int RecentResults = 4;
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");
    private static readonly Lazy<string> Fonts = new(() => Font("NotoSans", "NotoSans.ttf") + Font("NotoEmoji", "NotoEmoji.ttf"));
    private const string Css = """
        @page{size:A4}
        *{box-sizing:border-box}
        body{font-family:NotoSans,sans-serif;color:#13213a;font-size:13px;line-height:1.5;margin:0;background:#fff}
        @media screen{.page1,.detail{width:736px;margin:0 auto;padding:24px}.detail{border-top:2px dashed #d5deec}}
        .emoji{font-family:NotoEmoji,NotoSans}
        .head{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;border-bottom:3px solid #0f3a82;padding-bottom:8px}
        .head .month{font-size:12px;font-weight:700;color:#0f3a82;text-transform:uppercase;letter-spacing:.6px}
        .head h1{font-size:26px;line-height:1.2;margin:2px 0 0;color:#0f3a82}
        .head .sub{font-size:13px;color:#4a5870}
        .head .to{font-size:12px;color:#4a5870;text-align:right;max-width:45%;overflow-wrap:anywhere}
        .tiles{display:flex;gap:10px;margin:14px 0 10px}
        .tile{flex:1;border:1.5px solid #d5deec;border-radius:12px;padding:8px 12px}
        .tile span{display:block;font-size:12px;color:#4a5870}
        .tile b{display:block;font-size:22px;line-height:1.25;color:#0f3a82;font-variant-numeric:tabular-nums}
        .tile small{display:block;font-size:11px;color:#4a5870}
        .tile.ok{border-color:#9fd6b6}.tile.ok b{color:#0a6b3a}
        .tile.debt{border-color:#f3b48f}.tile.debt b{color:#c2410c}
        .days{display:flex;flex-wrap:wrap;gap:5px;align-items:center}
        .day{border-radius:999px;padding:1px 9px;font-size:12px;font-weight:700;background:#dcf3e5;color:#0a6b3a;font-variant-numeric:tabular-nums}
        .day.absent{background:#ffe3d3;color:#9a3412}.day.excused{background:#fff1c4;color:#6b4d00}.day.unmarked{background:#edf0f5;color:#4a5870}
        .legend{font-size:11px;color:#4a5870;margin-left:4px}
        h2{font-size:14px;color:#0f3a82;margin:14px 0 4px;text-transform:uppercase;letter-spacing:.4px}
        .text{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13.5px}
        .results{margin:0;padding:0;list-style:none}
        .results li{display:flex;justify-content:space-between;gap:10px;padding:3px 0;border-bottom:1px solid #edf0f5}
        .results .t{overflow-wrap:anywhere}.results .t small{color:#4a5870;margin-right:6px}
        .results b{white-space:nowrap;color:#0f3a82;font-variant-numeric:tabular-nums}
        .pay{display:flex;gap:16px;align-items:center;margin-top:16px;border:2px solid #f3b48f;border-radius:14px;padding:12px 16px;break-inside:avoid}
        .pay .qr{width:150px;height:150px;object-fit:contain;flex:none}
        .pay .info{flex:1;min-width:0}
        .pay .label{font-size:12px;color:#4a5870}
        .pay .amt{font-size:26px;font-weight:700;color:#c2410c;line-height:1.2;font-variant-numeric:tabular-nums}
        .pay dl{margin:6px 0 0;display:grid;grid-template-columns:auto 1fr;gap:1px 10px;font-size:13px}
        .pay dt{color:#4a5870}.pay dd{margin:0;font-weight:700;overflow-wrap:anywhere}
        .pay.paid{border-color:#9fd6b6;justify-content:center;font-size:16px;font-weight:700;color:#0a6b3a}
        .notice{padding:6px 10px;background:#fff3d7;border-radius:8px;margin:8px 0 0;font-size:12px}
        .foot{margin-top:14px;text-align:center;font-size:12px;color:#4a5870}
        .detail{break-before:page;font-size:11px}
        .detail h1{font-size:18px;color:#0f3a82;margin:0 0 4px}
        .detail h2{font-size:12px;margin:14px 0 5px}
        dl.kv{margin:0}
        .kv div{display:flex;justify-content:space-between;gap:8px;padding:2.5px 0;border-bottom:1px dashed #d5deec}
        .kv dt{color:#4a5870}.kv dd{margin:0;font-weight:600;text-align:right;overflow-wrap:anywhere}
        table{width:100%;border-collapse:collapse;table-layout:fixed}
        thead{display:table-header-group}
        tr{break-inside:avoid}
        th,td{padding:4px 7px;border-bottom:1px solid #d5deec;text-align:left;overflow-wrap:anywhere}
        th{background:#eef3fb;color:#0f3a82}
        small{font-size:10px;color:#4a5870}
        """;
    // Only in the editable page: the teacher's slots are outlined, empty ones say what goes there.
    private const string EditCss = """
        [data-slot]{outline:2px dashed #93a7d6;outline-offset:4px;border-radius:6px}
        .placeholder{color:#8a94a6;font-style:italic}
        """;

    private static string Font(string family, string name)
    {
        var assembly = typeof(ReportHtmlTemplate).Assembly;
        using var stream = assembly.GetManifestResourceStream(assembly.GetManifestResourceNames().Single(x => x.EndsWith("." + name, StringComparison.Ordinal)))!;
        using var memory = new MemoryStream(); stream.CopyTo(memory);
        return $"@font-face{{font-family:'{family}';src:url(data:font/ttf;base64,{Convert.ToBase64String(memory.ToArray())}) format('truetype');font-weight:100 900;}}";
    }

    public string Render(ReportPreview preview, ReportPayment payment, bool editable = false)
    {
        var content = preview.Content(); var draft = content.Draft; var sources = content.Sources; var c = sources.Classroom; var b = sources.Billing; var finance = b.Finance;
        var held = c.Sessions.Where(x => x.SessionStatus == "held" && x.Date.Year == preview.Month.Year && x.Date.Month == preview.Month.Month)
            .OrderBy(x => x.Date).ThenBy(x => x.StartTime).ToList();
        var present = held.Count(x => x.AttendanceStatus == "present"); var absent = held.Count(x => x.AttendanceStatus == "absent");
        var results = sources.Learning.Assessments.Where(x => x.HasConfirmedResult).OrderBy(x => x.Date).ToList();
        var scored = results.Where(x => x.Correctness is not null).ToList();
        var due = finance.OldDebtVnd + finance.PeriodDebtVnd;
        var html = new StringBuilder("<!doctype html><html lang='vi'><head><meta charset='utf-8'><meta name='viewport' content='width=794'><title>Báo cáo tháng</title><style>");
        html.Append(Fonts.Value).Append(Css).Append(editable ? EditCss : "").Append("</style></head><body><section class='page1'>");

        // Who and when.
        var parent = draft.ParentDisplayName ?? c.Profile.ParentName;
        var contact = draft.ContactDisplay ?? string.Join(" · ", new[] { c.Profile.Phone, c.Profile.Email }.Where(x => !string.IsNullOrWhiteSpace(x)));
        html.Append(editable ? "<header class='head' data-slot='header'>" : "<header class='head'>").Append("<div><div class='month'>Báo cáo tháng ").Append(preview.Month.ToString("MM/yyyy")).Append("</div><h1>");
        if (draft.Emoji != "none") html.Append("<span class='emoji'>").Append(E(draft.Emoji)).Append("</span> ");
        html.Append(E(draft.DisplayName ?? c.Profile.Name)).Append("</h1><div class='sub'>").Append(E(c.ClassName)).Append(" · ").Append(E(c.Subject)).Append("</div></div>");
        if (!string.IsNullOrWhiteSpace(parent) || !string.IsNullOrWhiteSpace(contact))
        {
            html.Append("<div class='to'>");
            if (!string.IsNullOrWhiteSpace(parent)) html.Append("Gửi phụ huynh <b>").Append(E(parent)).Append("</b>");
            if (!string.IsNullOrWhiteSpace(contact)) html.Append("<br>").Append(E(contact));
            html.Append("</div>");
        }
        html.Append("</header>");

        // The three numbers a parent looks for first.
        html.Append(editable ? "<div data-source='attendance'>" : "").Append("<div class='tiles'>")
            .Append(Tile("Chuyên cần", held.Count == 0 ? "—" : $"{present}/{held.Count} buổi", held.Count == 0 ? "Chưa có buổi học" : $"Vắng {absent}", ""));
        if (scored.Count > 0)
            html.Append(Tile("Kết quả", $"{Math.Round(scored.Average(x => x.Correctness!.Value))}% đúng", $"Trung bình {scored.Count} bài", ""));
        html.Append(due > 0 ? Tile("Cần đóng", Money(due), finance.OldDebtVnd > 0 ? $"Gồm nợ trước {Money(finance.OldDebtVnd)}" : "Học phí tháng này", "debt")
            : Tile("Học phí", "Đã đóng đủ", $"Tháng này {Money(finance.PeriodFeesVnd)}", "ok")).Append("</div>");

        html.Append("<div class='days'>");
        foreach (var s in held)
        {
            var kind = s.AttendanceStatus == "absent" ? (s.Excused ? "excused" : "absent") : s.AttendanceStatus == "present" ? "" : "unmarked";
            html.Append("<span class='day ").Append(kind).Append("'>").Append(s.Date.ToString("dd/MM")).Append("</span>");
        }
        if (held.Count > 0) html.Append("<span class='legend'>Xanh: có mặt · Cam: vắng · Vàng: có phép</span>");
        html.Append("</div>").Append(editable ? "</div>" : "");

        Slot(html, editable, "comment", "Nhận xét của giáo viên", draft.Comment, "Bấm để viết nhận xét cho phụ huynh");
        Slot(html, editable, "roadmap", "Lộ trình tháng tới", draft.Roadmap, "Bấm để viết lộ trình tháng tới");

        if (results.Count > 0)
        {
            html.Append("<h2>Kết quả gần đây</h2><ul class='results'>");
            foreach (var x in results.TakeLast(RecentResults))
            {
                html.Append("<li><span class='t'><small>").Append(x.Date.ToString("dd/MM")).Append("</small>").Append(E(x.Title)).Append("</span><b>");
                html.Append(x.Correctness is { } right ? $"Đúng {right}%" : x.Completion is { } done ? $"Hoàn thành {done}%" : "Đã chấm").Append("</b></li>");
            }
            html.Append("</ul>");
        }

        if (editable) html.Append("<div data-source='fees'>");
        PayBlock(html, payment, due);
        if (editable) html.Append("</div>");
        foreach (var warning in payment.Warnings) html.Append("<p class='notice'>").Append(E(warning)).Append("</p>");
        if (b.Status == "needs-review") html.Append("<p class='notice'>Có khoản tiền đang được giáo viên đối chiếu.</p>");
        html.Append("<div class='foot'>Chi tiết điểm danh và học phí ở trang sau. Phụ huynh có thắc mắc vui lòng liên hệ giáo viên của lớp.</div></section>");

        // Page 2: reconciliation detail.
        html.Append("<section class='detail'><h1>Chi tiết tháng ").Append(preview.Month.ToString("MM/yyyy")).Append("</h1><h2>Điểm danh từng buổi</h2>");
        Table(html, ["Ngày / Giờ", "Buổi học", "Điểm danh"], c.Sessions.Select(x => new[] { $"{x.Date:dd/MM/yyyy} {x.StartTime:HH:mm}", SessionStatus(x.SessionStatus), Attendance(x.AttendanceStatus) + (x.Excused ? " (có phép)" : "") }));
        html.Append("<h2>Học phí theo buổi</h2>"); Table(html, ["Ngày buổi học", "Đơn giá", "Phí buổi"], b.Fees.Select(x => new[] { x.Date.ToString("dd/MM/yyyy"), M(x.UnitPriceVnd), M(x.AmountVnd) }));
        if (b.Adjustments.Count > 0) { html.Append("<h2>Điều chỉnh học phí</h2>"); Table(html, ["Chiều", "Số tiền", "Lý do"], b.Adjustments.Select(x => new[] { x.Direction == "increase" ? "Tăng" : "Giảm", M(x.AmountVnd), x.Reason })); }
        html.Append("<h2>Đối chiếu số dư</h2><dl class='kv'>").Append(Kv("Đơn giá", UnitPrice(b.Fees))).Append(Kv("Học phí tháng sau điều chỉnh", M(finance.PeriodFeesVnd))).Append(Kv("Đã thanh toán kỳ", M(finance.PeriodPaidVnd)))
            .Append(Kv("Nợ trước tháng", M(finance.OldDebtVnd))).Append(Kv("Còn nợ tháng", M(finance.PeriodDebtVnd))).Append(Kv("Tiền chưa phân bổ", M(finance.UnallocatedVnd)))
            .Append(Kv("Tiền giữ để đối chiếu kỳ", M(finance.PeriodHeldVnd)));
        // Reserve lines appear only when a reserve exists or moved, so reports without reserves stay short.
        if (finance.ReserveOpeningVnd != 0 || finance.ReserveApprovedVnd != 0 || finance.ReserveUsedVnd != 0 || finance.ReserveCancelledVnd != 0 || finance.ReserveCarriedVnd != 0 || finance.ReserveAppliedVnd != 0)
        {
            html.Append(Kv("Bảo lưu đầu kỳ", M(finance.ReserveOpeningVnd))).Append(Kv("Bảo lưu mới duyệt trong tháng", M(finance.ReserveApprovedVnd))).Append(Kv("Bảo lưu đã dùng trong tháng", M(finance.ReserveUsedVnd)));
            if (finance.ReserveCancelledVnd != 0) html.Append(Kv("Bảo lưu đã hủy trong tháng", M(finance.ReserveCancelledVnd)));
            html.Append(Kv("Bảo lưu chuyển sang kỳ sau", M(finance.ReserveCarriedVnd))).Append(Kv("Đã khấu trừ bảo lưu vào học phí tháng này", M(finance.ReserveAppliedVnd)));
        }
        html.Append("</dl><h2>Phân bổ thanh toán</h2>"); Table(html, ["Ngày thực nhận", "Hình thức", "Kỳ được trả", "Phân bổ"], b.Allocations.Select(x => new[] { x.ReceivedOn.ToString("dd/MM/yyyy"),
            x.Method switch { "cash" => "Tiền mặt", "transfer" => "Chuyển khoản", _ => "Không ghi" }, x.Month, M(x.AmountVnd) }));
        html.Append("<p><small>Đối chiếu tại ").Append(E(sources.CapturedAt.ToOffset(TimeSpan.FromHours(7)).ToString("yyyy-MM-dd HH:mm:ss"))).Append(" giờ Việt Nam · Phiên bản học phí ").Append(b.Version)
            .Append(" · Bản nháp ").Append(draft.Version).Append(". Số liệu cho các kỳ tới tháng báo cáo, không gồm kỳ sau.</small></p></section></body></html>"); return html.ToString();
    }

    /// <summary>A comment or roadmap: left out of the PDF when empty; on the editable page always there, with a placeholder.</summary>
    private static void Slot(StringBuilder html, bool editable, string slot, string title, string text, string placeholder)
    {
        var empty = string.IsNullOrWhiteSpace(text);
        if (!editable) { if (!empty) html.Append("<h2>").Append(E(title)).Append("</h2><p class='text'>").Append(E(text.Trim())).Append("</p>"); return; }
        html.Append("<div data-slot='").Append(slot).Append("'><h2>").Append(E(title)).Append("</h2><p class='text").Append(empty ? " placeholder" : "").Append("'>")
            .Append(E(empty ? placeholder : text.Trim())).Append("</p></div>");
    }

    private static void PayBlock(StringBuilder html, ReportPayment payment, decimal due)
    {
        if (payment.AmountVnd == "0" || due <= 0) { html.Append("<div class='pay paid'>Đã thanh toán đủ. Cảm ơn phụ huynh!</div>"); return; }
        html.Append("<div class='pay'>");
        if (payment.QrPng is { Length: > 0 }) html.Append("<img class='qr' alt='QR thanh toán' src='data:image/png;base64,").Append(Convert.ToBase64String(payment.QrPng)).Append("'>");
        html.Append("<div class='info'><div class='label'>Số tiền cần chuyển</div><div class='amt'>").Append(Money(due)).Append("</div>");
        if (payment.Recipient is { } r)
            html.Append("<dl><dt>Ngân hàng</dt><dd>").Append(E(r.BankName)).Append("</dd><dt>Số tài khoản</dt><dd>").Append(E(r.AccountNo)).Append("</dd><dt>Chủ tài khoản</dt><dd>")
                .Append(E(r.AccountName)).Append("</dd><dt>Nội dung</dt><dd>").Append(E(payment.Content)).Append("</dd></dl>");
        if (payment.QrPng is { Length: > 0 }) html.Append("<small>Quét mã QR bằng ứng dụng ngân hàng để điền sẵn số tiền và nội dung.</small>");
        html.Append("</div></div>");
    }

    private static string Tile(string label, string value, string note, string kind) => $"<div class='tile {kind}'><span>{E(label)}</span><b>{E(value)}</b><small>{E(note)}</small></div>";
    private static string Kv(string key, string value) => $"<div><dt>{E(key)}</dt><dd>{E(value)}</dd></div>";
    private static string UnitPrice(IReadOnlyList<ReportFeeLine> fees)
    {
        var prices = fees.Where(x => x.UnitPriceVnd is not null).Select(x => x.UnitPriceVnd!.Value).Distinct().ToList();
        return prices.Count == 0 ? "Chưa có đơn giá" : prices.Count == 1 ? prices[0].ToString("N0", Vi) + "đ/buổi" : "Nhiều mức giá (xem từng buổi)";
    }
    private static string E(string? value) => WebUtility.HtmlEncode(value ?? "");
    private static string Money(decimal value) => value.ToString("N0", Vi) + " đ";
    private static string M(decimal? value) => value is null ? "Chưa có đơn giá" : value.Value.ToString("N0", Vi) + " đồng";
    private static void Table(StringBuilder html, string[] headers, IEnumerable<string[]> rows)
    {
        html.Append("<table><thead><tr>"); foreach (var header in headers) html.Append("<th>").Append(E(header)).Append("</th>"); html.Append("</tr></thead><tbody>");
        var any = false; foreach (var row in rows) { any = true; html.Append("<tr>"); foreach (var cell in row) html.Append("<td>").Append(E(cell)).Append("</td>"); html.Append("</tr>"); }
        if (!any) html.Append("<tr><td colspan='").Append(headers.Length).Append("'>Chưa có dữ liệu.</td></tr>"); html.Append("</tbody></table>");
    }
    private static string SessionStatus(string value) => value switch { "held" => "Đã diễn ra", "cancelled" => "Đã hủy", _ => "Dự kiến" };
    private static string Attendance(string value) => value switch { "present" => "Có mặt", "absent" => "Vắng", _ => "Chưa điểm danh" };
}
