using EducationKeeptrack.Learning.Infrastructure;
using Xunit;

namespace ApiTests;

public sealed class ClaudeAiGradingEngineTests
{
    [Fact]
    public void Parse_keeps_levels_clamps_confidence_and_treats_an_empty_warning_as_none()
    {
        var proposal = ClaudeAiGradingEngine.Parse("""{"completion":75,"correctness":50,"confidence":1.4,"reasoning":" Làm đúng câu 1. ","warning":""}""");
        Assert.Equal(75, proposal.Completion);
        Assert.Equal(50, proposal.Correctness);
        Assert.Equal(1, proposal.Confidence);
        Assert.Equal("Làm đúng câu 1.", proposal.Reasoning);
        Assert.Null(proposal.Warning);
    }

    [Theory]
    [InlineData("""{"completion":60,"correctness":50,"confidence":0.8,"reasoning":"x","warning":""}""")]
    [InlineData("""{"completion":50,"correctness":50,"confidence":0.8,"reasoning":"  ","warning":""}""")]
    public void Parse_rejects_a_level_the_form_does_not_accept_or_a_missing_reason(string json) =>
        Assert.Throws<InvalidOperationException>(() => ClaudeAiGradingEngine.Parse(json));

    [Fact]
    public void Media_type_comes_from_the_file_header()
    {
        Assert.Equal("image/png", ClaudeAiGradingEngine.MediaTypeOf([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A]));
        Assert.Equal("image/jpeg", ClaudeAiGradingEngine.MediaTypeOf([0xFF, 0xD8, 0xFF, 0xE0]));
        Assert.Equal("image/webp", ClaudeAiGradingEngine.MediaTypeOf("RIFF\0\0\0\0WEBPVP8 "u8.ToArray()));
        Assert.Throws<InvalidOperationException>(() => ClaudeAiGradingEngine.MediaTypeOf("GIF89a"u8.ToArray()));
    }
}
