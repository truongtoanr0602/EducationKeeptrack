using System.Text.Json;
using Anthropic;
using Anthropic.Models.Beta.Messages;
using EducationKeeptrack.Learning.Application;
using Microsoft.Extensions.Options;

namespace EducationKeeptrack.Learning.Infrastructure;

public sealed class AiGradingOptions
{
    /// <summary>Anthropic API key. When empty the simulation engine is used instead.</summary>
    public string? ApiKey { get; set; }
    public string Model { get; set; } = "claude-opus-5-5";
}

/// <summary>
/// Proposes a grade for photographed work with Claude. Only the rubric and the photos are sent.
/// The result is a proposal: the teacher confirms or changes it (ADR 0003).
/// </summary>
public sealed class ClaudeAiGradingEngine(AnthropicClient client, IOptions<AiGradingOptions> options) : IAiGradingEngine
{
    private static readonly int[] Levels = [25, 50, 75, 100];

    private const string SystemPrompt = """
        Bạn hỗ trợ một giáo viên dạy thêm ở Việt Nam chấm bài làm viết tay của học sinh từ ảnh chụp.
        Đọc hướng dẫn chấm của giáo viên, đối chiếu với bài làm trong ảnh (các ảnh là các trang theo thứ tự) và đề xuất hai mức:
        - "completion": mức hoàn thành bài (làm được bao nhiêu phần yêu cầu), chọn một trong 25, 50, 75, 100.
        - "correctness": mức đúng của phần đã làm theo hướng dẫn chấm, chọn một trong 25, 50, 75, 100.
        "confidence": độ tin cậy của bạn từ 0 đến 1. Hạ thấp khi ảnh mờ, thiếu trang, chữ khó đọc hoặc hướng dẫn chấm không rõ.
        "reasoning": 2–4 câu tiếng Việt cho giáo viên, nêu phần làm đúng, phần sai hoặc thiếu, dựa trên những gì thực sự thấy trong ảnh. Không đoán nội dung không đọc được.
        "warning": một câu nếu giáo viên cần tự kiểm tra (ảnh mờ, thiếu trang, bài không khớp đề, có dấu hiệu chép bài...), nếu không thì để chuỗi rỗng.
        Đây chỉ là đề xuất; giáo viên sẽ quyết định điểm cuối cùng.
        """;

    public async Task<AiGradingProposal> GradeAsync(string rubric, IReadOnlyList<byte[]> photos, CancellationToken ct)
    {
        if (photos.Count == 0) throw new InvalidOperationException("Không có ảnh bài làm để đánh giá.");

        var content = new List<BetaContentBlockParam>();
        foreach (var photo in photos)
            content.Add(new BetaImageBlockParam { Source = new BetaBase64ImageSource { Data = Convert.ToBase64String(photo), MediaType = MediaTypeOf(photo) } });
        content.Add(new BetaTextBlockParam { Text = $"Hướng dẫn chấm của giáo viên:\n{rubric}\n\nBài làm gồm {photos.Count} ảnh ở trên." });

        var response = await client.Beta.Messages.Create(new MessageCreateParams
        {
            Model = options.Value.Model,
            MaxTokens = 16000,
            Betas = ["server-side-fallback-2026-07-01"],
            Fallbacks = new Default(),
            OutputConfig = new BetaOutputConfig
            {
                Effort = Effort.Medium,
                Format = new BetaJsonOutputFormat
                {
                    Schema = new Dictionary<string, JsonElement>
                    {
                        ["type"] = JsonSerializer.SerializeToElement("object"),
                        ["properties"] = JsonSerializer.SerializeToElement(new
                        {
                            completion = new { type = "integer", @enum = Levels },
                            correctness = new { type = "integer", @enum = Levels },
                            confidence = new { type = "number" },
                            reasoning = new { type = "string" },
                            warning = new { type = "string" },
                        }),
                        ["required"] = JsonSerializer.SerializeToElement(new[] { "completion", "correctness", "confidence", "reasoning", "warning" }),
                        ["additionalProperties"] = JsonSerializer.SerializeToElement(false),
                    },
                },
            },
            System = SystemPrompt,
            Messages = [new BetaUserMessageParam { Content = content }],
        }, ct);

        if (response.StopReason == "refusal") throw new InvalidOperationException("AI từ chối chấm bài này.");
        if (response.StopReason == "max_tokens") throw new InvalidOperationException("Kết quả chấm AI bị cắt giữa chừng.");
        return Parse(string.Concat(response.Content.Select(b => b.TryPickText(out var t) ? t.Text : "")));
    }

    /// <summary>Reads Claude's JSON answer and keeps every value inside what the grade form accepts.</summary>
    public static AiGradingProposal Parse(string json)
    {
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        int Level(string name)
        {
            var value = root.GetProperty(name).GetInt32();
            return Levels.Contains(value) ? value : throw new InvalidOperationException($"Mức {name} không hợp lệ: {value}.");
        }
        var reasoning = root.GetProperty("reasoning").GetString()?.Trim() ?? "";
        if (reasoning.Length == 0) throw new InvalidOperationException("AI không giải thích kết quả chấm.");
        var warning = root.GetProperty("warning").GetString()?.Trim();
        var confidence = Math.Clamp(root.GetProperty("confidence").GetDouble(), 0, 1);
        return new AiGradingProposal(Level("completion"), Level("correctness"), Math.Round(confidence, 2), reasoning, string.IsNullOrEmpty(warning) ? null : warning);
    }

    /// <summary>Uploads are limited to JPEG, PNG and WebP; the type is read from the file header.</summary>
    public static string MediaTypeOf(byte[] photo) => photo switch
    {
        [0x89, 0x50, 0x4E, 0x47, ..] => "image/png",
        [0x52, 0x49, 0x46, 0x46, _, _, _, _, 0x57, 0x45, 0x42, 0x50, ..] => "image/webp",
        [0xFF, 0xD8, ..] => "image/jpeg",
        _ => throw new InvalidOperationException("Ảnh bài làm không đúng định dạng JPEG, PNG hoặc WebP."),
    };
}
