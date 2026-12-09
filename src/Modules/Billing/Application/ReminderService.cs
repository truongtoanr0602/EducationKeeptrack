using System.Globalization;
using EducationKeeptrack.Billing.Domain;
using EducationKeeptrack.Billing.Infrastructure;
using EducationKeeptrack.Contracts;
using Microsoft.EntityFrameworkCore;

namespace EducationKeeptrack.Billing.Application;

public record ReminderView(Guid StudentId, string Month, string AmountVnd, DateTimeOffset RemindedAt);
public record ReminderSummary(Guid StudentId, int Count, DateTimeOffset LastAt, string LastAmountVnd);
public record ReminderList(string Month, IReadOnlyList<ReminderSummary> Students);

/// <summary>Records and lists the debt reminders a teacher sent parents for one class and month.</summary>
public sealed class ReminderService(BillingDatabase db, IClassroomBillingSource classroom, TimeProvider clock)
{
    public async Task<BillingResult<ReminderList>> ListAsync(string owner, Guid classId, string month, CancellationToken ct)
    {
        if (!DateOnly.TryParseExact((month ?? "") + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var period))
            return new(null, BillingFailure.Invalid, Errors: new() { ["month"] = ["Tháng không hợp lệ."] });
        if (await classroom.ReadClassAsync(owner, classId, ct) is null) return new(null, BillingFailure.NotFound);
        var rows = await db.DebtReminders.AsNoTracking()
            .Where(x => x.OwnerId == owner && x.ClassId == classId && x.Period == period).ToListAsync(ct);
        var students = rows.GroupBy(x => x.StudentId).Select(g =>
        {
            var last = g.MaxBy(x => x.RemindedAt)!;
            return new ReminderSummary(g.Key, g.Count(), last.RemindedAt, Money(last.AmountVnd));
        }).ToList();
        return new(new ReminderList(month!, students));
    }

    public async Task<BillingResult<ReminderView>> AddAsync(string owner, Guid classId, ReminderInput input, CancellationToken ct)
    {
        var errors = input.Validate();
        if (errors.Count > 0) return new(null, BillingFailure.Invalid, Errors: errors);
        var source = await classroom.ReadClassAsync(owner, classId, ct);
        if (source is null || !source.Students.Any(x => x.Id == input.StudentId)) return new(null, BillingFailure.NotFound);
        var reminder = new DebtReminder(owner, classId, input, clock.GetUtcNow());
        db.DebtReminders.Add(reminder);
        await db.SaveChangesAsync(ct);
        return new(new ReminderView(reminder.StudentId, input.Month, Money(reminder.AmountVnd), reminder.RemindedAt));
    }

    private static string Money(decimal value) => value.ToString("0", CultureInfo.InvariantCulture);
}
