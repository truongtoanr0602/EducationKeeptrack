using System.Globalization;
using System.Text.RegularExpressions;

namespace EducationKeeptrack.Billing.Domain;

public record ReminderInput(Guid StudentId, string Month, string AmountVnd)
{
    public Dictionary<string, string[]> Validate()
    {
        var errors = new Dictionary<string, string[]>();
        if (StudentId == Guid.Empty) errors["studentId"] = ["Vui lòng chọn học sinh."];
        if (!DateOnly.TryParseExact((Month ?? "") + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
            errors["month"] = ["Tháng không hợp lệ."];
        if (!Regex.IsMatch(AmountVnd ?? "", "^[1-9][0-9]{0,17}$"))
            errors["amountVnd"] = ["Số tiền nhắc phải là số nguyên đồng dương."];
        return errors;
    }
}

/// <summary>
/// The teacher sent a parent a debt reminder (by Zalo, from their own phone). Only the fact is kept, so the next time
/// the teacher sees "Đã nhắc 08/12"; the message itself never leaves the teacher's device and nothing is sent from here.
/// </summary>
public sealed class DebtReminder
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public string OwnerId { get; private set; } = "";
    public Guid ClassId { get; private set; }
    public Guid StudentId { get; private set; }
    public DateOnly Period { get; private set; }
    public decimal AmountVnd { get; private set; }
    public DateTimeOffset RemindedAt { get; private set; }

    private DebtReminder() { }
    public DebtReminder(string owner, Guid classId, ReminderInput input, DateTimeOffset at)
    {
        OwnerId = owner; ClassId = classId; StudentId = input.StudentId;
        Period = DateOnly.ParseExact(input.Month + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture);
        AmountVnd = decimal.Parse(input.AmountVnd, CultureInfo.InvariantCulture); RemindedAt = at;
    }
}
