using System.Globalization;
using EducationKeeptrack.Billing.Domain;
using EducationKeeptrack.Contracts;
namespace EducationKeeptrack.Billing.Application;

/// <param name="CollectedVnd">Paid towards that month's own fees (receipt allocations and reserve uses for the month), whenever the money came.</param>
public record StatsMoney(string Month, string FeesVnd, string ReceivedVnd, string CollectedVnd = "0");
/// <summary>What the money received in the month paid: earlier months' fees, this month's, or later months / still unallocated (excess, prepaid).</summary>
public record StatsReceivedSplit(string EarlierVnd, string ThisMonthVnd, string LaterVnd);
public record StatsClass(Guid ClassId, string Name, string Subject, int Students, string FeesVnd, string ReceivedVnd, string DebtVnd,
    int SessionsHeld, int SessionsCancelled, int Minutes, string? FeePerHourVnd);
public record StatsAbsence(Guid ClassId, string ClassName, Guid StudentId, string Name, int Absent, int Held);
public record StatsMove(Guid ClassId, string ClassName, Guid StudentId, string Name, DateOnly Date);
public record StatsView(string Month, StatsMoney ThisMonth, StatsMoney PreviousMonth, string DebtVnd, IReadOnlyList<StatsMoney> Months,
    int SessionsHeld, int Minutes, string? FeePerHourVnd, IReadOnlyList<StatsClass> Classes, IReadOnlyList<StatsAbsence> Absences,
    IReadOnlyList<StatsMove> Joined, IReadOnlyList<StatsMove> Left, StatsReceivedSplit ReceivedSplit);

/// <summary>
/// The Thống kê screen (round 4, Q6): one month across every class, or one class.
/// Definitions, the same as the rest of the app so the figures never disagree with Học phí:
/// - fees of a month: the period balances of that month (as <see cref="MonthSummaryService"/>);
/// - received in a month: active receipts by the date the money was received, whatever period they pay; split by what it paid
///   (earlier months, this month, later / unallocated), because early in a month most of it is last month's fees;
/// - collected for a month: what has been paid towards that month's fees, whenever (allocations + reserve uses);
/// - debt: what is still owed today, all periods;
/// - teaching time: held sessions only, end minus start; fee per hour = the month's fees / held hours;
/// - frequent absence: 3 or more "absent" marks (excused or not) on held sessions of the month;
/// - joined / left: an enrollment that starts / ends within the month.
/// Classes with sessions but no money yet still count for teaching time, absences and students.
/// </summary>
public sealed class StatsService(IBillingRepository repository, IClassroomBillingSource classroom)
{
    public const int AbsenceThreshold = 3;

    public async Task<BillingResult<StatsView>> MonthAsync(string owner, string month, Guid? classId, CancellationToken ct)
    {
        if (!DateOnly.TryParseExact(month + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var first))
            return new(null, BillingFailure.Invalid, Errors: new() { ["month"] = ["Tháng không hợp lệ (yyyy-MM)."] });
        var last = first.AddMonths(1).AddDays(-1);
        var refs = (await classroom.ListClassesAsync(owner, ct)).Where(x => classId is null || x.Id == classId).ToArray();
        if (classId is not null && refs.Length == 0) return new(null, BillingFailure.NotFound);
        // One Classroom read for every class (not only those with money), then the billing rows of all classes.
        var sources = (await classroom.ReadClassesAsync(owner, refs.Select(x => x.Id).ToArray(), ct)).ToDictionary(x => x.Id);
        var snapshots = await repository.SnapshotsAsync(owner, ct);

        var months = Enumerable.Range(0, 6).Select(i => first.AddMonths(i - 5)).ToArray();
        var fees = months.ToDictionary(x => x, _ => 0m);
        var received = months.Append(first.AddMonths(-1)).Distinct().ToDictionary(x => x, _ => 0m);
        fees.TryAdd(first.AddMonths(-1), 0m);
        var collected = fees.Keys.ToDictionary(x => x, _ => 0m);
        decimal earlier = 0, forMonth = 0, later = 0;
        decimal debt = 0;
        int held = 0, minutes = 0;
        var classes = new List<StatsClass>();
        var absences = new List<StatsAbsence>();
        var joined = new List<StatsMove>();
        var left = new List<StatsMove>();
        foreach (var item in refs)
        {
            if (!sources.TryGetValue(item.Id, out var source)) continue;
            decimal classFees = 0, classReceived = 0, classDebt = 0;
            if (snapshots.TryGetValue(item.Id, out var snapshot))
            {
                var balances = PeriodBalance.Calculate(snapshot.Sessions, snapshot.Receipts, snapshot.PaymentReviews, snapshot.Adjustments, snapshot.ReserveUses);
                foreach (var period in fees.Keys.ToArray()) fees[period] += balances.Where(x => x.Period == period).Sum(x => x.Fees);
                foreach (var period in collected.Keys.ToArray()) collected[period] += balances.Where(x => x.Period == period).Sum(x => x.Allocated + x.ReserveUsed);
                foreach (var receipt in snapshot.Receipts.Where(x => x.Status == "active" && x.ReceivedOn >= first && x.ReceivedOn <= last))
                {
                    earlier += receipt.Allocations.Where(a => a.Period < first).Sum(a => a.AmountVnd);
                    forMonth += receipt.Allocations.Where(a => a.Period == first).Sum(a => a.AmountVnd);
                    later += receipt.Allocations.Where(a => a.Period > first).Sum(a => a.AmountVnd) + receipt.UnallocatedVnd;
                }
                foreach (var period in received.Keys.ToArray())
                    received[period] += snapshot.Receipts.Where(x => x.Status == "active" && x.ReceivedOn >= period && x.ReceivedOn <= period.AddMonths(1).AddDays(-1)).Sum(x => x.AmountVnd);
                classFees = balances.Where(x => x.Period == first).Sum(x => x.Fees);
                classReceived = snapshot.Receipts.Where(x => x.Status == "active" && x.ReceivedOn >= first && x.ReceivedOn <= last).Sum(x => x.AmountVnd);
                classDebt = balances.Sum(x => x.Debt);
                debt += classDebt;
            }
            var inMonth = source.Sessions.Where(x => x.Date >= first && x.Date <= last).ToArray();
            var heldSessions = inMonth.Where(x => x.Status == "held").ToArray();
            var classMinutes = heldSessions.Sum(x => x.EndTime is { } end ? (int)(end - x.StartTime).TotalMinutes : 0);
            held += heldSessions.Length; minutes += classMinutes;
            var names = source.Students.ToDictionary(x => x.Id, x => x.Name);
            foreach (var group in heldSessions.SelectMany(s => s.Attendance).GroupBy(x => x.StudentId))
            {
                var absent = group.Count(x => x.Status == "absent");
                if (absent >= AbsenceThreshold && names.TryGetValue(group.Key, out var name))
                    absences.Add(new(item.Id, item.Name, group.Key, name, absent, group.Count()));
            }
            var enrollments = source.Enrollments ?? [];
            foreach (var e in enrollments)
            {
                if (!names.TryGetValue(e.StudentId, out var name)) continue;
                if (e.StartDate >= first && e.StartDate <= last) joined.Add(new(item.Id, item.Name, e.StudentId, name, e.StartDate));
                if (e.EndDate is { } end && end >= first && end <= last) left.Add(new(item.Id, item.Name, e.StudentId, name, end));
            }
            var active = enrollments.Where(e => e.StartDate <= last && (e.EndDate is null || e.EndDate >= first)).Select(e => e.StudentId).Distinct().Count();
            classes.Add(new(item.Id, item.Name, item.Subject, active, Text(classFees), Text(classReceived), Text(classDebt),
                heldSessions.Length, inMonth.Count(x => x.Status == "cancelled"), classMinutes, PerHour(classFees, classMinutes)));
        }
        var thisFees = fees[first];
        return new(new StatsView(
            month,
            new(month, Text(thisFees), Text(received[first]), Text(collected[first])),
            new(Month(first.AddMonths(-1)), Text(fees[first.AddMonths(-1)]), Text(received[first.AddMonths(-1)]), Text(collected[first.AddMonths(-1)])),
            Text(debt),
            months.Select(x => new StatsMoney(Month(x), Text(fees[x]), Text(received[x]), Text(collected[x]))).ToArray(),
            held, minutes, PerHour(thisFees, minutes),
            classes,
            absences.OrderByDescending(x => x.Absent).ThenBy(x => x.Name).ToArray(),
            joined.OrderBy(x => x.Date).ThenBy(x => x.Name).ToArray(),
            left.OrderBy(x => x.Date).ThenBy(x => x.Name).ToArray(),
            new(Text(earlier), Text(forMonth), Text(later))));
    }

    // No figure (not "0 đ/giờ") while a class has no fee yet.
    private static string? PerHour(decimal fees, int minutes) => minutes > 0 && fees > 0 ? Text(Math.Round(fees * 60 / minutes, 0, MidpointRounding.AwayFromZero)) : null;
    private static string Month(DateOnly first) => first.ToString("yyyy-MM", CultureInfo.InvariantCulture);
    private static string Text(decimal value) => value.ToString("0", CultureInfo.InvariantCulture);
}
