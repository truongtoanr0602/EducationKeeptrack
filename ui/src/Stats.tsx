import { useState } from "react";
import type { Me, TeacherClass } from "./api";
import { ApiError } from "./api";
import { useSwr } from "./swr";
import { today } from "./roster-api";
import { money } from "./tuition-api";
import { loadDebts, type DebtsView } from "./billing-api";
import { formatDate, formatMonth } from "./format-date";
import { href } from "./router";
import { MonthStepper } from "./ui/month-stepper";
import { Loading } from "./ui/loading";
import { CashflowStatistics } from "./CashflowStatistics";
import { change, collectedShare, feesBasis, fromFirstMoney, hours, loadStats, receivedBasis, shortMoney, type StatsView } from "./stats-api";

const monthShort = (month: string) => `T${Number(month.slice(5, 7))}`;
// Long lists (a big centre can have hundreds of new students in September) show the first few and a count.
const LIMIT = 8;
function More({ total }: { total: number }) {
  return total > LIMIT ? <p className="muted">và {total - LIMIT} em khác</p> : null;
}

/** A student's fee page, where the Zalo reminder with the payment QR is. */
const feeHref = (classId: string, studentId: string, month: string) =>
  `${location.pathname}?${new URLSearchParams({ tuitionStudent: studentId, tuitionMonth: month })}${href({ name: "billing", classId })}`;

function Delta({ now, before, label }: { now: string; before: string; label: string }) {
  const value = change(now, before);
  if (value === null) return <small>Tháng trước chưa có số liệu</small>;
  const sign = value > 0 ? "+" : "";
  return (
    <small className={value >= 0 ? "delta up" : "delta down"}>
      {sign}
      {value}% so với {label}
    </small>
  );
}

/**
 * Thống kê (round 4, Q5–Q6, Q20): one month across every class, or one class (#/stats/classes/<id>).
 * The money figures use the same rules as Học phí, so the two screens never disagree.
 */
export function Stats({ me, classes, classId }: { me: Me; classes: TeacherClass[]; classId?: string }) {
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const filter = classId ?? "";
  const { data, error } = useSwr<StatsView>(`stats:${month}:${filter}`, () => loadStats(month, filter));
  const { data: debts } = useSwr<DebtsView>(`stats-debts:${month}:${filter}`, () => loadDebts(month, filter, 1, 5));
  const chosen = classes.find((c) => c.id === classId);
  const previous = data ? `tháng ${formatMonth(data.previousMonth.month)}` : "";
  const top = data ? Math.max(1, ...data.months.map((m) => Number(m.collectedVnd)), ...data.months.map((m) => Number(m.feesVnd))) : 1;
  // The current month is not over: its fees are only the sessions taught so far.
  const ongoing = month === today().slice(0, 7);
  const split = data?.receivedSplit;
  const parts = split
    ? [
        { vnd: split.earlierVnd, label: "trả tháng trước" },
        { vnd: split.thisMonthVnd, label: `cho tháng ${formatMonth(month)}` },
        { vnd: split.laterVnd, label: "tiền dư, trả trước" },
      ].filter((p) => Number(p.vnd) > 0)
    : [];

  return (
    <section className="stats-screen" aria-labelledby="stats-title">
      <div className="page-heading compact">
        <div>
          <h1 id="stats-title">{chosen ? `Thống kê lớp ${chosen.name}` : "Thống kê"}</h1>
        </div>
      </div>
      <div className="stats-filters">
        <MonthStepper label="Tháng thống kê" value={month} onChange={setMonth} />
        <label className="field stats-class">
          Lớp
          <select
            value={filter}
            onChange={(e) =>
              (window.location.hash = e.target.value ? href({ name: "stats", classId: e.target.value }) : href({ name: "stats" }))
            }
          >
            <option value="">Tất cả lớp</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!!error && (
        <p role="alert" className="error">
          {error instanceof ApiError || error instanceof Error ? error.message : "Không thể tải thống kê."}
        </p>
      )}
      {!data && !error && <Loading label="Đang tải thống kê…" />}
      {data && (
        <>
          <ul className="money-figures" aria-label={`Tiền tháng ${formatMonth(month)}`}>
            <li>
              <span>Học phí tháng {formatMonth(month)}</span>
              <strong>{money(data.thisMonth.feesVnd)}</strong>
              {ongoing ? (
                <span className="money-note">{feesBasis(true)}</span>
              ) : (
                <Delta now={data.thisMonth.feesVnd} before={data.previousMonth.feesVnd} label={previous} />
              )}
            </li>
            <li>
              <span>Đã nhận trong tháng {formatMonth(month)}</span>
              <strong className="is-in">{money(data.thisMonth.receivedVnd)}</strong>
              {/* Early in a month most money received is last month's fees, so say what it paid. */}
              {parts.length > 0 && (
                <span className="money-note">
                  {parts.map((p) => `${p.label[0].toUpperCase()}${p.label.slice(1)} ${shortMoney(p.vnd, money)}`).join(" · ")}
                </span>
              )}
            </li>
            <li>
              <span>Còn nợ đến hôm nay</span>
              <strong className="is-owed">{money(data.debtVnd)}</strong>
              <small>Tất cả các tháng</small>
            </li>
          </ul>

          <div className="stats-grid">
            <section className="stats-card" aria-labelledby="stats-months">
              <h2 id="stats-months">Thu 6 tháng gần đây</h2>
              <p className="stats-legend" aria-hidden="true">
                <span className="key fees" /> Học phí <span className="key received" /> Đã thu cho tháng đó
              </p>
              <table className="stats-bars">
                <caption className="sr-only">Học phí và tiền đã thu cho học phí của từng tháng</caption>
                <thead className="sr-only">
                  <tr>
                    <th scope="col">Tháng</th>
                    <th scope="col">Học phí</th>
                    <th scope="col">Đã thu cho tháng đó</th>
                  </tr>
                </thead>
                <tbody>
                  {fromFirstMoney(data.months).map((m) => (
                    <tr key={m.month} aria-current={m.month === month ? "true" : undefined}>
                      <th scope="row">{monthShort(m.month)}</th>
                      <td>
                        <span className="bar fees" style={{ width: `${(Number(m.feesVnd) / top) * 70}%` }} />
                        <span className="bar-value">{money(m.feesVnd)}</span>
                      </td>
                      <td>
                        <span className="bar received" style={{ width: `${(Number(m.collectedVnd) / top) * 70}%` }} />
                        <span className="bar-value">
                          {money(m.collectedVnd)}
                          {/* A share of a month still under way reads as a poor collection rate; it is only said once the month is over. */}
                          {collectedShare(m) !== null && !(ongoing && m.month === month) && ` · ${collectedShare(m)}%`}
                        </span>
                        {Number(m.receivedVnd) > 0 && <span className="bar-note">Tiền nhận trong tháng: {money(m.receivedVnd)}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="stats-card" aria-labelledby="stats-remind">
              <h2 id="stats-remind">Cần nhắc học phí</h2>
              {debts && debts.items.length === 0 && <p className="muted">Không còn ai nợ học phí.</p>}
              {debts && debts.items.length > 0 && (
                <ul className="stats-list">
                  {debts.items.map((d) => (
                    <li key={`${d.classId}:${d.studentId}`}>
                      <span>
                        <strong>{d.name}</strong>
                        <small>{d.className}</small>
                      </span>
                      <span className="is-owed">{money(d.totalDebtVnd)}</span>
                      <a className="button-link" href={feeHref(d.classId, d.studentId, month)} aria-label={`Nhắc ${d.name} qua Zalo`}>
                        Nhắc
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              {debts && debts.count > debts.items.length && (
                <a className="stats-more" href={href({ name: "billing" })}>
                  Xem cả {debts.count} em ở Học phí →
                </a>
              )}
            </section>

            <section className="stats-card" aria-labelledby="stats-time">
              <h2 id="stats-time">Giờ dạy</h2>
              <ul className="stats-facts">
                <li>
                  <span>Buổi đã dạy</span>
                  <strong>{data.sessionsHeld}</strong>
                </li>
                <li>
                  <span>Thời gian dạy</span>
                  <strong>{hours(data.minutes)}</strong>
                </li>
                <li>
                  <span>Học phí mỗi giờ dạy</span>
                  <strong>{data.feePerHourVnd ? money(data.feePerHourVnd) : "—"}</strong>
                </li>
              </ul>
              <p className="muted">Chỉ tính buổi đã diễn ra. Học phí mỗi giờ = học phí tháng ÷ giờ đã dạy.</p>
            </section>

            <section className="stats-card" aria-labelledby="stats-absent">
              <h2 id="stats-absent">Chuyên cần</h2>
              {data.absences.length === 0 ? (
                <p className="muted">Không em nào vắng từ 3 buổi trở lên trong tháng.</p>
              ) : (
                <>
                  <p className="muted">Vắng từ 3 buổi trở lên trong tháng (kể cả có phép):</p>
                  <ul className="stats-list">
                    {data.absences.slice(0, LIMIT).map((a) => (
                      <li key={`${a.classId}:${a.studentId}`}>
                        <span>
                          <a href={href({ name: "student", studentId: a.studentId })}>{a.name}</a>
                          <small>{a.className}</small>
                        </span>
                        <span className="is-owed">
                          Vắng {a.absent}/{a.held} buổi
                        </span>
                      </li>
                    ))}
                  </ul>
                  <More total={data.absences.length} />
                </>
              )}
            </section>

            <section className="stats-card" aria-labelledby="stats-moves">
              <h2 id="stats-moves">Học sinh vào và nghỉ</h2>
              <ul className="stats-facts">
                <li>
                  <span>Vào lớp trong tháng</span>
                  <strong>{data.joined.length}</strong>
                </li>
                <li>
                  <span>Nghỉ học trong tháng</span>
                  <strong>{data.left.length}</strong>
                </li>
              </ul>
              {data.joined.length + data.left.length > 0 && (
                <ul className="stats-list">
                  {data.joined.slice(0, LIMIT).map((x) => (
                    <li key={`j:${x.classId}:${x.studentId}`}>
                      <span>
                        <a href={href({ name: "student", studentId: x.studentId })}>{x.name}</a>
                        <small>{x.className}</small>
                      </span>
                      <span>Vào {formatDate(x.date).slice(0, 5)}</span>
                    </li>
                  ))}
                  {data.left.slice(0, LIMIT).map((x) => (
                    <li key={`l:${x.classId}:${x.studentId}`}>
                      <span>
                        <a href={href({ name: "student", studentId: x.studentId })}>{x.name}</a>
                        <small>{x.className}</small>
                      </span>
                      <span>Nghỉ {formatDate(x.date).slice(0, 5)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <More total={Math.max(data.joined.length, data.left.length)} />
            </section>
          </div>

          <section className="stats-card stats-classes" aria-labelledby="stats-classes">
            <h2 id="stats-classes">Theo lớp</h2>
            <div className="stats-table" role="table" aria-labelledby="stats-classes">
              <div role="row" className="stats-row head">
                <span role="columnheader">Lớp</span>
                <span role="columnheader">Học sinh</span>
                <span role="columnheader">Học phí</span>
                <span role="columnheader">Đã nhận</span>
                <span role="columnheader">Còn nợ</span>
                <span role="columnheader">Buổi dạy</span>
                <span role="columnheader">Mỗi giờ</span>
              </div>
              {data.classes.map((c) => (
                <div role="row" className="stats-row" key={c.classId}>
                  <span role="cell" className="stats-name">
                    <a href={href({ name: "stats", classId: c.classId })}>{c.name}</a>
                    <small>{c.subject}</small>
                  </span>
                  <span role="cell" data-label="Học sinh">{c.students}</span>
                  <span role="cell" data-label="Học phí">{money(c.feesVnd)}</span>
                  <span role="cell" data-label="Đã nhận">{money(c.receivedVnd)}</span>
                  <span role="cell" data-label="Còn nợ" className={c.debtVnd !== "0" ? "is-owed" : undefined}>
                    {money(c.debtVnd)}
                  </span>
                  <span role="cell" data-label="Buổi dạy">
                    {c.sessionsHeld}
                    {c.sessionsCancelled ? ` (nghỉ ${c.sessionsCancelled})` : ""}
                  </span>
                  <span role="cell" data-label="Mỗi giờ">{c.feePerHourVnd ? money(c.feePerHourVnd) : "—"}</span>
                </div>
              ))}
            </div>
            <p className="muted stats-foot">Đã nhận: tiền nhận trong tháng, {receivedBasis.toLowerCase()}, nên có thể lớn hơn học phí.</p>
          </section>

          {chosen && (
            <section className="stats-card" aria-labelledby="stats-detail">
              <h2 id="stats-detail">Đối soát chi tiết</h2>
              <p className="muted">
                Thực thu theo ngày nhận và công nợ theo kỳ của lớp {chosen.name}.{" "}
                <a href={href({ name: "billing", classId: chosen.id })}>Đơn giá và thông tin nhận tiền →</a>
              </p>
              <CashflowStatistics
                key={chosen.id}
                classId={chosen.id}
                month={month}
                refreshToken={month}
                onDenied={() => undefined}
                // A receipt's or a period's student opens that student's fee page, where its history is.
                onSelectStudent={({ id }) => {
                  if (id) window.location.href = feeHref(chosen.id, id, month);
                }}
              />
            </section>
          )}
        </>
      )}
      {!me.access.canRead && <p className="notice">Tài khoản hiện không được xem học phí.</p>}
    </section>
  );
}
