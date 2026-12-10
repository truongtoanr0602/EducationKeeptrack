namespace EducationKeeptrack.Learning.Domain;

/// <summary>How many submitted attempts chose one option of a choice question, and whether it is a right one.</summary>
public sealed record OptionTally(string Key, string Text, int Count, bool Correct);

/// <summary>One wrong response to a fill-in, as the blanks' values, and how many gave it.</summary>
public sealed record WrongResponse(string[] Values, int Count);

/// <summary>
/// Phân tích câu (#89) of one common question of an exam, over the submitted attempts only. Right means full points, as in
/// the count of right questions; blank means no answer; an essay answered but not scored yet is pending.
/// </summary>
public sealed record ItemAnalysis(int Order, Guid QuestionId, string Code, string Type, string Level, string Stem, Guid PrimarySkillId,
    int Submitted, int Right, int Wrong, int Blank, int Pending, IReadOnlyList<OptionTally> Options, string? CommonWrongOption,
    IReadOnlyList<WrongResponse> CommonWrong);

public static class ItemAnalyses
{
    public const int CommonWrongShown = 3;

    /// <summary>
    /// Every common question of the exam in the exam's order. Each student's shuffled order does not matter: answers are kept by
    /// the item's order in the exam. Attempts still running or not started are not counted.
    /// </summary>
    public static IReadOnlyList<ItemAnalysis> Of(Exam exam)
    {
        var done = exam.Seats.Where(s => AttemptStatus.IsDone(s.AttemptStatus)).Select(s => (Answers: s.Answers, Grades: s.Grades)).ToList();
        return exam.Items.Where(x => x.SeatId is null).OrderBy(x => x.Order).Select(item =>
        {
            var q = item.Snapshot;
            int right = 0, wrong = 0, blank = 0, pending = 0;
            var wrongGiven = new List<string[]>();
            var chosen = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            foreach (var (answers, grades) in done)
            {
                var given = answers.GetValueOrDefault(item.Order);
                if (given is null || given.All(string.IsNullOrWhiteSpace)) { blank++; continue; }
                foreach (var key in given) chosen[key] = chosen.GetValueOrDefault(key) + 1;
                if (q.Type == QuestionType.Essay)
                {
                    if (grades.GetValueOrDefault(item.Order) is not { } grade) pending++;
                    else if (grade.Points == q.Points && q.Points > 0) right++;
                    else wrong++;
                    continue;
                }
                if (q.IsCorrect(given)) right++;
                else { wrong++; wrongGiven.Add(given); }
            }
            var choice = q.Type is QuestionType.SingleChoice or QuestionType.MultiChoice;
            var keys = q.Answer.Length > 0 ? q.Answer[0].ToHashSet(StringComparer.OrdinalIgnoreCase) : [];
            var options = choice
                ? q.Options.Select(o => new OptionTally(o.Key, o.Text, chosen.GetValueOrDefault(o.Key), keys.Contains(o.Key))).ToList()
                : [];
            // The wrong option most chosen; on a tie the first in the question's order.
            var commonOption = options.Where(o => !o.Correct && o.Count > 0).OrderByDescending(o => o.Count).FirstOrDefault()?.Key;
            var commonWrong = q.Type == QuestionType.FillBlanks
                ? wrongGiven.Select(v => v.Select(x => x.Trim()).ToArray())
                    .GroupBy(v => string.Join("\u001f", v.Select(x => x.ToLowerInvariant())))
                    .Select((g, index) => (Values: g.First(), Count: g.Count(), index))
                    .OrderByDescending(x => x.Count).ThenBy(x => x.index).Take(CommonWrongShown)
                    .Select(x => new WrongResponse(x.Values, x.Count)).ToList()
                : [];
            return new ItemAnalysis(item.Order, q.QuestionId, q.Code, q.Type, q.Level, q.Stem, q.PrimarySkillId,
                done.Count, right, wrong, blank, pending, options, commonOption, commonWrong);
        }).ToList();
    }
}
