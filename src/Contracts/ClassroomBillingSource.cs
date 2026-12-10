namespace EducationKeeptrack.Contracts;

public record BillingStudentSource(Guid Id, string Name);
public record BillingAttendanceSource(Guid StudentId, string Status, int Version);
public record BillingSessionSource(Guid Id, DateOnly Date, TimeOnly StartTime, string Status, string Kind, int Version, IReadOnlyList<BillingAttendanceSource> Attendance, TimeOnly? EndTime = null);
/// <summary>When a student joined (and left) a class: the Thống kê screen counts who came and went in a month.</summary>
public record BillingEnrollmentSource(Guid StudentId, DateOnly StartDate, DateOnly? EndDate);
public record BillingClassRef(Guid Id, string Name, string Subject);
public record BillingClassSource(Guid Id, string Name, IReadOnlyList<BillingStudentSource> Students, IReadOnlyList<BillingSessionSource> Sessions, IReadOnlyList<BillingEnrollmentSource>? Enrollments = null);

// Trusted module contract. The adapter enforces owner/class scope and returns a consistent snapshot.
public interface IClassroomBillingSource
{
    Task<IReadOnlyList<BillingClassRef>> ListClassesAsync(string owner, CancellationToken ct);
    Task<BillingClassSource?> ReadClassAsync(string owner, Guid classId, CancellationToken ct);
    /// <summary>Several classes in one consistent read, for cross-class figures; classes not found are left out.</summary>
    Task<IReadOnlyList<BillingClassSource>> ReadClassesAsync(string owner, IReadOnlyCollection<Guid> classIds, CancellationToken ct);
    Task<BillingSessionSource?> ReadSessionAsync(string owner, Guid classId, Guid sessionId, CancellationToken ct);
}
