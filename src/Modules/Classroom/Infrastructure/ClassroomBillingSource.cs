using System.Data;
using EducationKeeptrack.Contracts;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
namespace EducationKeeptrack.Classroom.Infrastructure;

public sealed class ClassroomBillingSource(IServiceScopeFactory scopes) : IClassroomBillingSource
{
    public async Task<IReadOnlyList<BillingClassRef>> ListClassesAsync(string owner, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ClassroomDatabase>();
        return await db.Classes.AsNoTracking().Where(x => x.OwnerId == owner).OrderBy(x => x.Name).ThenBy(x => x.Id)
            .Select(x => new BillingClassRef(x.Id, x.Name, x.Subject)).ToListAsync(ct);
    }
    public Task<BillingClassSource?> ReadClassAsync(string owner, Guid classId, CancellationToken ct) => ReadAsync(owner, classId, null, ct);
    public async Task<BillingSessionSource?> ReadSessionAsync(string owner, Guid classId, Guid sessionId, CancellationToken ct) =>
        (await ReadAsync(owner, classId, sessionId, ct))?.Sessions.SingleOrDefault();

    public async Task<IReadOnlyList<BillingClassSource>> ReadClassesAsync(string owner, IReadOnlyCollection<Guid> classIds, CancellationToken ct)
    {
        if (classIds.Count == 0) return [];
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ClassroomDatabase>();
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var ids = classIds.Distinct().ToArray();
        var classes = await db.Classes.AsNoTracking().Where(x => x.OwnerId == owner && ids.Contains(x.Id)).ToListAsync(ct);
        var sessions = await db.Sessions.AsNoTracking().Where(x => x.OwnerId == owner && ids.Contains(x.ClassId))
            .OrderBy(x => x.Date).ThenBy(x => x.StartTime).ThenBy(x => x.Id).ToListAsync(ct);
        var sessionIds = sessions.Select(x => x.Id).ToArray();
        var marks = await db.Attendance.AsNoTracking().Where(x => x.OwnerId == owner && sessionIds.Contains(x.SessionId)).ToListAsync(ct);
        var enrollments = await db.Enrollments.AsNoTracking().Where(x => x.OwnerId == owner && ids.Contains(x.ClassId)).ToListAsync(ct);
        var studentIds = enrollments.Select(x => x.StudentId).Concat(marks.Select(x => x.StudentId)).Distinct().ToArray();
        var students = await db.Students.AsNoTracking().Where(x => x.OwnerId == owner && studentIds.Contains(x.Id)).OrderBy(x => x.Name).ThenBy(x => x.Id)
            .Select(x => new BillingStudentSource(x.Id, x.Name)).ToListAsync(ct);
        await transaction.CommitAsync(ct);
        var sessionsByClass = sessions.ToLookup(x => x.ClassId);
        var marksBySession = marks.ToLookup(x => x.SessionId);
        var enrollmentsByClass = enrollments.ToLookup(x => x.ClassId);
        // Same shape and rules as ReadAsync, built from the rows of all classes at once.
        return classes.Select(classroom =>
        {
            var classMarks = sessionsByClass[classroom.Id].SelectMany(s => marksBySession[s.Id]).ToArray();
            var own = enrollmentsByClass[classroom.Id].ToArray();
            var ownIds = own.Select(x => x.StudentId).Concat(classMarks.Select(x => x.StudentId)).ToHashSet();
            var classStudents = students.Where(x => ownIds.Contains(x.Id)).ToArray();
            var known = classStudents.Select(x => x.Id).ToHashSet();
            var result = sessionsByClass[classroom.Id].Select(session =>
            {
                var sessionMarks = marksBySession[session.Id].ToDictionary(x => x.StudentId);
                var eligible = own.Where(x => x.StartDate <= session.Date && (x.EndDate == null || x.EndDate >= session.Date)).Select(x => x.StudentId)
                    .Concat(sessionMarks.Keys).Distinct();
                var attendance = eligible.Where(known.Contains).Select(id =>
                {
                    sessionMarks.TryGetValue(id, out var mark);
                    return new BillingAttendanceSource(id, mark?.Status ?? "unmarked", mark?.Version ?? 0);
                }).ToArray();
                return new BillingSessionSource(session.Id, session.Date, session.StartTime, session.Status, session.Kind, session.Version, attendance, session.EndTime);
            }).ToArray();
            return new BillingClassSource(classroom.Id, classroom.Name, classStudents, result,
                own.Where(x => known.Contains(x.StudentId)).Select(x => new BillingEnrollmentSource(x.StudentId, x.StartDate, x.EndDate)).ToArray());
        }).ToArray();
    }

    private async Task<BillingClassSource?> ReadAsync(string owner, Guid classId, Guid? sessionId, CancellationToken ct)
    {
        // A separate scope avoids nesting transactions inside the Classroom outbox transaction.
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ClassroomDatabase>();
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var classroom = await db.Classes.AsNoTracking().SingleOrDefaultAsync(x => x.OwnerId == owner && x.Id == classId, ct);
        if (classroom is null) return null;
        var sessions = await db.Sessions.AsNoTracking().Where(x => x.OwnerId == owner && x.ClassId == classId && (sessionId == null || x.Id == sessionId)).OrderBy(x => x.Date).ThenBy(x => x.StartTime).ThenBy(x => x.Id).ToListAsync(ct);
        var ids = sessions.Select(x => x.Id).ToArray();
        var marks = await db.Attendance.AsNoTracking().Where(x => x.OwnerId == owner && ids.Contains(x.SessionId)).ToListAsync(ct);
        var enrollments = await db.Enrollments.AsNoTracking().Where(x => x.OwnerId == owner && x.ClassId == classId).ToListAsync(ct);
        var studentIds = enrollments.Select(x => x.StudentId).Concat(marks.Select(x => x.StudentId)).Distinct().ToArray();
        var students = await db.Students.AsNoTracking().Where(x => x.OwnerId == owner && studentIds.Contains(x.Id)).OrderBy(x => x.Name).ThenBy(x => x.Id).Select(x => new BillingStudentSource(x.Id, x.Name)).ToListAsync(ct);
        var result = sessions.Select(session =>
        {
            var eligible = enrollments.Where(x => x.StartDate <= session.Date && (x.EndDate == null || x.EndDate >= session.Date)).Select(x => x.StudentId)
                .Concat(marks.Where(x => x.SessionId == session.Id).Select(x => x.StudentId)).Distinct();
            var attendance = eligible.Where(id => students.Any(x => x.Id == id)).Select(id =>
            {
                var mark = marks.SingleOrDefault(x => x.SessionId == session.Id && x.StudentId == id);
                return new BillingAttendanceSource(id, mark?.Status ?? "unmarked", mark?.Version ?? 0);
            }).ToArray();
            return new BillingSessionSource(session.Id, session.Date, session.StartTime, session.Status, session.Kind, session.Version, attendance, session.EndTime);
        }).ToArray();
        await transaction.CommitAsync(ct);
        return new(classId, classroom.Name, students, result,
            enrollments.Where(x => students.Any(s => s.Id == x.StudentId)).Select(x => new BillingEnrollmentSource(x.StudentId, x.StartDate, x.EndDate)).ToArray());
    }
}
