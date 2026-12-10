using EducationKeeptrack.Learning.Domain;
using EducationKeeptrack.Learning.Infrastructure;
namespace ApiTests;

/// <summary>Pure rules of lessons, the question bank, exams and the pooled mastery rule (#78–#82); no database needed.</summary>
public sealed class QuestionBankRuleTests
{
    private static readonly Guid E1 = Guid.NewGuid(), E2 = Guid.NewGuid(), E3 = Guid.NewGuid();
    private static readonly HashSet<Guid> Live = [E1, E2, E3];
    private static readonly HashSet<string> NoImages = [];

    private static QuestionInput Choice(string code, string level, Guid skill, string answer = "B") =>
        new(code, QuestionType.SingleChoice, level, skill, [], null, "Số gồm 6 chục và 4 đơn vị là:", null,
            [new("A", "46", null), new("B", "64", null), new("C", "604", null)], [[answer]], false, 0);

    private static QuestionInput Blanks(string code, string stem, string[] chips, string[][] answer) =>
        new(code, QuestionType.FillBlanks, QuestionLevel.Recall, E1, [], null, stem, null,
            chips.Select((x, i) => new QuestionOption((i + 1).ToString(), x, null)).ToArray(), answer, false, 0);

    private static Question Make(QuestionInput input) => new("owner", Guid.NewGuid(), input, DateTimeOffset.UnixEpoch);

    [Fact]
    public void Level_labels_and_everyday_words_parse_to_the_four_fixed_levels()
    {
        Assert.Equal(QuestionLevel.Recall, QuestionLevel.Parse("Nhận biết"));
        Assert.Equal(QuestionLevel.Recall, QuestionLevel.Parse("cơ bản"));
        Assert.Equal(QuestionLevel.Understand, QuestionLevel.Parse("Trung bình"));
        Assert.Equal(QuestionLevel.Apply, QuestionLevel.Parse("VẬN DỤNG"));
        Assert.Equal(QuestionLevel.Advanced, QuestionLevel.Parse("Vận dụng cao"));
        Assert.Equal(QuestionLevel.Advanced, QuestionLevel.Parse("van_dung_cao"));
        Assert.Null(QuestionLevel.Parse("khó"));
        Assert.Equal(QuestionType.FillBlanks, QuestionType.Parse("Điền ô"));
        Assert.Equal(QuestionType.SingleChoice, QuestionType.Parse("trắc nghiệm"));
    }

    [Fact]
    public void A_fill_in_question_is_right_only_when_every_blank_holds_an_accepted_value()
    {
        var input = Blanks("Q1", "6 chục 4 đơn vị: [ ] chục [ ] đơn vị", ["4", "6", "10"], [["6"], ["4"]]);
        Assert.Empty(Question.Validate(input, Live, NoImages));
        var snapshot = Make(input).Snapshot();
        Assert.Equal(2, snapshot.Blanks);
        Assert.True(snapshot.IsCorrect(["6", " 4 "]));
        Assert.False(snapshot.IsCorrect(["6", "6"]));
        Assert.False(snapshot.IsCorrect(["6"]));
        Assert.False(snapshot.IsCorrect(null));

        var alternatives = Make(Blanks("Q2", "Số liền sau của 9 là [ ]", ["10", "mười", "8"], [["10", "mười"]])).Snapshot();
        Assert.True(alternatives.IsCorrect(["Mười"]));
    }

    [Fact]
    public void Validation_names_each_broken_part_of_a_question()
    {
        var wrongBlanks = Question.Validate(Blanks("Q1", "8 + 5 = [ ] và [ ]", ["13", "12"], [["13"]]), Live, NoImages);
        Assert.Contains("answer", wrongBlanks.Keys);
        var notAChip = Question.Validate(Blanks("Q1", "8 + 5 = [ ]", ["12", "14"], [["13"]]), Live, NoImages);
        Assert.Contains("answer", notAChip.Keys);
        var noBlank = Question.Validate(Blanks("Q1", "8 + 5 = ?", ["13", "12"], []), Live, NoImages);
        Assert.Contains("stem", noBlank.Keys);
        var unknownSkill = Question.Validate(Choice("Q1", QuestionLevel.Recall, Guid.NewGuid()), Live, NoImages);
        Assert.Contains("primarySkillId", unknownSkill.Keys);
        var badAnswer = Question.Validate(Choice("Q1", QuestionLevel.Recall, E1, "D"), Live, NoImages);
        Assert.Contains("answer", badAnswer.Keys);
        var missingImage = Question.Validate(Choice("Q1", QuestionLevel.Recall, E1) with { StemImage = "dongho3.png" }, Live, NoImages);
        Assert.Contains("stemImage", missingImage.Keys);
        Assert.Empty(Question.Validate(Choice("Q1", QuestionLevel.Recall, E1) with { StemImage = "DongHo3.PNG" }, Live, new HashSet<string> { "dongho3.png" }));
    }

    [Fact]
    public void Drawing_covers_the_skills_of_a_level_evenly_and_never_borrows_from_another_level()
    {
        var bank = new List<Question>();
        foreach (var skill in new[] { E1, E2, E3 })
            for (var i = 0; i < 4; i++) bank.Add(Make(Choice($"{skill:N}-{i}", QuestionLevel.Recall, skill)));
        bank.Add(Make(Choice("U1", QuestionLevel.Understand, E1)));

        var (picked, shortfalls) = ExamGenerator.Draw(bank, [6, 1, 0, 0], new Random(7));
        Assert.Empty(shortfalls);
        Assert.Equal(7, picked.Count);
        Assert.Equal(7, picked.Select(x => x.Id).Distinct().Count());
        var recall = picked.Where(x => x.Level == QuestionLevel.Recall).GroupBy(x => x.PrimarySkillId).ToDictionary(g => g.Key, g => g.Count());
        Assert.All(new[] { E1, E2, E3 }, skill => Assert.Equal(2, recall[skill]));

        var (none, missing) = ExamGenerator.Draw(bank, [4, 3, 2, 1], new Random(7));
        Assert.Empty(none);
        Assert.Equal([QuestionLevel.Understand, QuestionLevel.Apply, QuestionLevel.Advanced], missing.Select(x => x.Level));
        Assert.Equal((3, 1), (missing[0].Needed, missing[0].Available));
    }

    [Fact]
    public void Result_levels_take_the_nearest_of_the_four_and_round_ties_up()
    {
        Assert.Equal(0, ResultLevels.Nearest(0, 10));
        Assert.Equal(25, ResultLevels.Nearest(1, 10));
        Assert.Equal(75, ResultLevels.Nearest(7, 10));
        Assert.Equal(75, ResultLevels.Nearest(6, 8));
        Assert.Equal(50, ResultLevels.Nearest(5, 10));
        Assert.Equal(75, ResultLevels.Nearest(5, 8)); // 62.5 lies between 50 and 75
        Assert.Equal(100, ResultLevels.Nearest(9, 10));
    }

    [Fact]
    public void Lessons_pair_with_sessions_in_order_skipping_cancelled_ones_and_manual_links_win()
    {
        var curriculum = new ClassCurriculum("owner", Guid.NewGuid(), new("Toán", "Lớp 2", "HK1", "KNTT", 80, 5, 2, 0), DateTimeOffset.UnixEpoch);
        var rows = Enumerable.Range(1, 3).Select(n => new LessonImportRow(n, n, "", $"Buổi {n}", "", "", "", "", [])).ToList();
        Assert.Empty(curriculum.ImportLessons(rows, DateTimeOffset.UnixEpoch).Issues);
        var lessons = curriculum.Lessons;
        var d = new DateOnly(2026, 9, 7);
        ScheduledSession S(int day, string status) => new(Guid.NewGuid(), d.AddDays(day), new(17, 0), status);
        var sessions = new[] { S(0, "held"), S(2, "cancelled"), S(4, "held"), S(7, "planned") };

        var auto = LessonSchedule.Pair(lessons, sessions, []);
        Assert.Equal([sessions[0].Id, sessions[2].Id, sessions[3].Id], auto.Select(x => x.Session!.Id));

        var link = new LessonSessionLink("owner", curriculum.ClassId, lessons[0].Id, sessions[3].Id, DateTimeOffset.UnixEpoch);
        var manual = LessonSchedule.Pair(lessons, sessions, [link]);
        Assert.True(manual[0].Manual);
        Assert.Equal(sessions[3].Id, manual[0].Session!.Id);
        Assert.Equal([sessions[0].Id, sessions[2].Id], manual.Skip(1).Select(x => x.Session!.Id));
    }

    [Fact]
    public void Exam_results_are_pooled_until_they_reach_min_tasks()
    {
        var rule = new MasteryRule(80, 5, 2, 2);
        ConfirmedResult Exam(int day, int tasks, int correct) =>
            new(Guid.NewGuid(), "Đề", new DateOnly(2026, 10, 1).AddDays(day), SkillResultStatus.Assessed, tasks, correct, ResultSource.Exam);

        var thin = Competency.Evaluate(true, rule, [Exam(1, 2, 2), Exam(2, 2, 2)]);
        Assert.Equal(CompetencyState.Insufficient, thin.State);
        Assert.All(thin.Evidence, x => Assert.True(x.Counted));

        Assert.Equal(CompetencyState.Mastered, Competency.Evaluate(true, rule, [Exam(1, 2, 2), Exam(2, 2, 2), Exam(3, 2, 1)]).State);
        Assert.Equal(CompetencyState.NotMastered, Competency.Evaluate(true, rule, [Exam(1, 2, 1), Exam(2, 2, 1), Exam(3, 2, 2)]).State);

        // The window holds MinTasks × RequiredAttempts questions: old weak answers drop out once enough new ones exist.
        var old = Enumerable.Range(0, 5).Select(i => Exam(i, 2, 0));
        var recent = Enumerable.Range(10, 5).Select(i => Exam(i, 2, 2));
        var result = Competency.Evaluate(true, rule, [.. old, .. recent]);
        Assert.Equal(CompetencyState.Mastered, result.State);
        Assert.Equal(5, result.Evidence.Count(x => x.Counted));
    }

    [Fact]
    public void Manual_results_keep_rule_34_and_the_newer_source_decides_when_both_conclude()
    {
        var rule = new MasteryRule(80, 5, 2, 2);
        ConfirmedResult Manual(int day, int correct) => new(Guid.NewGuid(), "Bài", new DateOnly(2026, 10, 1).AddDays(day), SkillResultStatus.Assessed, 5, correct);
        ConfirmedResult Exam(int day, int correct) => new(Guid.NewGuid(), "Đề", new DateOnly(2026, 10, 1).AddDays(day), SkillResultStatus.Assessed, 5, correct, ResultSource.Exam);

        Assert.Equal(CompetencyState.Mastered, Competency.Evaluate(true, rule, [Manual(1, 5), Manual(2, 4)]).State);
        Assert.Equal(CompetencyState.NotMastered, Competency.Evaluate(true, rule, [Manual(1, 5), Manual(2, 4), Exam(5, 1)]).State);
        Assert.Equal(CompetencyState.Mastered, Competency.Evaluate(true, rule, [Exam(1, 1), Manual(4, 5), Manual(5, 5)]).State);
        Assert.Equal(CompetencyState.NotTaught, Competency.Evaluate(false, rule, [Exam(1, 5)]).State);
    }

    [Fact]
    public void Seat_grading_counts_right_answers_per_primary_skill_and_never_shows_the_order_twice_the_same_way_by_accident()
    {
        var questions = new[]
        {
            Make(Blanks("A", "8 + 5 = [ ]", ["12", "13"], [["13"]])),
            Make(Choice("B", QuestionLevel.Recall, E2)),
            Make(Choice("C", QuestionLevel.Recall, E2))
        };
        var exam = new Exam("owner", Guid.NewGuid(), "Đề 1", [3, 0, 0, 0], new(1, 3, []), 30, questions.Select(x => x.Snapshot()), DateTimeOffset.UnixEpoch);
        var student = Guid.NewGuid();
        Assert.Equal(200, exam.Open(Guid.NewGuid(), [(student, "Nguyễn Văn An")], 1, DateTimeOffset.UnixEpoch).Status);
        var seat = exam.Seats.Single();
        Assert.Equal(JoinOutcome.WrongCode, seat.Join(exam, "xxxx", DateTimeOffset.UnixEpoch));
        Assert.Equal(JoinOutcome.Ok, seat.Join(exam, seat.Code, DateTimeOffset.UnixEpoch));
        Assert.Equal(AttemptStatus.InProgress, seat.AttemptStatus);
        Assert.Equal(DateTimeOffset.UnixEpoch.AddMinutes(30), seat.Deadline);

        Assert.Equal(200, seat.SaveAnswer(exam, 1, ["13"], DateTimeOffset.UnixEpoch).Status);
        Assert.Equal(200, seat.SaveAnswer(exam, 2, ["B"], DateTimeOffset.UnixEpoch).Status);
        Assert.Equal(200, seat.SaveAnswer(exam, 3, ["A"], DateTimeOffset.UnixEpoch).Status);
        Assert.Equal(400, seat.SaveAnswer(exam, 1, ["13", "1"], DateTimeOffset.UnixEpoch).Status);

        Assert.True(seat.ExpireIfDue(exam, DateTimeOffset.UnixEpoch.AddMinutes(31)));
        Assert.Equal(AttemptStatus.AutoSubmitted, seat.AttemptStatus);
        Assert.Equal(2, seat.CorrectCount);
        var breakdown = seat.SkillBreakdown(exam);
        Assert.Equal(new SkillScore(1, 1m, 1m, 0), breakdown[E1]);
        Assert.Equal(new SkillScore(2, 1m, 2m, 0), breakdown[E2]);
        Assert.Equal(3, seat.PresentedItems(exam).Select(x => x.Order).Distinct().Count());
        Assert.Equal(400, seat.SaveAnswer(exam, 2, ["A"], DateTimeOffset.UnixEpoch.AddMinutes(32)).Status);
    }

    private static (Exam Exam, ExamSeat Seat) Running()
    {
        var questions = new[] { Make(Blanks("A", "8 + 5 = [ ]", ["12", "13"], [["13"]])), Make(Choice("B", QuestionLevel.Recall, E2)) };
        var exam = new Exam("owner", Guid.NewGuid(), "Đề 1", [2, 0, 0, 0], new(1, 2, []), 30, questions.Select(x => x.Snapshot()), DateTimeOffset.UnixEpoch);
        exam.Open(Guid.NewGuid(), [(Guid.NewGuid(), "Nguyễn Văn An")], 1, DateTimeOffset.UnixEpoch);
        var seat = exam.Seats.Single();
        seat.Join(exam, seat.Code, DateTimeOffset.UnixEpoch);
        return (exam, seat);
    }
    private static readonly DateTimeOffset Due = DateTimeOffset.UnixEpoch.AddMinutes(30);

    [Fact]
    public void Gia_han_moves_one_deadline_before_it_passes_up_to_sixty_minutes_in_all()
    {
        var (exam, seat) = Running();
        var t = DateTimeOffset.UnixEpoch.AddMinutes(10);
        Assert.Equal(200, exam.Extend(seat.StudentId, 10, exam.Version, "owner", t).Outcome.Status);
        Assert.Equal((Due.AddMinutes(10), 10), (seat.Deadline, seat.ExtraMinutes));
        Assert.Single(exam.TakeAdded().OfType<ExamExtension>());
        Assert.Equal(409, exam.Extend(seat.StudentId, 5, exam.Version - 1, "owner", t).Outcome.Status);
        Assert.Equal(400, exam.Extend(seat.StudentId, 0, exam.Version, "owner", t).Outcome.Status);
        Assert.Equal(400, exam.Extend(seat.StudentId, 31, exam.Version, "owner", t).Outcome.Status);
        Assert.Equal(200, exam.Extend(seat.StudentId, 30, exam.Version, "owner", t).Outcome.Status);
        var over = exam.Extend(seat.StudentId, 21, exam.Version, "owner", t).Outcome;
        Assert.Equal(400, over.Status);
        Assert.Contains("đã thêm 40 phút", over.Errors!["minutes"][0]);
        Assert.Equal(200, exam.Extend(seat.StudentId, 20, exam.Version, "owner", t).Outcome.Status);
        Assert.Equal(Due.AddMinutes(60), seat.Deadline);

        // Past the real deadline (grace not counted): refused; once the grace is over the attempt is submitted.
        (exam, seat) = Running();
        var late = exam.Extend(seat.StudentId, 5, exam.Version, "owner", Due).Outcome;
        Assert.Equal(400, late.Status);
        Assert.Equal((AttemptStatus.InProgress, Due), (seat.AttemptStatus, seat.Deadline));
        Assert.Equal(400, exam.Extend(seat.StudentId, 5, exam.Version, "owner", Due.AddSeconds(16)).Outcome.Status);
        Assert.Equal(AttemptStatus.AutoSubmitted, seat.AttemptStatus);
    }

    [Fact]
    public void Gia_han_for_the_class_extends_running_attempts_only_and_counts_the_skipped()
    {
        var questions = new[] { Make(Blanks("A", "8 + 5 = [ ]", ["12", "13"], [["13"]])), Make(Choice("B", QuestionLevel.Recall, E2)) };
        var exam = new Exam("owner", Guid.NewGuid(), "Đề 1", [2, 0, 0, 0], new(1, 2, []), 30, questions.Select(x => x.Snapshot()), DateTimeOffset.UnixEpoch);
        exam.Open(Guid.NewGuid(), new[] { "An", "Bình", "Chi", "Dũng", "Em" }.Select(n => (Guid.NewGuid(), n)), 1, DateTimeOffset.UnixEpoch);
        var seats = exam.Seats.OrderBy(s => s.StudentName).ToList();
        var start = DateTimeOffset.UnixEpoch;
        seats[0].Join(exam, seats[0].Code, start);                        // An: running
        seats[1].Join(exam, seats[1].Code, start.AddMinutes(20));        // Bình: running, joined later
        seats[2].Join(exam, seats[2].Code, start);                        // Chi: submitted
        Assert.Equal(200, seats[2].SubmitByStudent(exam, [], start.AddMinutes(5)).Status);
        seats[3].Join(exam, seats[3].Code, start.AddMinutes(-5));         // Dũng: past the deadline at minute 25
        // Em never joined.
        var now = start.AddMinutes(26);
        var (outcome, extended, skipped) = exam.Extend(null, 15, exam.Version, "owner", now);
        Assert.Equal((200, 2, 3), (outcome.Status, extended, skipped));
        Assert.Equal((Due.AddMinutes(15), start.AddMinutes(65)), (seats[0].Deadline, seats[1].Deadline));
        Assert.Equal((0, 0, 0), (seats[2].ExtraMinutes, seats[3].ExtraMinutes, seats[4].ExtraMinutes));
        Assert.Equal(AttemptStatus.None, seats[4].AttemptStatus);
        Assert.Equal(AttemptStatus.AutoSubmitted, seats[3].AttemptStatus);

        // An exam without a duration has nothing to extend.
        var open = new Exam("owner", Guid.NewGuid(), "Đề 2", [2, 0, 0, 0], new(1, 2, []), null, questions.Select(x => x.Snapshot()), start);
        open.Open(Guid.NewGuid(), [(Guid.NewGuid(), "An")], 1, start);
        Assert.Equal(400, open.Extend(null, 5, open.Version, "owner", start).Outcome.Status);
    }

    [Fact]
    public void Connection_is_online_within_a_minute_of_being_seen_and_only_for_a_running_attempt()
    {
        var (exam, seat) = Running();
        var start = DateTimeOffset.UnixEpoch;
        Assert.Equal((ExamConnection.Online, 0), ExamConnection.Of(seat, start.AddSeconds(60)));
        Assert.Equal((ExamConnection.Offline, 1), ExamConnection.Of(seat, start.AddSeconds(61)));
        Assert.Equal((ExamConnection.Offline, 4), ExamConnection.Of(seat, start.AddMinutes(4.5)));
        Assert.Equal(200, seat.SubmitByStudent(exam, [], start.AddMinutes(5)).Status);
        Assert.Null(ExamConnection.Of(seat, start.AddMinutes(5)));
    }

    [Fact]
    public void Item_analysis_counts_submitted_attempts_and_names_the_common_wrong_answers()
    {
        var essay = new QuestionInput("C", QuestionType.Essay, QuestionLevel.Apply, E3, [], null, "Giải thích vì sao", null, [], [], false, 0, 2m);
        var questions = new[] { Make(Blanks("A", "8 + 5 = [ ]", ["12", "13"], [["13"]])), Make(Choice("B", QuestionLevel.Recall, E2)), Make(essay) };
        var exam = new Exam("owner", Guid.NewGuid(), "Đề 1", [2, 0, 1, 0], new(1, 2, []), 30, questions.Select(x => x.Snapshot()), DateTimeOffset.UnixEpoch);
        var names = new[] { "An", "Bình", "Chi", "Dũng", "Em" };
        exam.Open(Guid.NewGuid(), names.Select(n => (Guid.NewGuid(), n)), 1, DateTimeOffset.UnixEpoch);
        var at = DateTimeOffset.UnixEpoch.AddMinutes(5);
        foreach (var seat in exam.Seats) seat.Join(exam, seat.Code, DateTimeOffset.UnixEpoch);
        var seats = exam.Seats.OrderBy(s => s.StudentName).ToList();
        // An: all right; Bình and Chi: 12 and A; Dũng: 14 and C, essay blank; Em still working (not counted).
        Assert.Equal(200, seats[0].SubmitByStudent(exam, [(1, ["13"]), (2, ["B"]), (3, ["Vì…"])], at).Status);
        Assert.Equal(200, seats[1].SubmitByStudent(exam, [(1, ["12"]), (2, ["A"]), (3, ["Không biết"])], at).Status);
        Assert.Equal(200, seats[2].SubmitByStudent(exam, [(1, ["12"]), (2, ["A"])], at).Status);
        Assert.Equal(200, seats[3].SubmitByStudent(exam, [(1, ["14"]), (2, ["C"])], at).Status);
        Assert.Equal(200, seats[4].SaveAnswer(exam, 1, ["12"], at).Status);
        Assert.Equal(200, seats[0].Grade(exam, 3, 2m, null, at).Status);

        var items = ItemAnalyses.Of(exam);
        Assert.Equal([1, 2, 3], items.Select(x => x.Order));
        var fill = items[0];
        Assert.Equal((4, 1, 3, 0, 0), (fill.Submitted, fill.Right, fill.Wrong, fill.Blank, fill.Pending));
        Assert.Equal([(["12"], 2), (["14"], 1)], fill.CommonWrong.Select(x => (x.Values, x.Count)));
        var choice = items[1];
        Assert.Equal((1, 3), (choice.Right, choice.Wrong));
        Assert.Equal("A", choice.CommonWrongOption);
        Assert.Equal([("A", 2, false), ("B", 1, true), ("C", 1, false)], choice.Options.Select(o => (o.Key, o.Count, o.Correct)));
        var open = items[2];
        Assert.Equal((1, 0, 2, 1), (open.Right, open.Wrong, open.Blank, open.Pending));
        Assert.Empty(open.Options);
    }

    [Fact]
    public void Submitting_again_changes_nothing_and_keeps_the_first_submit_time()
    {
        var (exam, seat) = Running();
        Assert.Equal(200, seat.SubmitByStudent(exam, [(1, ["13"])], DateTimeOffset.UnixEpoch.AddMinutes(5)).Status);
        Assert.Equal(AttemptStatus.Submitted, seat.AttemptStatus);
        var (version, at, answers) = (seat.Version, seat.SubmittedAt, seat.AnswersJson);
        Assert.Equal(200, seat.SubmitByStudent(exam, [(2, ["A"])], DateTimeOffset.UnixEpoch.AddMinutes(6)).Status);
        Assert.Equal((version, at, answers), (seat.Version, seat.SubmittedAt, seat.AnswersJson));
        Assert.Equal(AttemptStatus.Submitted, seat.AttemptStatus);
    }

    [Fact]
    public void Answers_sent_with_the_submit_count_until_the_deadline_plus_the_grace()
    {
        // Before the deadline: submitted, with the answers.
        var (exam, seat) = Running();
        Assert.Equal(200, seat.SubmitByStudent(exam, [(1, ["13"])], Due.AddSeconds(-1)).Status);
        Assert.Equal((AttemptStatus.Submitted, 1, 1), (seat.AttemptStatus, seat.AnsweredCount, seat.CorrectCount));

        // Within the grace: auto-submitted, the answers still count.
        (exam, seat) = Running();
        Assert.Equal(200, seat.SubmitByStudent(exam, [(1, ["13"])], Due.AddSeconds(14)).Status);
        Assert.Equal((AttemptStatus.AutoSubmitted, 1, 1), (seat.AttemptStatus, seat.AnsweredCount, seat.CorrectCount));

        // After the grace: only what was saved is scored.
        (exam, seat) = Running();
        Assert.Equal(200, seat.SaveAnswer(exam, 2, ["A"], DateTimeOffset.UnixEpoch).Status);
        Assert.Equal(200, seat.SubmitByStudent(exam, [(1, ["13"])], Due.AddSeconds(16)).Status);
        Assert.Equal(AttemptStatus.AutoSubmitted, seat.AttemptStatus);
        Assert.False(seat.Answers.ContainsKey(1));
        Assert.Equal(1, seat.AnsweredCount);
    }

    [Fact]
    public void A_save_within_the_grace_does_not_submit_and_a_malformed_answer_refuses_the_submit()
    {
        var (exam, seat) = Running();
        Assert.False(seat.ExpireIfDue(exam, Due.AddSeconds(10)));
        Assert.Equal(200, seat.SaveAnswer(exam, 1, ["13"], Due.AddSeconds(10)).Status);
        Assert.Equal(AttemptStatus.InProgress, seat.AttemptStatus);
        var version = seat.Version;
        Assert.Equal(400, seat.SubmitByStudent(exam, [(2, ["A"]), (1, ["13", "1"])], Due.AddSeconds(11)).Status);
        Assert.Equal(400, seat.SubmitByStudent(exam, [(1, [new string('9', 101)])], Due.AddSeconds(11)).Status);
        Assert.Equal(400, seat.SubmitByStudent(exam, [(9, ["A"])], Due.AddSeconds(11)).Status);
        Assert.Equal((AttemptStatus.InProgress, version), (seat.AttemptStatus, seat.Version));
        Assert.False(seat.Answers.ContainsKey(2));
        Assert.True(seat.ExpireIfDue(exam, Due.AddSeconds(15)));
        Assert.Equal(AttemptStatus.AutoSubmitted, seat.AttemptStatus);
    }

    [Fact]
    public void Closing_the_exam_submits_running_attempts_at_once_without_grace()
    {
        var (exam, seat) = Running();
        Assert.Equal(200, exam.Close(exam.Version, DateTimeOffset.UnixEpoch.AddMinutes(1)).Status);
        Assert.Equal(AttemptStatus.AutoSubmitted, seat.AttemptStatus);
        Assert.Equal(DateTimeOffset.UnixEpoch.AddMinutes(1), seat.SubmittedAt);
    }

    [Fact]
    public void Five_wrong_codes_lock_the_seat_until_the_teacher_resets_it()
    {
        var exam = new Exam("owner", Guid.NewGuid(), "Đề 1", [1, 0, 0, 0], new(1, 1, []), null, [Make(Choice("A", QuestionLevel.Recall, E1)).Snapshot()], DateTimeOffset.UnixEpoch);
        var student = Guid.NewGuid();
        exam.Open(Guid.NewGuid(), [(student, "An")], 1, DateTimeOffset.UnixEpoch);
        var seat = exam.Seats.Single();
        for (var i = 0; i < 4; i++) Assert.Equal(JoinOutcome.WrongCode, seat.Join(exam, "zzzz", DateTimeOffset.UnixEpoch));
        Assert.Equal(JoinOutcome.Locked, seat.Join(exam, "zzzz", DateTimeOffset.UnixEpoch));
        Assert.Equal(JoinOutcome.Locked, seat.Join(exam, seat.Code, DateTimeOffset.UnixEpoch));
        Assert.Equal(200, exam.ResetSeat(student, exam.Version).Status);
        Assert.Equal(JoinOutcome.Ok, seat.Join(exam, seat.Code, DateTimeOffset.UnixEpoch));
    }

    [Fact]
    public void The_downloadable_template_reads_back_as_the_whole_sample_without_issues()
    {
        using var stream = new MemoryStream(WorkbookFormat.BuildTemplate());
        var bundle = WorkbookFormat.Read(stream);
        Assert.Empty(bundle.Issues);
        Assert.Equal("Toán", bundle.Info.Subject);
        Assert.Equal(9, bundle.Skills.Count);
        Assert.Equal(30, bundle.Lessons.Count);
        Assert.Equal(Enumerable.Range(1, 30), bundle.Lessons.Select(x => x.No));
        Assert.Equal(["E3", "E7"], bundle.Lessons[3].SkillCodes);
        Assert.Equal(Toan2Hk1Sample.Questions.Length, bundle.Questions.Count);
        var fill = bundle.Questions.Single(x => x.Code == "T2-002");
        Assert.Equal([">", "<", "="], fill.Chips);
        Assert.Equal("<", fill.Answer);
    }

    [Fact]
    public void Display_names_show_the_given_name_and_the_family_initial_only()
    {
        Assert.Equal("An N.", EducationKeeptrack.Learning.Application.ExamTakeService.DisplayName("Nguyễn Văn An"));
        Assert.Equal("Bình", EducationKeeptrack.Learning.Application.ExamTakeService.DisplayName("Bình"));
    }

    [Fact]
    public void Two_children_never_get_the_same_button()
    {
        Guid a = Guid.NewGuid(), b = Guid.NewGuid(), c = Guid.NewGuid(), d = Guid.NewGuid(), e = Guid.NewGuid();
        var names = EducationKeeptrack.Learning.Application.ExamTakeService.DisplayNames(
            [(a, "Nguyễn Văn An"), (b, "Nguyễn Thị An"), (c, "Trần Bình"), (d, "Nguyễn Văn An"), (e, "Lê Chi")]);
        Assert.Equal("Bình T.", names[c]);
        Assert.Equal("Chi L.", names[e]);
        Assert.Equal("An T. N.", names[b]);
        Assert.Equal(5, names.Values.Distinct().Count());
        Assert.StartsWith("An V. N. (", names[a]);
    }
}
