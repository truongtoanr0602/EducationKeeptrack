using System.Globalization;
using System.Text;
using ClosedXML.Excel;
using EducationKeeptrack.Learning.Domain;
namespace EducationKeeptrack.Learning.Infrastructure;

/// <summary>
/// Xuất kết quả (#90): a closed exam as a workbook. "Kết quả" holds one row per student with the score and the right
/// questions per primary skill; "Từng câu" holds what each student answered to each question, in the exam's order, with
/// the key on top and green or red for right or wrong.
/// </summary>
public static class ExamResultsWorkbook
{
    public const string ContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private static readonly TimeSpan Vietnam = TimeSpan.FromHours(7); // Asia/Ho_Chi_Minh has no DST
    private static readonly Dictionary<string, string> States = new()
    {
        [AttemptStatus.None] = "Chưa vào", [AttemptStatus.InProgress] = "Đang làm",
        [AttemptStatus.Submitted] = "Đã nộp", [AttemptStatus.AutoSubmitted] = "Tự nộp",
    };

    /// <summary>An ASCII name: the title without marks, then the closing date in Vietnam time.</summary>
    public static string FileName(Exam exam)
    {
        var plain = new StringBuilder();
        foreach (var c in exam.Title.Replace('đ', 'd').Replace('Đ', 'D').Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            plain.Append(char.IsAsciiLetterOrDigit(c) ? char.ToLowerInvariant(c) : '-');
        }
        var slug = string.Join('-', plain.ToString().Split('-', StringSplitOptions.RemoveEmptyEntries));
        if (slug.Length > 60) slug = slug[..60].TrimEnd('-');
        var day = (exam.ClosedAt ?? exam.CreatedAt).ToOffset(Vietnam).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        return $"{(slug.Length > 0 ? slug : "de-kiem-tra")}-ket-qua-{day}.xlsx";
    }

    public static byte[] Build(Exam exam, IReadOnlyCollection<Skill> skills)
    {
        using var book = new XLWorkbook();
        var codes = skills.ToDictionary(x => x.Id, x => x.Code);
        var seats = exam.Seats.OrderBy(s => s.StudentName, StringComparer.Create(new CultureInfo("vi-VN"), true)).ToList();
        var items = exam.Items.Where(x => x.SeatId is null).OrderBy(x => x.Order).ToList();
        var skillIds = items.Select(x => x.PrimarySkillId).Distinct().OrderBy(id => codes.GetValueOrDefault(id), StringComparer.OrdinalIgnoreCase).ToList();
        var tasks = items.GroupBy(x => x.PrimarySkillId).ToDictionary(g => g.Key, g => g.Count());

        var results = book.Worksheets.Add("Kết quả");
        results.Cell(1, 1).Value = exam.Title;
        results.Cell(1, 1).Style.Font.SetBold().Font.SetFontSize(14);
        results.Cell(2, 1).Value = $"Đóng lúc {(exam.ClosedAt ?? exam.CreatedAt).ToOffset(Vietnam):dd/MM/yyyy HH:mm} · {items.Count} câu" +
            (exam.DurationMinutes is { } minutes ? $" · {minutes} phút" : "");
        string[] head = ["STT", "Học sinh", "Trạng thái", "Số câu đúng", "Tổng số câu", "Điểm", "Điểm tối đa", "Thang 10", "Chờ chấm tự luận"];
        var headers = head.Concat(skillIds.Select(id => $"{codes.GetValueOrDefault(id) ?? "?"} ({tasks[id]} câu)")).ToList();
        for (var c = 0; c < headers.Count; c++) results.Cell(4, c + 1).Value = headers[c];
        results.Row(4).Style.Font.SetBold();
        var row = 5;
        foreach (var seat in seats)
        {
            var done = AttemptStatus.IsDone(seat.AttemptStatus);
            var max = seat.MaxScore(exam);
            results.Cell(row, 1).Value = row - 4;
            results.Cell(row, 2).Value = seat.StudentName;
            results.Cell(row, 3).Value = States.GetValueOrDefault(seat.AttemptStatus, seat.AttemptStatus);
            if (done)
            {
                results.Cell(row, 4).Value = seat.CorrectCount;
                results.Cell(row, 5).Value = items.Count;
                results.Cell(row, 6).Value = seat.Score;
                results.Cell(row, 7).Value = max;
                results.Cell(row, 8).Value = max > 0 ? Math.Round(seat.Score / max * 10, 2) : 0;
                results.Cell(row, 9).Value = seat.PendingEssays;
                var breakdown = seat.SkillBreakdown(exam);
                for (var s = 0; s < skillIds.Count; s++)
                    if (breakdown.TryGetValue(skillIds[s], out var score)) results.Cell(row, head.Length + s + 1).Value = score.CorrectEquivalent;
            }
            row++;
        }
        Finish(results, 4, row - 1, headers.Count);

        var answers = book.Worksheets.Add("Từng câu");
        answers.Cell(1, 1).Value = "Học sinh";
        answers.Cell(2, 1).Value = "Đáp án";
        answers.Cell(3, 1).Value = "Kỹ năng";
        for (var i = 0; i < items.Count; i++)
        {
            var q = items[i].Snapshot;
            answers.Cell(1, i + 2).Value = $"Câu {items[i].Order}";
            answers.Cell(2, i + 2).Value = Key(q);
            answers.Cell(3, i + 2).Value = codes.GetValueOrDefault(items[i].PrimarySkillId) ?? "";
        }
        answers.Range(1, 1, 3, items.Count + 1).Style.Font.SetBold();
        row = 4;
        foreach (var seat in seats.Where(s => AttemptStatus.IsDone(s.AttemptStatus)))
        {
            var given = seat.Answers;
            var grades = seat.Grades;
            answers.Cell(row, 1).Value = seat.StudentName;
            for (var i = 0; i < items.Count; i++)
            {
                var q = items[i].Snapshot;
                var value = given.GetValueOrDefault(items[i].Order);
                var cell = answers.Cell(row, i + 2);
                if (value is null || value.All(string.IsNullOrWhiteSpace)) { cell.Value = "—"; continue; }
                cell.Value = q.Type == QuestionType.Essay ? Cut(value[0]) : string.Join(q.Type == QuestionType.FillBlanks ? " | " : ", ", value);
                bool? right = q.Type == QuestionType.Essay
                    ? grades.GetValueOrDefault(items[i].Order) is { } grade ? grade.Points == q.Points : null
                    : q.IsCorrect(value);
                if (right is { } r) cell.Style.Fill.SetBackgroundColor(r ? XLColor.FromHtml("#D9F2E1") : XLColor.FromHtml("#F9D9D9"));
            }
            row++;
        }
        Finish(answers, 1, Math.Max(row - 1, 3), items.Count + 1);
        answers.SheetView.FreezeColumns(1);

        using var stream = new MemoryStream();
        book.SaveAs(stream);
        return stream.ToArray();
    }

    private static string Key(QuestionSnapshot q) => q.Type switch
    {
        QuestionType.SingleChoice or QuestionType.MultiChoice => q.Answer.Length > 0 ? string.Join(", ", q.Answer[0]) : "",
        QuestionType.Essay => "(tự luận)",
        _ => string.Join(" | ", q.Answer.Select(x => x.FirstOrDefault() ?? "")),
    };

    /// <summary>An Excel cell holds at most 32767 characters; an essay is far shorter, but cut anyway.</summary>
    private static string Cut(string text) => text.Length > 2000 ? text[..2000] + "…" : text;

    private static void Finish(IXLWorksheet sheet, int headerRow, int lastRow, int lastColumn)
    {
        sheet.SheetView.FreezeRows(headerRow);
        sheet.Range(headerRow, 1, lastRow, lastColumn).Style.Border.SetOutsideBorder(XLBorderStyleValues.Thin).Border.SetInsideBorder(XLBorderStyleValues.Thin);
        sheet.Columns(1, lastColumn).AdjustToContents(headerRow, lastRow);
        foreach (var column in sheet.Columns(1, lastColumn)) if (column.Width > 40) column.Width = 40;
    }
}
