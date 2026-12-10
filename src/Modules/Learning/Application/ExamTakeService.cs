using EducationKeeptrack.Contracts;
using EducationKeeptrack.Learning.Domain;
using EducationKeeptrack.Learning.Infrastructure;
namespace EducationKeeptrack.Learning.Application;

public record JoinInput(Guid StudentId, string? Code);
public record AnswerInput(string[]? Values);
public record PendingAnswer(int Order, string[]? Values);
/// <summary>The submit, with the answers the page had not saved yet (#85). Optional: an empty body still submits.</summary>
public record SubmitInput(PendingAnswer[]? Answers);

public sealed record ExamEntry(Exam Exam, IReadOnlyList<(Guid StudentId, string DisplayName)> Students);
public sealed record ExamAttempt(Exam Exam, ExamSeat Seat, string? SessionToken, IReadOnlyList<QuestionImage> Images);
/// <summary>What a heartbeat answers (#88): the attempt's state and deadline, and the server's clock to set the page's clock by.</summary>
public sealed record Heartbeat(string AttemptStatus, int AttemptNo, DateTimeOffset? Deadline, DateTimeOffset ServerTime);

/// <summary>
/// The student's side of an exam, reached by link without an account (ADR-0006): pick a name, type the four-digit code,
/// answer, submit. A session token bound to the seat's nonce travels in an HttpOnly cookie; joining again elsewhere
/// ends the older session. Answers are never sent to the student while the teacher has not released the results.
/// </summary>
public sealed class ExamTakeService(IQuestionBankRepository repository, IAccountAccess access, BankTokens tokens, TimeProvider clock)
{
    public static readonly TimeSpan SessionLifetime = TimeSpan.FromHours(8);

    /// <summary>
    /// Title and the short names to pick from: everyone while the exam is open; afterwards, once the teacher released
    /// the results, those who took it, so they can come back and see them. Draft exams do not exist for students.
    /// </summary>
    public async Task<LearningResult<ExamEntry>> EntryAsync(string token, CancellationToken ct)
    {
        var exam = await repository.FindExamByTokenAsync(token, false, ct);
        if (exam is null || exam.Status == ExamStatus.Draft) return new(null, 404);
        var seats = exam.Status == ExamStatus.Open ? exam.Seats
            : exam.ShowResults ? exam.Seats.Where(x => AttemptStatus.IsDone(x.AttemptStatus)).ToList()
            : [];
        var names = DisplayNames(seats.Select(x => (x.StudentId, x.StudentName)).ToList());
        return new(new(exam, seats.Select(x => (x.StudentId, names[x.StudentId])).OrderBy(x => x.Item2, StringComparer.CurrentCulture).ToList()));
    }

    /// <summary>
    /// Short names that never repeat within one list: "An N." normally, "An V. N." when two "An N." meet, and a number as
    /// the last resort, so a child cannot pick a classmate's button and spend the classmate's code tries.
    /// </summary>
    public static Dictionary<Guid, string> DisplayNames(IReadOnlyList<(Guid Id, string Name)> students)
    {
        var result = students.ToDictionary(x => x.Id, x => DisplayName(x.Name));
        foreach (var group in students.GroupBy(x => result[x.Id]).Where(g => g.Count() > 1))
            foreach (var student in group) result[student.Id] = LongName(student.Name);
        foreach (var group in students.GroupBy(x => result[x.Id]).Where(g => g.Count() > 1))
        {
            var n = 1;
            foreach (var student in group.OrderBy(x => x.Name, StringComparer.CurrentCulture).ThenBy(x => x.Id)) result[student.Id] = $"{result[student.Id]} ({n++})";
        }
        return result;
    }

    private static string LongName(string name)
    {
        var parts = name.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length < 3) return DisplayName(name);
        return $"{parts[^1]} {string.Concat(parts[1..^1].Select(x => $"{char.ToUpperInvariant(x[0])}. "))}{char.ToUpperInvariant(parts[0][0])}.";
    }

    public async Task<LearningResult<ExamAttempt>> JoinAsync(string token, JoinInput input, CancellationToken ct)
    {
        var exam = await repository.FindExamByTokenAsync(token, true, ct);
        if (exam is null || exam.Status == ExamStatus.Draft) return new(null, 404);
        if (exam.Status == ExamStatus.Open && !(await access.GetAsync(exam.OwnerId, ct)).CanWrite)
            return new(null, 403, new() { ["exam"] = ["Bài kiểm tra tạm thời chưa mở. Em hỏi thầy cô nhé."] });
        var seat = exam.Seats.SingleOrDefault(x => x.StudentId == input.StudentId);
        if (seat is null) return new(null, 400, new() { ["studentId"] = ["Em chọn đúng tên của mình nhé."] });
        var now = clock.GetUtcNow();
        var outcome = seat.Join(exam, input.Code, now);
        if (outcome == JoinOutcome.Ok && exam.Status != ExamStatus.Open && seat.AttemptStatus == AttemptStatus.None)
            return new(null, 400, new() { ["exam"] = ["Bài kiểm tra đã đóng."] });
        seat.ExpireIfDue(exam, now);
        if (!await repository.SaveAsync(ct)) return new(null, 409);
        return outcome switch
        {
            JoinOutcome.Locked => new(null, 423, new() { ["code"] = ["Em đã nhập sai mã nhiều lần. Em nhờ thầy cô mở lại nhé."] }),
            JoinOutcome.WrongCode => new(null, 400, new() { ["code"] = [$"Mã chưa đúng. Em còn {ExamRules.MaxFailedCodes - seat.FailedTries} lần thử."] }),
            _ => new(await ViewAsync(exam, seat, tokens.IssueSeat(exam.Id, seat.Id, seat.Nonce, now.Add(SessionLifetime)), ct))
        };
    }

    public async Task<LearningResult<ExamAttempt>> AttemptAsync(string token, string? session, CancellationToken ct)
    {
        var (exam, seat) = await SeatAsync(token, session, ct);
        if (exam is null || seat is null) return new(null, 401);
        if (seat.ExpireIfDue(exam, clock.GetUtcNow()) && !await repository.SaveAsync(ct)) return new(null, 409);
        return new(await ViewAsync(exam, seat, null, ct));
    }

    public async Task<LearningResult<ExamAttempt>> AnswerAsync(string token, string? session, int order, AnswerInput input, CancellationToken ct)
    {
        var (exam, seat) = await SeatAsync(token, session, ct);
        if (exam is null || seat is null) return new(null, 401);
        var outcome = seat.SaveAnswer(exam, order, input.Values, clock.GetUtcNow());
        if (outcome.Status == 400 && seat.AttemptStatus != AttemptStatus.InProgress) await repository.SaveAsync(ct);
        if (outcome.Status != 200) return new(null, outcome.Status, outcome.Errors);
        return await repository.SaveAsync(ct) ? new(await ViewAsync(exam, seat, null, ct)) : new(null, 409);
    }

    public async Task<LearningResult<ExamAttempt>> SubmitAsync(string token, string? session, SubmitInput? input, CancellationToken ct)
    {
        var (exam, seat) = await SeatAsync(token, session, ct);
        if (exam is null || seat is null) return new(null, 401);
        var version = seat.Version;
        var outcome = seat.SubmitByStudent(exam, input?.Answers?.Select(x => (x.Order, x.Values)).ToList(), clock.GetUtcNow());
        if (outcome.Status != 200) return new(null, outcome.Status, outcome.Errors);
        // Submitting again changes nothing and stores nothing.
        if (seat.Version == version) return new(await ViewAsync(exam, seat, null, ct));
        return await repository.SaveAsync(ct) ? new(await ViewAsync(exam, seat, null, ct)) : new(null, 409);
    }

    /// <summary>
    /// Nhịp tim (#88): marks the page as seen and returns the current deadline, so an extension reaches the clock (#87).
    /// It never ends an attempt, even past the deadline: that stays with the page's own submit and the grace of #85.
    /// A session replaced by a later join gets 401 like every other request of it.
    /// </summary>
    public async Task<LearningResult<Heartbeat>> HeartbeatAsync(string token, string? session, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        if (tokens.ValidateSeat(session, now) is not { } claim) return new(null, 401);
        if (await repository.FindHeartbeatSeatAsync(token, claim.ExamId, claim.SeatId, ct) is not { } found) return new(null, 401);
        var (status, seat) = found;
        if (seat.Nonce.Length == 0 || seat.Nonce != claim.Nonce) return new(null, 401);
        if (status == ExamStatus.Open && seat.AttemptStatus == AttemptStatus.InProgress) await repository.TouchSeatAsync(seat.Id, now, ct);
        return new(new(seat.AttemptStatus, seat.AttemptNo, seat.Deadline, now));
    }

    /// <summary>"Nguyễn Văn An" becomes "An N.": enough to find oneself, not the full name of a minor on a public link.</summary>
    public static string DisplayName(string name)
    {
        var parts = name.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return parts.Length switch { 0 => "?", 1 => parts[0], _ => $"{parts[^1]} {char.ToUpperInvariant(parts[0][0])}." };
    }

    private async Task<ExamAttempt> ViewAsync(Exam exam, ExamSeat seat, string? session, CancellationToken ct) =>
        new(exam, seat, session, await repository.ListImagesAsync(exam.OwnerId, exam.ClassId, ct));

    private async Task<(Exam?, ExamSeat?)> SeatAsync(string token, string? session, CancellationToken ct)
    {
        if (tokens.ValidateSeat(session, clock.GetUtcNow()) is not { } claim) return (null, null);
        var exam = await repository.FindExamByTokenAsync(token, true, ct);
        if (exam is null || exam.Id != claim.ExamId) return (null, null);
        var seat = exam.Seats.SingleOrDefault(x => x.Id == claim.SeatId);
        if (seat is null || seat.Nonce.Length == 0 || seat.Nonce != claim.Nonce) return (exam, null);
        // Every request of the page counts as being seen (#88).
        if (exam.Status == ExamStatus.Open && seat.AttemptStatus == AttemptStatus.InProgress) await repository.TouchSeatAsync(seat.Id, clock.GetUtcNow(), ct);
        return (exam, seat);
    }
}
