using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Anthropic;
using Anthropic.Models.Beta.Messages;
using EducationKeeptrack.Contracts;
using EducationKeeptrack.Reporting.Application;
using Microsoft.Extensions.Options;

namespace EducationKeeptrack.Reporting.Infrastructure;

public sealed class AiCommentOptions
{
    /// <summary>Anthropic API key. When empty the simulation engine is used instead.</summary>
    public string? ApiKey { get; set; }
    public string Model { get; set; } = "claude-opus-5-5";
}

/// <summary>
/// Writes the monthly comment and roadmap with Claude. Only the facts of the month are sent:
/// the student's name is replaced by a placeholder and put back afterwards, so no personal data leaves the server.
/// </summary>
public sealed partial class ClaudeAiCommentEngine(AnthropicClient client, IOptions<AiCommentOptions> options) : IAiCommentEngine
{
    private const string Placeholder = "[HS]";
    private static readonly string[] ProhibitedWords = ["yếu", "kém", "chậm", "dở", "lười", "tệ"];

    private const string SystemPrompt = """
        Bạn giúp một giáo viên dạy thêm ở Việt Nam viết nhận xét tháng gửi phụ huynh.
        Viết bằng tiếng Việt, giọng ấm áp, trung thực, tôn trọng; xưng "em" với học sinh, gọi học sinh là [HS] (giữ nguyên ký hiệu này, hệ thống sẽ thay bằng tên).
        Chỉ dựa trên dữ liệu được cung cấp: số buổi học, chuyên cần, các bài kiểm tra đã xác nhận. Không bịa thêm sự việc, điểm số hay hành vi không có trong dữ liệu.
        Không dùng các từ mang tính chê bai: yếu, kém, chậm, dở, lười, tệ. Khi kết quả chưa tốt, nói điều cần luyện thêm theo hướng xây dựng.
        Nếu học sinh vắng nhiều buổi, nhắc nhẹ nhàng về chuyên cần. Nếu chưa có bài kiểm tra nào được xác nhận, không nhận xét về điểm.
        "comment": 3–5 câu, một đoạn, nêu chuyên cần, kết quả học tập và một lời khuyên cho gia đình.
        "roadmap": 2–3 việc cụ thể cho tháng sau, mỗi việc một dòng, đánh số "1.", "2.", "3.".
        """;

    public async Task<AiCommentProposal> GenerateCommentAsync(string studentName, string className, string subject, DateOnly month,
        IReadOnlyList<ReportSession> sessions, IReadOnlyList<ReportAssessment> assessments, CancellationToken ct)
    {
        var response = await client.Beta.Messages.Create(new MessageCreateParams
        {
            Model = options.Value.Model,
            MaxTokens = 4000,
            Betas = ["server-side-fallback-2026-07-01"],
            Fallbacks = new Default(),
            OutputConfig = new BetaOutputConfig
            {
                Effort = Effort.Low,
                Format = new BetaJsonOutputFormat
                {
                    Schema = new Dictionary<string, JsonElement>
                    {
                        ["type"] = JsonSerializer.SerializeToElement("object"),
                        ["properties"] = JsonSerializer.SerializeToElement(new { comment = new { type = "string" }, roadmap = new { type = "string" } }),
                        ["required"] = JsonSerializer.SerializeToElement(new[] { "comment", "roadmap" }),
                        ["additionalProperties"] = JsonSerializer.SerializeToElement(false),
                    },
                },
            },
            System = SystemPrompt,
            Messages = [new BetaUserMessageParam { Content = Facts(subject, month, sessions, assessments) }],
        }, ct);

        if (response.StopReason == "refusal") throw new InvalidOperationException("AI từ chối soạn nhận xét.");
        if (response.StopReason == "max_tokens") throw new InvalidOperationException("Nhận xét AI bị cắt giữa chừng.");

        var json = string.Concat(response.Content.Select(b => b.TryPickText(out var t) ? t.Text : ""));
        using var doc = JsonDocument.Parse(json);
        var comment = Clean(doc.RootElement.GetProperty("comment").GetString(), studentName);
        var roadmap = Clean(doc.RootElement.GetProperty("roadmap").GetString(), studentName);
        if (comment.Length == 0 || roadmap.Length == 0) throw new InvalidOperationException("Nhận xét AI rỗng.");
        return new AiCommentProposal(comment, roadmap);
    }

    /// <summary>The facts of the month in plain text. Class name and student name are left out on purpose.</summary>
    public static string Facts(string subject, DateOnly month, IReadOnlyList<ReportSession> sessions, IReadOnlyList<ReportAssessment> assessments)
    {
        var held = sessions.Where(x => x.SessionStatus == "held").OrderBy(x => x.Date).ToList();
        var present = held.Count(x => x.AttendanceStatus == "present");
        var excused = held.Count(x => x.AttendanceStatus != "present" && x.Excused);
        var sb = new StringBuilder();
        sb.AppendLine($"Môn: {subject}. Tháng: {month:MM/yyyy}.");
        sb.AppendLine($"Buổi học đã diễn ra: {held.Count}. Có mặt: {present}. Vắng có phép: {excused}. Vắng không phép: {held.Count - present - excused}.");
        var confirmed = assessments.Where(x => x.HasConfirmedResult).OrderBy(x => x.Date).ToList();
        if (confirmed.Count == 0) sb.AppendLine("Chưa có bài kiểm tra nào được giáo viên xác nhận trong tháng.");
        else
        {
            sb.AppendLine("Bài kiểm tra đã xác nhận (mức hoàn thành %, mức đúng %):");
            foreach (var a in confirmed)
                sb.AppendLine($"- {a.Date:dd/MM}: {a.Title} — hoàn thành {a.Completion?.ToString() ?? "?"}%, đúng {a.Correctness?.ToString() ?? "?"}%");
        }
        return sb.ToString();
    }

    public static string Clean(string? text, string studentName)
    {
        var result = (text ?? "").Trim().Replace(Placeholder, studentName);
        foreach (var word in ProhibitedWords)
            result = Regex.Replace(result, $@"(?<!\p{{L}})(?<!(chủ|thiết|trọng|hiểm) ){Regex.Escape(word)}(?!\p{{L}})", "cần rèn luyện thêm", RegexOptions.IgnoreCase);
        return result;
    }
}
