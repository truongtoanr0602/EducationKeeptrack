using EducationKeeptrack.Contracts;
using EducationKeeptrack.Reporting.Infrastructure;
using Xunit;

namespace ApiTests;

public sealed class ClaudeAiCommentEngineTests
{
    private static readonly DateOnly October = new(2026, 10, 1);

    [Fact]
    public void Facts_count_attendance_and_list_only_confirmed_results_without_naming_anyone()
    {
        var sessions = new List<ReportSession>
        {
            new(Guid.NewGuid(), new(2026, 10, 2), new(18, 0), "held", "present", false),
            new(Guid.NewGuid(), new(2026, 10, 9), new(18, 0), "held", "absent", true),
            new(Guid.NewGuid(), new(2026, 10, 16), new(18, 0), "held", "absent", false),
            new(Guid.NewGuid(), new(2026, 10, 23), new(18, 0), "cancelled", "present", false),
        };
        var assessments = new List<ReportAssessment>
        {
            new(Guid.NewGuid(), new(2026, 10, 9), "Kiểm tra 15 phút", "confirmed", 100, 80, true),
            new(Guid.NewGuid(), new(2026, 10, 20), "Bài chưa chấm", "open", null, null, false),
        };

        var facts = ClaudeAiCommentEngine.Facts("Toán", October, sessions, assessments);

        Assert.Contains("Buổi học đã diễn ra: 3. Có mặt: 1. Vắng có phép: 1. Vắng không phép: 1.", facts);
        Assert.Contains("Kiểm tra 15 phút — hoàn thành 100%, đúng 80%", facts);
        Assert.DoesNotContain("Bài chưa chấm", facts);
        Assert.Contains("10/2026", facts);
    }

    [Fact]
    public void Facts_say_there_is_no_result_when_nothing_is_confirmed()
    {
        var facts = ClaudeAiCommentEngine.Facts("Toán", October, [], []);
        Assert.Contains("Chưa có bài kiểm tra nào được giáo viên xác nhận", facts);
    }

    [Fact]
    public void Clean_puts_the_name_back_and_removes_harsh_words_but_keeps_compound_words()
    {
        var text = ClaudeAiCommentEngine.Clean("  Em [HS] còn yếu phần phân số, chủ yếu do tính KÉM cẩn thận.  ", "Minh");
        Assert.Equal("Em Minh còn cần rèn luyện thêm phần phân số, chủ yếu do tính cần rèn luyện thêm cẩn thận.", text);
    }
}
