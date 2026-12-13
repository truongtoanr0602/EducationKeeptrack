import { notify } from "./ui/notify";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { api, ApiError, type Me, type TeacherClass } from "./api";
import { NavIcon } from "./ui/icons";
import { ChevronLeft, ChevronRight, FileText, LogOut, MoreHorizontal, Plus, Search, Wallet } from "lucide-react";
import { Menu } from "./ui/menu";
import { QuickSearch } from "./QuickSearch";
import { matches } from "./text-search";
import { clearDrafts, setDraftOwner } from "./ui/draft";
import { QuickActions } from "./QuickActions";
import type { CreateClassDraft } from "./CreateClass";
import { Login } from "./Login";
import { Today } from "./Today";
import { aiVisible } from "./access";
import { prefetch } from "./swr";
import { loadToday, shiftDate, type TodaySession } from "./today-api";
import { loadRange } from "./calendar-api";
import { today as todayDate } from "./roster-api";
import { formatDay } from "./format-date";
import { useSwr } from "./swr";
import { firstStep, savedStep } from "./setup-progress";

// Rarely used or role-specific screens load on demand so the first paint ships less code.
const CreateClass = lazy(() =>
  import("./CreateClass").then((m) => ({ default: m.CreateClass })),
);
const Setup = lazy(() => import("./Setup").then((m) => ({ default: m.Setup })));
const Roster = lazy(() =>
  import("./Roster").then((m) => ({ default: m.Roster })),
);
const Sessions = lazy(() =>
  import("./Sessions").then((m) => ({ default: m.Sessions })),
);
const Tuition = lazy(() =>
  import("./Tuition").then((m) => ({ default: m.Tuition })),
);
const Learning = lazy(() =>
  import("./Learning").then((m) => ({ default: m.Learning })),
);
const Stats = lazy(() =>
  import("./Stats").then((m) => ({ default: m.Stats })),
);
const Billing = lazy(() =>
  import("./Billing").then((m) => ({ default: m.Billing })),
);
const MonthReport = lazy(() =>
  import("./MonthReport").then((m) => ({ default: m.MonthReport })),
);
const StudentDetail = lazy(() =>
  import("./StudentDetail").then((m) => ({ default: m.StudentDetail })),
);
const ReportsScreen = lazy(() =>
  import("./ReportsScreen").then((m) => ({ default: m.ReportsScreen })),
);
const Personalization = lazy(() =>
  import("./Personalization").then((m) => ({ default: m.Personalization })),
);
const Admin = lazy(() => import("./Admin").then((m) => ({ default: m.Admin })));
import { ServiceNotice } from "./Service";
import { readTokenLink } from "./TokenAction";
const AccountScreen = lazy(() =>
  import("./Service").then((m) => ({ default: m.AccountScreen })),
);
const Register = lazy(() =>
  import("./Register").then((m) => ({ default: m.Register })),
);
const ForgotPassword = lazy(() =>
  import("./AccountSettings").then((m) => ({ default: m.ForgotPassword })),
);
const TokenAction = lazy(() =>
  import("./TokenAction").then((m) => ({ default: m.TokenAction })),
);
import type { ServiceProfile } from "./service-api";
import {
  classHref,
  href,
  learningHref,
  navigate,
  sections,
  learningAreas,
  tabsOf,
  useRoute,
  type ClassTab,
  type Route,
} from "./router";
import { Loading } from "./ui/loading";
import { useScrollStrip } from "./ui/scroll-strip";

const emptyDraft: CreateClassDraft = { name: "", subject: "", description: "" };

// Five task-centred areas (design-system MASTER §7): one entry point per job, bottom tabs on a phone and a tablet,
// a left sidebar from 1024px.
type MainTab = "today" | "classes" | "billing" | "stats" | "reports" | "account";
const mainTabs: { name: MainTab; label: string; short: string }[] = [
  { name: "today", label: "Hôm nay", short: "Hôm nay" },
  { name: "classes", label: "Lớp học", short: "Lớp" },
  { name: "billing", label: "Học phí", short: "Học phí" },
  { name: "stats", label: "Thống kê", short: "Thống kê" },
  { name: "reports", label: "Báo cáo", short: "Báo cáo" },
  { name: "account", label: "Tài khoản & dịch vụ", short: "Tôi" },
];
// Four tabs on the bar (round 3, Q2): reports are reached from the class (its Báo cáo tab), the student page and
// Hôm nay; the month's money is on top of Học phí. #/reports still opens and keeps its title.
const navTabs = mainTabs.filter((tab) => tab.name !== "reports");
// The phone keeps four tabs (round 4, Q5): Thống kê opens from the top of Học phí and from Hôm nay.
const bottomTabs = navTabs.filter((tab) => tab.name !== "stats");

export function App() {
  const route = useRoute();
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState<TeacherClass[]>([]);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<CreateClassDraft>(emptyDraft);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [resume, setResume] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [screen, setScreen] = useState<"login" | "register" | "forgot">(
    "login",
  );
  const [link, setLink] = useState(readTokenLink);
  const load = useCallback(async () => {
    // Most users are teachers, so the class list is requested at the same time as the profile instead of
    // after it. A failure here is ignored unless the profile says the list is needed (then it is retried).
    const profile = api<Me>("/auth/me");
    const early = api<TeacherClass[]>("/classes").then(
      (value) => ({ value }),
      () => null,
    );
    const user = await profile;
    let items: TeacherClass[] = [];
    if (user.role !== "Admin" && user.access.canRead) {
      const done = await early;
      items = done ? done.value : await api<TeacherClass[]>("/classes");
    }
    setMe(user);
    setClasses(items);
    setError("");
  }, []);
  useEffect(() => {
    // The landing screen's data is requested with the profile so it is ready when the shell appears.
    if (route.name === "today") prefetch("today:", () => loadToday());
    load()
      .catch((e) => {
        if (!(e instanceof ApiError && e.status === 401))
          setError("Không thể kết nối máy chủ. Vui lòng thử lại.");
      })
      .finally(() => setLoading(false));
  }, [load]);
  // Once the landing screen is up, fetch the other tabs' code while the browser is idle so switching is instant.
  useEffect(() => {
    if (!me || me.role === "Admin") return;
    const warm = () => {
      void import("./Billing");
      void import("./MonthReport");
      void import("./Roster");
      void import("./Sessions");
    };
    const idle = window.requestIdleCallback;
    if (idle) {
      const handle = idle(warm, { timeout: 4000 });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = window.setTimeout(warm, 2000);
    return () => window.clearTimeout(timer);
  }, [me]);
  // Drafts of popup forms are kept per signed-in teacher.
  useEffect(() => {
    setDraftOwner(me?.email ?? null);
  }, [me?.email]);
  // Ctrl+K (⌘K on a Mac) opens the quick search from anywhere in the teacher workspace.
  useEffect(() => {
    if (!me || me.role === "Admin") return;
    const open = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", open);
    return () => window.removeEventListener("keydown", open);
  }, [me]);
  // A user input, rather than a timer/poll, renews idle activity at most once/minute.
  useEffect(() => {
    if (!me) return;
    let last = 0;
    const activity = () => {
      if (Date.now() - last < 60_000) return;
      last = Date.now();
      void api("/auth/activity", "POST").catch((e) => {
        if (e instanceof ApiError && e.status === 401)
          setMessage(
            "Phiên đã hết hạn. Vui lòng đăng nhập lại khi tiếp tục lưu.",
          );
      });
    };
    window.addEventListener("pointerdown", activity);
    window.addEventListener("keydown", activity);
    return () => {
      window.removeEventListener("pointerdown", activity);
      window.removeEventListener("keydown", activity);
    };
  }, [me]);
  // Close the quick actions and move focus to the new screen after navigation.
  useEffect(() => {
    setQuickOpen(false);
    document.getElementById("screen")?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [
    route.name,
    "classId" in route ? route.classId : "",
    route.name === "class" ? route.section : "",
    route.name === "class" ? route.area : "",
    route.name === "class" ? route.tab : "",
  ]);
  // A class created in another tab (or via a link) is not in the list loaded at login:
  // refresh once before concluding the class does not exist.
  const [checked, setChecked] = useState<string | null>(null);
  // Học phí and Báo cáo also open one class (#/billing/classes/<id>, #/reports/classes/<id>).
  const routeClass =
    route.name === "class" ||
    ((route.name === "billing" || route.name === "reports" || route.name === "stats") && route.classId)
      ? (route.classId ?? null)
      : null;
  const missing =
    !!me && !!routeClass && !classes.some((item) => item.id === routeClass);
  useEffect(() => {
    if (!missing || !me?.access.canRead || checked === routeClass) return;
    let active = true;
    api<TeacherClass[]>("/classes")
      .then((items) => active && setClasses(items))
      .catch(() => undefined)
      .finally(() => active && setChecked(routeClass));
    return () => {
      active = false;
    };
  }, [missing, me, routeClass, checked]);
  // Admin and teacher areas never share routes: send each role to its own workspace.
  useEffect(() => {
    if (!me) return;
    const adminRoute =
      route.name === "admin-teachers" || route.name === "admin-settings";
    if (me.role === "Admin" && !adminRoute)
      navigate({ name: "admin-teachers" });
    if (me.role !== "Admin" && adminRoute) navigate({ name: "today" });
  }, [me, route.name]);
  // A teacher who can work but has no class yet, or left the setup half-way, is taken into it once when
  // the app opens on a landing screen; later visits to Today are never redirected.
  const setupOffered = useRef(false);
  useEffect(() => {
    if (!me || loading || setupOffered.current) return;
    if (me.role === "Admin" || !me.access.canWrite) return;
    if (route.name !== "today" && route.name !== "classes") return;
    setupOffered.current = true;
    const saved = savedStep(me.email);
    if (classes.length === 0 || saved !== null)
      navigate({ name: "setup", step: firstStep(saved, { classes }) });
  }, [me, loading, route.name, classes]);
  // Setup is for accounts that can write; anyone else lands on Today (their requests would be refused anyway).
  useEffect(() => {
    if (
      me &&
      me.role !== "Admin" &&
      route.name === "setup" &&
      !me.access.canWrite
    )
      navigate({ name: "today" });
  }, [me, route.name]);
  // Keep the shell's access in sync when the account screen reloads the service profile.
  const syncAccess = useCallback((profile: ServiceProfile) => {
    setMe((current) =>
      current &&
      (current.access.status !== profile.access.status ||
        current.access.canWrite !== profile.access.canWrite ||
        current.access.canUseAi !== profile.access.canUseAi)
        ? { ...current, access: profile.access }
        : current,
    );
  }, []);
  // Access was granted while the waiting page was open: read the classes (none yet for a new teacher) and go to
  // the first-run setup, or to Hôm nay for a teacher who already has classes.
  const activated = useCallback(() => {
    api<TeacherClass[]>("/classes")
      .then((items) => {
        setClasses(items);
        navigate(
          items.length === 0 ? { name: "setup", step: 1 } : { name: "today" },
        );
      })
      .catch(() => navigate({ name: "today" }));
  }, []);
  const sessionEnded = useCallback(() => {
    setMe(null);
    setClasses([]);
    setMessage("Phiên đã hết hạn hoặc đã bị thu hồi. Vui lòng đăng nhập lại.");
  }, []);
  async function login() {
    await load();
    if (resume) {
      setCreating(true);
      setResume(false);
    }
  }
  async function logout() {
    setLoggingOut(true);
    setError("");
    try {
      await api("/auth/logout", "POST");
      // Typed drafts hold student names and phone numbers: an explicit sign-out removes them from this device.
      if (me) clearDrafts(me.email);
      setMe(null);
      setClasses([]);
      setDraft(emptyDraft);
      setCreating(false);
      setResume(false);
      setMessage("");
      navigate({ name: "today" });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setMe(null);
        setClasses([]);
      } else setError("Không thể đăng xuất. Vui lòng thử lại.");
    } finally {
      setLoggingOut(false);
    }
  }
  if (loading)
    return (
      <main className="loading" role="status">
        Đang tải…
      </main>
    );
  // One-time email links work whether or not this browser is signed in; afterwards the session is
  // re-read because confirming an email or resetting a password revokes existing sessions.
  if (link)
    return (
      <Suspense fallback={<Loading />}>
        <TokenAction
          link={link}
          onDone={(text) => {
            setLink(null);
            setMessage(text);
            setScreen("login");
            if (me)
              load().catch(() => {
                setMe(null);
                setClasses([]);
              });
          }}
        />
      </Suspense>
    );
  if (!me && screen === "register")
    return (
      <Suspense fallback={<Loading />}>
        <Register onBack={() => setScreen("login")} />
      </Suspense>
    );
  if (!me && screen === "forgot")
    return (
      <Suspense fallback={<Loading />}>
        <ForgotPassword onBack={() => setScreen("login")} />
      </Suspense>
    );
  if (!me)
    return (
      <>
        {message && (
          <div className="notice" role="status">
            {message}
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Login
          onLogin={login}
          onRegister={() => {
            setMessage("");
            setScreen("register");
          }}
          onForgot={() => {
            setMessage("");
            setScreen("forgot");
          }}
        />
      </>
    );
  if (me.role === "Admin")
    return route.name === "admin-teachers" ||
      route.name === "admin-settings" ? (
      <Suspense
        fallback={
          <main className="loading" role="status">
            Đang tải…
          </main>
        }
      >
        <Admin
          me={me}
          route={route}
          onLogout={logout}
          onExpired={sessionEnded}
        />
      </Suspense>
    ) : (
      <main className="loading" role="status">
        Đang chuyển tới khu vực quản trị…
      </main>
    );
  // A class's monthly reports are its Báo cáo tab: same top bar and tabs as the class screens.
  const classReports = route.name === "reports" && !!route.classId;
  const current =
    route.name === "class" || classReports
      ? classes.find((item) => item.id === route.classId)
      : undefined;
  const sectionLabel =
    route.name === "class"
      ? sections.find((x) => x.id === route.section)?.label
      : classReports
        ? "Báo cáo"
        : undefined;
  const activeTab: MainTab =
    route.name === "class" || route.name === "student" || classReports
      ? "classes"
      : route.name === "admin-teachers" || route.name === "admin-settings"
        ? "account"
        : route.name === "setup"
          ? "today"
          : route.name;
  return (
    <div
      className={`app-shell${route.name === "setup" ? " setup-mode" : ""}`}
    >
      <a className="skip-link" href="#screen">
        Bỏ qua điều hướng
      </a>
      <aside className="sidebar" aria-label="Điều hướng chính">
        <a className="brand" href={href({ name: "classes" })}>
          Education Keeptrack
        </a>
        <nav aria-label="Không gian giảng dạy">
          {navTabs.map((tab) => (
            <a
              key={tab.name}
              className="nav-link"
              href={href({ name: tab.name })}
              aria-current={activeTab === tab.name ? "page" : undefined}
            >
              <NavIcon name={tab.name} /> {tab.label}
            </a>
          ))}
        </nav>
        {route.name === "class" && current && (
          <div className="sidebar-class">
            <label>
              Lớp đang mở
              <select
                value={current.id}
                onChange={(e) =>
                  navigate({
                    name: "class",
                    classId: e.target.value,
                    section: route.section,
                    area: route.area,
                    tab: route.tab,
                  })
                }
              >
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <SectionNav route={route} label="Màn hình của lớp" />
          </div>
        )}
        <div className="sidebar-account">
          <span>{me.email}</span>
          <button disabled={loggingOut} onClick={() => void logout()}>
            Đăng xuất
          </button>
        </div>
      </aside>
      <div className="shell-main">
        <header className="topbar">
          <nav aria-label="Vị trí hiện tại" className="breadcrumb">
            {route.name === "class" || classReports ? (
              // On a phone this is only a back chevron; the class name beside it says where you are.
              <a href={href({ name: "classes" })} className="crumb-back" aria-label="Lớp học">
                <ChevronLeft size={20} aria-hidden="true" />
                <span className="crumb-text">Lớp học</span>
              </a>
            ) : (
              // A main screen's name: the phone's only title; on a wide screen the page's own heading says it.
              <span aria-current="page" className="crumb-main">
                {mainTabs.find((tab) => tab.name === activeTab)?.label}
              </span>
            )}
            {current && (
              <>
                <span aria-hidden="true">/</span>
                <a href={classHref(current.id, "sessions")}>{current.name}</a>
                <span aria-hidden="true">/</span>
                <span aria-current="page">{sectionLabel}</span>
              </>
            )}
          </nav>
          <button
            type="button"
            className="search-top"
            aria-keyshortcuts="Control+K Meta+K"
            onClick={() => setSearchOpen(true)}
          >
            <Search size={20} aria-hidden="true" />
            {/* The visible text is the button's name; below 1024px it is only hidden from view (WCAG 2.5.3). */}
            <span className="search-top-text">Tìm học sinh, lớp</span>
            <kbd className="search-top-kbd" aria-hidden="true">
              Ctrl K
            </kbd>
          </button>
          {me.access.canWrite && (
            <button
              type="button"
              className="quick-top primary"
              onClick={() => setQuickOpen(true)}
            >
              <Plus size={20} aria-hidden="true" />
              {/* Text stays the button's name; on a phone only the + shows (one create button, no floating one). */}
              <span className="quick-top-text">Tạo nhanh</span>
            </button>
          )}
        </header>
        {(route.name === "class" || (route.name === "reports" && route.classId)) && current && (
          <SectionTabs route={route} />
        )}
        <main className="workspace" id="screen" tabIndex={-1}>
          <Suspense fallback={<Loading />}>
            {route.name !== "account" && <ServiceNotice access={me.access} />}
            {message && (
              <p role="status" className="notice success">
                {message}
              </p>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            {route.name === "account" && (
              <>
                <div className="page-heading compact">
                  <h1>Tài khoản & dịch vụ</h1>
                </div>
                <AccountScreen
                  email={me.email}
                  onExpired={sessionEnded}
                  onChanged={syncAccess}
                  onActivated={activated}
                />
                {/* Last on the page: signing out is rare and should not sit next to everyday settings. */}
                <button
                  type="button"
                  className="account-logout"
                  disabled={loggingOut}
                  onClick={() => void logout()}
                >
                  <LogOut size={18} aria-hidden="true" /> Đăng xuất
                </button>
              </>
            )}
            {route.name === "today" && <Today me={me} />}
            {route.name === "setup" && me.access.canWrite && (
              <Setup
                me={me}
                step={route.step}
                classes={classes}
                creating={creating}
                onCreate={() => {
                  setDraft(emptyDraft);
                  setCreating(true);
                }}
              />
            )}
            {route.name === "reports" && !route.classId && (
              <AreaViews route={route} classes={classes} />
            )}
            {/* Học phí is one list with class chips (round 4); a class's own fee settings open from its strip. */}
            {route.name === "billing" && route.classId && (
              <div className="page-heading compact">
                <div>
                  <a className="back-link" href={href({ name: "billing" })}>← Học phí</a>
                  <h1>Học phí cả lớp: {classes.find((c) => c.id === route.classId)?.name ?? ""}</h1>
                </div>
              </div>
            )}
            {route.name === "reports" && route.classId && (
              <div className="page-heading compact">
                <div>
                  <h1>Báo cáo tháng</h1>
                </div>
              </div>
            )}
            {route.name === "billing" && !route.classId && (
              <Billing me={me} classes={classes} />
            )}
            {route.name === "stats" && (
              <Stats key={route.classId ?? "all"} me={me} classes={classes} classId={route.classId} />
            )}
            {route.name === "reports" && !route.classId && (
              <MonthReport me={me} classes={classes} />
            )}
            {(route.name === "billing" || route.name === "reports") &&
              route.classId &&
              (() => {
                const classroom = classes.find((c) => c.id === route.classId);
                if (classroom)
                  return route.name === "billing" ? (
                    <Tuition
                      key={classroom.id}
                      classroom={classroom}
                      me={me}
                      refreshToken={0}
                    />
                  ) : (
                    <ReportsScreen key={classroom.id} classroom={classroom} me={me} />
                  );
                return checked === route.classId || !me.access.canRead ? (
                  <section className="empty">
                    <h1>Không tìm thấy lớp</h1>
                    <p>Lớp không tồn tại hoặc không thuộc tài khoản của bạn.</p>
                    <a className="button-link" href={href({ name: route.name })}>
                      Về {route.name === "billing" ? "Học phí" : "Báo cáo"}
                    </a>
                  </section>
                ) : (
                  <p role="status">Đang tải lớp…</p>
                );
              })()}
            {route.name === "student" && (
              <StudentDetail me={me} studentId={route.studentId} />
            )}
            {route.name === "classes" && (
              <>
                <ClassesScreen
                  me={me}
                  classes={classes}
                  onCreate={() => {
                    setDraft(emptyDraft);
                    setCreating(true);
                  }}
                />

              </>
            )}
            {route.name === "class" &&
              !current &&
              checked !== route.classId &&
              me.access.canRead && <p role="status">Đang tải lớp…</p>}
            {route.name === "class" &&
              !current &&
              (checked === route.classId || !me.access.canRead) && (
                <section className="empty">
                  <h1>Không tìm thấy lớp</h1>
                  <p>Lớp không tồn tại hoặc không thuộc tài khoản của bạn.</p>
                  <a className="button-link" href={href({ name: "classes" })}>
                    Về danh sách lớp
                  </a>
                </section>
              )}
            {route.name === "class" && current && (
              <ClassScreen
                key={`${current.id}/${route.section}`}
                route={route}
                classroom={current}
                me={me}
              />
            )}
          </Suspense>
        </main>
      </div>
      <nav className="bottom-tabs" aria-label="Điều hướng nhanh">
        {bottomTabs.map((tab) => (
          <a
            key={tab.name}
            href={href({ name: tab.name })}
            aria-current={activeTab === tab.name ? "page" : undefined}
          >
            <NavIcon name={tab.name} />
            <span>{tab.short}</span>
          </a>
        ))}
      </nav>
      <QuickSearch open={searchOpen} onOpenChange={setSearchOpen} classes={classes} />
      <QuickActions
        open={quickOpen}
        onOpenChange={setQuickOpen}
        classes={classes}
        onCreateClass={() => {
          setQuickOpen(false);
          setDraft(emptyDraft);
          setCreating(true);
        }}
      />
      {creating && (
        <Suspense fallback={null}>
          <CreateClass
            initial={draft}
            onClose={() => setCreating(false)}
            // The class is listed as soon as it exists, so closing the dialog half-way never hides it.
            onCreated={(item) =>
              setClasses((items) =>
                items.some((c) => c.id === item.id) ? items : [...items, item],
              )
            }
            onSaved={(item) => {
              setClasses((items) =>
                items.some((c) => c.id === item.id) ? items : [...items, item],
              );
              setCreating(false);
              setDraft(emptyDraft);
              if (route.name === "setup") navigate({ name: "setup", step: 2 });
              else notify.success(`Đã tạo lớp ${item.name}.`);
            }}
            onExpired={(saved) => {
              setDraft(saved);
              setCreating(false);
              setResume(true);
              setMe(null);
              setMessage(
                "Phiên đã hết hạn. Đăng nhập lại để tiếp tục; thông tin lớp được giữ trong trang này.",
              );
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

// A class screen, or the class's monthly reports (#/reports/classes/<id>), which show as the class's Báo cáo tab.
type ClassNavRoute = Extract<Route, { name: "class" }> | Extract<Route, { name: "reports" }>;

// On a phone the class sections scroll sideways above the screen; the current one is kept in view.
function SectionTabs({ route }: { route: ClassNavRoute }) {
  const strip = useRef<HTMLDivElement>(null);
  useScrollStrip(strip, route.name === "class" ? route.section : "reports");
  return (
    <div className="section-tabs scroll-strip" ref={strip}>
      <SectionNav route={route} label="Chuyển màn hình lớp" />
    </div>
  );
}

function SectionNav({
  route,
  label,
}: {
  route: ClassNavRoute;
  label: string;
}) {
  const active = route.name === "class" ? route.section : "reports";
  const classId = route.classId!;
  return (
    <nav aria-label={label}>
      <ul className="section-nav">
        {sections.map((section) => (
          <li key={section.id}>
            <a
              className="nav-link"
              href={
                section.id === "learning"
                  ? learningHref(classId, "content")
                  : classHref(classId, section.id)
              }
              aria-current={active === section.id ? "page" : undefined}
            >
              <NavIcon name={section.id} /> {section.label}
            </a>
          </li>
        ))}
        {/* The class's monthly reports (round 3, Q20): one tab instead of a separate Báo cáo area. */}
        <li>
          <a
            className="nav-link"
            href={classHref(classId, "reports")}
            aria-current={active === "reports" ? "page" : undefined}
          >
            <FileText size={18} aria-hidden="true" /> Báo cáo
          </a>
        </li>
      </ul>
    </nav>
  );
}

function ClassesScreen({
  me,
  classes,
  onCreate,
}: {
  me: Me;
  classes: TeacherClass[];
  onCreate: () => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim();
  const shown = classes.filter(
    (item) =>
      !q ||
      matches(q, item.name, item.subject),
  );
  // The next session of every class in the coming two weeks, in one read (the same one the calendar uses).
  const now = todayDate();
  const { data: upcoming } = useSwr(`classes-next:${now}`, () =>
    me.access.canRead && classes.length
      ? loadRange(now, shiftDate(now, 13))
      : Promise.resolve(null),
  );
  const next = new Map<string, TodaySession>();
  for (const s of upcoming?.sessions ?? [])
    if (s.session.status !== "cancelled" && !next.has(s.classId)) next.set(s.classId, s);
  return (
    <>
      <div className="page-heading sticky-heading">
        <div>
          <h1>Lớp học của tôi</h1>
        </div>
        <div className="roster-actions">
          <button
            className="primary"
            disabled={!me.access.canWrite}
            onClick={onCreate}
          >
            <Plus size={18} aria-hidden="true" /> Tạo lớp mới
          </button>
        </div>
      </div>
      {classes.length > 6 && (
        <div className="list-search">
          <input
            type="search"
            aria-label="Tìm lớp"
            value={query}
            placeholder="Tìm theo tên lớp hoặc môn"
            onChange={(e) => setQuery(e.target.value)}
          />
          <span className="muted">
            {shown.length}/{classes.length} lớp
          </span>
        </div>
      )}
      {classes.length ? (
        <section
          className="class-grid compact-cards"
          aria-label="Danh sách lớp"
        >
          {shown.map((item) => {
            const n = next.get(item.id);
            return (
              // The whole card is one tap target that opens the class on its sessions (round 3, Q10).
              <article key={item.id} className="class-card">
                <a className="class-card-link" href={classHref(item.id, "sessions")}>
                  <span className="class-card-head">
                    <h2>{item.name}</h2>
                    <ChevronRight size={20} aria-hidden="true" />
                  </span>
                  <span className="subject">{item.subject}</span>
                  <span className="class-card-next">
                    {n ? (
                      <>
                        Buổi tới: <strong>{formatDay(n.session.date, now.slice(0, 4))} · {n.session.startTime.slice(0, 5)}</strong>
                        {" · "}
                        {n.students} học sinh
                      </>
                    ) : upcoming ? (
                      "Chưa có buổi trong 2 tuần tới"
                    ) : (
                      " "
                    )}
                  </span>
                </a>
              </article>
            );
          })}
        </section>
      ) : (
        me.access.canRead && (
          <section className="empty">
            <span aria-hidden="true">▤</span>
            <h2>Bắt đầu với lớp học đầu tiên</h2>
            <p>Thêm tên lớp và môn học để tổ chức công việc giảng dạy.</p>
            {me.access.canWrite && (
              <a
                className="button-link primary"
                href={href({ name: "setup", step: 1 })}
              >
                Bắt đầu thiết lập
              </a>
            )}
          </section>
        )
      )}
    </>
  );
}

function ClassScreen({
  route,
  classroom,
  me,
}: {
  route: Extract<Route, { name: "class" }>;
  classroom: TeacherClass;
  me: Me;
}) {
  const learning = route.section === "learning";
  const area = learning ? (route.area ?? "content") : undefined;
  const ai = aiVisible(me.access);
  const tabs = area ? tabsOf(area, ai) : [];
  // No tab in the link: the area's first tab. A link to a hidden AI tab falls back to that too.
  const tab = tabs.find((x) => x.id === route.tab)?.id ?? tabs[0]?.id;
  const fallback = learning && route.tab !== undefined && route.tab !== tab;
  useEffect(() => {
    if (fallback && tab)
      window.history.replaceState(null, "", learningHref(classroom.id, tab));
  }, [fallback, tab, classroom.id]);
  return (
    <>
      {/* One title: the class. The tabs below already say which part of it is open (design decision Q7). */}
      <div className="page-heading compact class-heading">
        <div>
          <h1>{classroom.name}</h1>
          <p className="muted">{classroom.subject}</p>
        </div>
        <Menu
          label="Thêm cho lớp này"
          className="class-more"
          trigger={<MoreHorizontal size={22} aria-hidden="true" />}
        >
          <a href={classHref(classroom.id, "tuition")}>
            <Wallet size={18} aria-hidden="true" /> Học phí lớp này
          </a>
          <a href={classHref(classroom.id, "reports")}>
            <FileText size={18} aria-hidden="true" /> Báo cáo lớp này
          </a>
        </Menu>
      </div>
      {learning && (
        <>
          <nav aria-label="Mục học tập">
            <ul className="learning-nav">
              {learningAreas.map((x) => (
                <li key={x.id}>
                  <a
                    href={learningHref(classroom.id, x.id)}
                    aria-current={area === x.id ? "page" : undefined}
                  >
                    {x.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <AreaTabs classId={classroom.id} area={area!} tabs={tabs} tab={tab} />
        </>
      )}
      {route.section === "students" && <Roster classroom={classroom} me={me} />}
      {route.section === "sessions" && (
        <Sessions classroom={classroom} me={me} />
      )}
      <Suspense fallback={<Loading />}>
        {learning && tab === "assessments" && (
          <Learning classroom={classroom} me={me} />
        )}
        {learning && tab && tab !== "assessments" && (
          <Personalization classroom={classroom} me={me} tab={tab} />
        )}
      </Suspense>
    </>
  );
}

// The tabs of one Học tập area; on a phone they scroll sideways and keep the current one in view.
function AreaTabs({
  classId,
  area,
  tabs,
  tab,
}: {
  classId: string;
  area: string;
  tabs: { id: ClassTab; label: string }[];
  tab?: ClassTab;
}) {
  const strip = useRef<HTMLUListElement>(null);
  useScrollStrip(strip, `${area}/${tab}`);
  if (tabs.length < 2) return null;
  return (
    <nav aria-label={`Mục ${learningAreas.find((x) => x.id === area)?.label ?? ""}`}>
      <ul className="tabs scroll-strip" ref={strip}>
        {tabs.map((item) => (
          <li key={item.id}>
            <a
              href={learningHref(classId, item.id)}
              aria-current={tab === item.id ? "page" : undefined}
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// Học phí and Báo cáo each have a cross-class view and a one-class view; the class picker moves between classes.
function AreaViews({
  route,
  classes,
}: {
  route: Extract<Route, { name: "billing" | "reports" }>;
  classes: TeacherClass[];
}) {
  const billing = route.name === "billing";
  // Plain words (round 3, Q8): no "công nợ". The one-class fee view holds the rate, QR and reserve settings.
  const all = billing ? "Tất cả lớp" : "Tổng hợp tháng";
  const one = billing ? "Từng lớp" : "Báo cáo theo lớp";
  if (classes.length === 0) return null;
  const chosen = route.classId ?? "";
  return (
    <div className="area-views">
      {route.classId && (
        <div className="page-heading compact">
          <div>
            <h1>{billing ? "Học phí" : "Báo cáo"}</h1>
          </div>
        </div>
      )}
      <nav aria-label={billing ? "Chế độ xem học phí" : "Chế độ xem báo cáo"}>
        <ul className="learning-nav">
          <li>
            <a
              href={href({ name: route.name })}
              aria-current={!route.classId ? "page" : undefined}
            >
              {all}
            </a>
          </li>
          <li>
            <a
              href={href({ name: route.name, classId: route.classId ?? classes[0].id })}
              aria-current={route.classId ? "page" : undefined}
            >
              {one}
            </a>
          </li>
        </ul>
      </nav>
      {route.classId && (
        <label className="field area-class">
          Lớp
          <select
            value={chosen}
            onChange={(e) => navigate({ name: route.name, classId: e.target.value })}
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
