# Education Keeptrack — Design System (MASTER)

The rules every screen follows. A page under `pages/<name>.md` may override a rule for that page only. The visual reference is `preview.html` (option A + C).

**Chosen 2026-12-09:** the colours of option A (navy) on the card style of option C, set in Be Vietnam Pro. It was generated with UI UX Pro Max (`.claude/skills/ui-ux-pro-max`) and then adjusted for a data-heavy, mobile-first teacher app.

## 1. Principles

1. **Phone first.** Design at 375px, then widen. The teacher records attendance and money standing in the classroom.
2. **One way to do each job.** Every task has exactly one entry point (see §7 Navigation).
3. **Money is never lost silently.** Confirm before saving, offer Undo after, keep an audited edit and cancel path forever.
4. **Say what happened.** Every action ends in visible feedback (§6). Nothing finishes in silence.
5. **Light mode only.** There is no dark mode.

## 2. Colour tokens

Components use only the semantic tokens below. Hex values live only in the token file.

| Token | Hex | Use |
|---|---|---|
| `--primary` | `#00236F` | Primary buttons, active tab, summary card, focus ring |
| `--primary-foreground` | `#FFFFFF` | Text on primary (contrast 15.6:1) |
| `--primary-soft` | `#E0E7F5` | Selected chip, selected row background |
| `--primary-soft-foreground` | `#00236F` | Text on primary-soft |
| `--accent` | `#B45309` | Floating "+" button only (contrast 5.0:1 with white) |
| `--background` | `#F5F7FB` | Page |
| `--card` | `#FFFFFF` | Cards, sheets, popups, bars |
| `--foreground` | `#0F172A` | Body text |
| `--muted` | `#EEF2F8` | KPI tiles, inputs at rest, skeletons |
| `--muted-foreground` | `#475569` | Secondary text (≥ 4.5:1 on card and background) |
| `--border` | `#E2E8F0` | Card and input borders, dividers |
| `--warning-bg` / `--warning-fg` | `#FEF3C7` / `#92400E` | Debt badge ("Nợ …"), soft warnings |
| `--success-bg` / `--success-fg` | `#DCFCE7` / `#166534` | "Đã đủ", success badges |
| `--danger` | `#B91C1C` | Destructive buttons, field errors, cancelled amounts |
| `--danger-bg` | `#FEE2E2` | Error banners inside popups |
| `--info-bg` / `--info-fg` | `#E0F2FE` / `#075985` | Neutral notices |
| `--toast-bg` / `--toast-action` | `#0F172A` / `#FCD34D` | Toast surface, the Undo link |

Colour never carries meaning alone. A badge always has text ("Nợ 600.000", "Đã đủ"). A cancelled receipt is struck through **and** labelled "Đã huỷ: <lý do>".

## 3. Typography

- Font: **Be Vietnam Pro** (Google Fonts, `vietnamese` subset), weights 400/500/600/700, `font-display: swap`. Literata and Manrope are dropped.
- Numbers use `font-variant-numeric: tabular-nums`, so amounts line up in lists.

| Role | Size / line height | Weight |
|---|---|---|
| Display (summary amounts) | 24 / 32 | 700 |
| Title (screen, sheet) | 18 / 26 | 700 |
| Section heading | 16 / 24 | 600 |
| Body | 15 / 22 (minimum 14 for dense tables) | 400 |
| Label | 13.5 / 20 | 600 |
| Caption, badge, tab label | 12.8 / 18 (never smaller) | 500–600 |

## 4. Shape, depth, spacing

- **Radius:** cards, sheets and popups 16px; inputs and buttons 12px; chips and badges 999px or 8px. Sheet tops are 20px.
- **Shadow:** cards `0 2px 8px rgba(15,23,42,.07)`; floating button and toast `0 6px 16px rgba(0,0,0,.2)`. No other shadow values.
- **Spacing:** 4px scale (4, 8, 12, 16, 20, 24, 32). Gap between touch targets is ≥ 8px.
- **Touch targets:** ≥ 44×44px. List rows ≥ 56px tall.
- **Icons:** lucide-react only, stroke 2. Emoji are never used as icons (the old `☀ ⌂ ₫ ▤` tab icons are replaced).

## 5. Breakpoints and layout

Only three breakpoints, mobile-first: `sm` 640, `md` 768, `lg` 1024 (Tailwind defaults). Check every screen at 375, 768, 1024 and 1440.

| Width | Navigation | Lists | Popups |
|---|---|---|---|
| < 768 | Bottom tab bar (5 items), floating "+" | One column; a detail view opens as its own screen or bottom sheet | vaul bottom sheet |
| 768–1023 | Bottom tab bar | One column, wider cards | Centred Radix dialog |
| ≥ 1024 | Left sidebar | List pane + detail pane side by side | Centred Radix dialog |

Sticky bars (top bar, tab bar, save bar) must never cover content or the focused control. Pad the scroll area by their measured height.

## 6. Feedback and notifications

| Situation | Pattern |
|---|---|
| Success | Toast (sonner, top-centre, 4 s). Money, attendance and delete toasts carry **Hoàn tác** for 10 s. |
| Error in one field | Message directly under the field (`aria-describedby`), and focus moves to the first invalid field. |
| General error | Error toast, plus a `--danger-bg` banner inside the open popup, so the user never has to scroll up. |
| Destructive or irreversible action | In-app confirm dialog that names the object and the consequence. `window.confirm` is never used. |
| Loading over 300 ms | Skeleton bars in the shape of the content. The submit button shows a spinner and is disabled. |
| Empty list | Illustration-free empty state: one sentence plus the primary action ("Chưa có lớp nào · Tạo lớp đầu tiên"). |
| Server messages | `api.ts` (`errorText`) shows `message`, then ProblemDetails `detail`, then the joined field `errors`, then a `title` only when it is Vietnamese (ASP.NET's default titles are English). When the server says nothing, the sentence depends on the status (403, 404, 409, 413, 429, 5xx). |

Toast copy pattern: **past-tense verb + object + amount/name**, for example "Đã ghi 500.000 đ cho Châu" or "Đã huỷ phiếu 01/12 của An".

## 7. Navigation (information architecture)

Bottom tabs, or the sidebar from `lg`:

1. **Hôm nay**: week/month calendar, today's sessions with quick attendance, and a to-do list ("Việc cần làm"). The list uses only data the screen already loads: unfinished setup steps, sessions not yet marked or overdue in the visible week/month (with "Tới ngày cũ nhất"), scheduled sessions not yet created, and links to Học phí and Báo cáo. It does not count debts or ungraded work: that would read every class, which made Hôm nay slow on accounts with many classes.
2. **Lớp**: the class list. Inside a class: **Học sinh · Lịch · Học tập**. Học tập has **Nội dung · Kiểm tra · Tiến bộ**.
3. **Học phí**: every class's tuition, filtered by month, status (còn nợ / đã đủ / trả dư) and class. This merges the old Hóa đơn tab with the old per-class Học phí section.
4. **Báo cáo**: monthly reports and cash-flow statistics.
5. **Tôi**: account, service, receiving bank account / QR.

Floating **+** (phone) or header button (desktop): Ghi nhận tiền · Tạo buổi · Thêm học sinh · Tạo lớp. A global quick search finds students and classes. Old URLs redirect to the new ones.

## 8. Key components

- **MoneyInput**:
  - Formatting: shows `1.500.000` while typing, with a dot as the thousands separator and no decimals. The suffix "đ" sits inside the field.
  - Keyboard: `inputMode="numeric"`.
  - Below the field: the amount in Vietnamese words ("Một triệu năm trăm nghìn đồng").
  - Quick chips: "Đủ số nợ", +100k, +500k.
  - Warnings: an amount above the remaining debt gets an inline warning (not a block); 0 is rejected.
  - Every money field uses it.
- **Payment detail sheet** (per student and month):
  - KPI tiles Phải thu / Đã thu / Còn nợ.
  - "N lần thanh toán", with a list of receipts: date, method (Tiền mặt / Chuyển khoản), amount.
  - Each receipt has **Sửa** and **Huỷ**, which open a second popup with a required reason and a before/after preview.
  - Cancelled receipts stay listed, struck through, with the reason.
  - At the bottom: MoneyInput, a method toggle, and the primary button "Ghi nhận <amount>".
- **Schedule editor**:
  - Inputs: time chips (common start times) plus duration chips; each ticked weekday becomes an editable row; sessions are always generated for N weeks.
  - From `lg`, a sticky live week calendar sits beside the form and shows other classes and overlaps.
  - On phone, a summary strip above Save ("T3 17:30 · T5 17:30 · 16 buổi · trùng 1") opens the calendar in a bottom sheet.
- **Popup forms**: ask before discarding typed input on close or reload. The student form and the one-off session form also keep a draft (`ui/draft.tsx`):
  - stored in this browser per signed-in teacher (`ekt.draft.<email>.<form>`), restored with "Đã khôi phục bản nháp chưa lưu · Bỏ nháp";
  - dropped after a successful save, on "Hủy" or "Bỏ nháp", after 7 days, and for every form on an explicit sign-out (an expired session keeps it);
  - an edit form stores the record's version and drops a draft made against an older one;
  - never used for money forms, where a restored amount could be saved by mistake.
- **Quick search**: Ctrl/⌘+K or the top-bar button; students (name, parent, phone) and classes, matched without diacritics (`text-search.ts`).

## 9. Pre-delivery checklist (every PR)

- [ ] 375 / 768 / 1024 / 1440 screenshots, with no horizontal scroll and nothing hidden under sticky bars
- [ ] Contrast ≥ 4.5:1 for text and ≥ 3:1 for UI boundaries; visible focus ring (2px `--primary`, 2px offset)
- [ ] Touch targets ≥ 44px; `cursor-pointer` on clickables; `touch-action: manipulation`
- [ ] axe reports no violations; headings in order; icon-only buttons have `aria-label`
- [ ] `prefers-reduced-motion` respected; transitions 150–250 ms
- [ ] Every action gives feedback per §6; money actions can be undone or corrected
- [ ] Playwright e2e passes
