using EducationKeeptrack.Billing.Domain;
using EducationKeeptrack.Contracts;
namespace EducationKeeptrack.Billing.Application;

// One class read once: the Classroom snapshot, the Billing snapshot and the period balances computed from
// them. The cross-class screens (debts, month summary) share this instead of calling every per-class report,
// which would read the same class several times.
internal sealed record ClassMoneyScan(BillingClassSource Source, BillingSnapshot Snapshot, PeriodBalance[] Balances, string Status);

internal static class MoneyScanner
{
    public static async Task<ClassMoneyScan?> ScanAsync(IBillingRepository repository, IClassroomBillingSource classroom, string owner, Guid classId, CancellationToken ct)
    {
        var snapshot = await repository.SnapshotAsync(owner, classId, ct);
        // A class that has never been priced or paid has no money to report; skip the heavier Classroom read.
        if (snapshot.Ledger is null && snapshot.Sessions.Count == 0 && snapshot.Receipts.Count == 0 && snapshot.Adjustments.Count == 0) return null;
        var source = await classroom.ReadClassAsync(owner, classId, ct);
        if (source is null) return null;
        var balances = PeriodBalance.Calculate(snapshot.Sessions, snapshot.Receipts, snapshot.PaymentReviews, snapshot.Adjustments, snapshot.ReserveUses);
        return new(source, snapshot, balances, PaymentService.Status(source, snapshot.Ledger, snapshot.Sessions, snapshot.PaymentReviews));
    }

    /// <summary>
    /// Every class of a teacher in two reads (all billing rows, then the Classroom rows of the classes that have money)
    /// instead of one read per class: a teacher with two thousand classes took over ten seconds for the month figures.
    /// Same skip rule and same calculation as <see cref="ScanAsync"/>.
    /// </summary>
    public static async Task<IReadOnlyDictionary<Guid, ClassMoneyScan>> ScanAllAsync(IBillingRepository repository, IClassroomBillingSource classroom, string owner, IReadOnlyCollection<Guid> classIds, CancellationToken ct)
    {
        var wanted = classIds.ToHashSet();
        var snapshots = (await repository.SnapshotsAsync(owner, ct))
            .Where(x => wanted.Contains(x.Key))
            .Where(x => !(x.Value.Ledger is null && x.Value.Sessions.Count == 0 && x.Value.Receipts.Count == 0 && x.Value.Adjustments.Count == 0))
            .ToDictionary(x => x.Key, x => x.Value);
        var sources = await classroom.ReadClassesAsync(owner, snapshots.Keys.ToArray(), ct);
        return sources.ToDictionary(source => source.Id, source =>
        {
            var snapshot = snapshots[source.Id];
            var balances = PeriodBalance.Calculate(snapshot.Sessions, snapshot.Receipts, snapshot.PaymentReviews, snapshot.Adjustments, snapshot.ReserveUses);
            return new ClassMoneyScan(source, snapshot, balances, PaymentService.Status(source, snapshot.Ledger, snapshot.Sessions, snapshot.PaymentReviews));
        });
    }
}
