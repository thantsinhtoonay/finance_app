# TODO

## In Progress

- (none)

## Completed

### Core
- [x] Build core budget tracking dashboard
- [x] Implement transaction CRUD (add, edit, delete)
- [x] Add category breakdown pie chart
- [x] Create savings goal tracker
- [x] Implement month navigation
- [x] Add filter functionality (search removed — replaced by History view)
- [x] Create category budgets with limits (Budget Limit: pre-set + remove added)
- [x] Add recurring transactions support
- [x] Build yearly overview page
- [x] Implement CSV export (Settings → Data & Export)
- [x] Add JSON backup/restore
- [x] Create quick-add for mobile (superseded by bottom-nav center + button; `quick-add-fab.tsx` deleted in `a5e0859`)
- [x] Implement keyboard shortcuts (N, ?, Esc)
- [x] Add settings page
- [x] Create account management
- [x] Implement privacy controls
- [x] Add data management (export, import, clear)

### Platform (formerly "In Progress")
- [x] Add dark theme support — `.dark` class, Light/Dark/System setting
- [x] Change currency to Myanmar Kyat — `format.ts`
- [x] Set up GitHub repository — `origin/main`
- [x] Deploy to hosting — Vercel production, primary domain **`https://shal-su.thantsin.website`** (since 2026-10-26; `www.thantsin.website` removed from Vercel; apex `thantsin.website` + `shal-su.vercel.app` kept as aliases; git auto-deploy from `origin/main`)

### Recently shipped
- [x] **Animation/smoothness pass (2026-12-03)** — fixed the dialog/select/dropdown OPEN animation that had silently never worked since the Tailwind v4 migration: `data-[state=open]:animate-glass-in` is a variant of a plain `@layer utilities` class, and v4 only compiles variants for `@utility`-registered utilities (dialog content popped in instantly while only its overlay faded); converted `.animate-glass-in`/`.animate-scale-in` to `@utility` — browser-verified open=`glassIn 0.5s`, close=`exit 0.15s`. Also: `transition: all` → explicit `background-color, border-color, box-shadow` on `.glass-input`/`.glass-toggle` (`all` keeps `backdrop-filter` a transition candidate); removed provably-dead animation CSS (`.animate-fade-in/slide-up/bounce-in/slide-in-right/left/pulse-glow/shimmer/toggle`, `.stagger-children`, `.glass-toggle-knob`, 9 orphan `@keyframes` incl. `slideDown`/`horizontalSlide`); dropped `filter: blur()` from the `glassIn` keyframes (per-frame GPU shader for every card at once on each view switch, plus a lingering `filter: blur(0)` that pinned each element to its own compositing layer forever); added `<MotionConfig reducedMotion="user">` in `__root.tsx` so framer-motion honors the OS reduce-motion setting (CSS animations were already covered by the `prefers-reduced-motion` block). Left alone as already-good: row stagger (clamped 0.25s), view-switch springs, recharts `isAnimationActive={false}`, layoutId springs, opaque header/bottom-nav
- [x] **Smoothness/performance pass (`39821c0`)** — recurring materialization on `GET /api/transactions` batched (4 queries flat instead of N+1 inserts per due date), `loadFromServer` fetches once per session + single `set()` (was refetching 3 endpoints with 4 re-renders on every Dashboard remount), transaction rows memoized with clamped entrance stagger (was `i*0.03` → 1.8s delay on 60 rows), cached `Intl.NumberFormat`, O(1) category lookup, snappier view-switch exits, yearly bars animation off, opaque header/bottom-nav (no per-frame backdrop-blur over scroll), stable `useTranslation` result, no redundant first-paint render from `I18nInit`, `matchMedia` listener cleanup; DB pools get `connectionTimeoutMillis: 10s` (Neon cold-wake no longer hangs requests indefinitely); **new `/api/cron/keep-awake` daily at 14:00 UTC** (`crons` in vercel.json, `CRON_SECRET`-guarded; schedule must be daily — Vercel Hobby rejects `*/4` and fails the whole deployment, which is why `39821c0`/`f05e74d` auto-deploys failed). Verified locally: batched materialization inserts/idempotent/expense-gate all correct (92 tests)
- [x] **i18n completion + responsive/color pass (`a5e0859`, `afec744`)** — Settings, yearly overview, dates/month names, dashboard alerts, dialogs, aria-labels, and guide chrome all switch with EN/MY; budget "exceeded" badge overlap fixed; 44px touch targets; token-based income/expense colors + chart gradients; dead files deleted (suite now 92 tests)
- [x] **Domain change (`8f74b49`)** — production primary `shal-su.thantsin.website`; subdomain added to Better Auth `CUSTOM_APP_ORIGINS` (fixes "Invalid origin"); `BETTER_AUTH_URL` env updated
- [x] **Perf pass (`22df5f5`)** — lazy-load chart/history/yearly/settings views, 256px logo, cached images
- [x] Transactional emails (Resend, `no-reply@thantsin.website`) — signup welcome (account/region/device from request headers), forgot-password reset link (`/forgot-password` + `/reset-password` pages, Better Auth `sendResetPassword`, 1-hour token), "password changed" notices on change + reset via `hooks.after`; device/region parsing unit-tested; dev logs emails to console when `RESEND_API_KEY` unset; **`RESEND_API_KEY` + `EMAIL_FROM=Shal Su <no-reply@thantsin.website>` must be set in Vercel env to send in prod**; sender name "Shal Su" + circular logo in every email header; suite now 88 tests. No verification emails / login blocking (deliberate product decision)
- [x] Receipt photos (`attach only`) — add/replace/remove/view a receipt image on income & expense entries; client-side compression (≤400KB JPEG data URL), stored in Postgres (`0004_receipt.sql`), fetched on demand; list shows 📎 flag; JSON backups include images; server validates mime + size
- [x] Income-first expense gate (`30b12b3`) — Expense locked in dialog until first income (Lock icon, income default); server 409 gate on POST/PUT transactions, JSON import, and recurring materialization; save errors surfaced in dialog (EN + MY); `income-gate.server.ts`, `SaveError` in store; suite now 84 tests
- [x] Full i18n (Burmese/English) — settings, nav, auth pages, categories, history
- [x] Language switch on Sign In / Sign Up pages
- [x] History view (month selector + that month's transactions)
- [x] Categories expanded — 17 expense / 9 income
- [x] Mobile polish — safe-area, floating bottom nav, stat-card wrapping
- [x] Burmese typography parity with English (Padauk only)
- [x] Budget Limit improvements — pre-set budgets, remove support, DELETE API

### Bug fixes (`ae130f2`) — all 9 verified in prod
- [x] Privacy settings row (div → semantic buttons)
- [x] Change-email enabled (`changeEmail` handler)
- [x] "Clear all data" resets savings goal + category budgets (not just transactions)
- [x] Save rollback on failed transaction update
- [x] Recurring transactions actually generate — `0003_recurring.sql`, `recurring.ts`, GET materialization, idempotent + tombstones (12 tests)
- [x] API routes return JSON 405 (not HTML) for wrong methods; `/api/auth/*` DELETE handled by Better Auth
- [x] Themed branded 404 page
- [x] CSV export: stable sort (copy before sort) + formula-injection escaping (`csvCell`)
- [x] Real sign-in error message instead of silent failure

### Security hardening (`280b213`, `8171a0e`) — security review complete
- [x] Strict input validation on API routes — `src/lib/budget/validation.ts` (bad type/date/category/amount → clean 400)
- [x] Generic 500 responses — no more `e.message` (DB internals) leaking to clients
- [x] Same-site guard on all API routes — shared `requireApiUser()`; cross-site fetch → 403 (was 500), anon → 401
- [x] Security headers via `vercel.json` — nosniff, Referrer-Policy, Permissions-Policy, CSP `frame-ancestors`
- [x] CSV formula/quote injection escaping
- [x] TanStack Start/Router patched for Vercel XSS advisory (`1d62ed0`)
- [x] Audit verified: IDOR isolation, sign-in rate limiting (429), origin checks, parameterized SQL, no secrets in git, preview bridge origin-gated
- [x] QA test-user cleanup in prod (leftover inert accounts noted below)

## Backlog (remaining)

### Features
- [x] ~~Cloud sync (requires auth)~~ — server sync via API routes + Neon Postgres
- [x] Receipt photos — attach to income/expense entries (scan-to-fill OCR explicitly declined — attach-only)
- [ ] Multi-currency support
- [ ] Shared budgets (family/team)
- [ ] Bill reminders
- [ ] Expense categories with icons (currently colored dots only)
- [ ] Budget templates
- [ ] Financial goals (long-term)
- [ ] Debt tracking
- [ ] Investment tracking

### UI/UX
- [x] ~~Mobile responsive improvements~~ — 390px-first, breakpoints, safe-area
- [x] ~~Animations and transitions~~ — framer-motion nav/dashboard/list/pull-to-refresh
- [x] ~~Dark mode refinements~~ — theme system verified light/dark
- [ ] Accessibility enhancements (aria coverage partial — nav + budget rows done)
- [ ] Custom color themes
- [ ] Dashboard widgets
- [ ] Drill-down charts
- [ ] Touch gestures for navigation (`swipeable-transaction-item.tsx` deleted in `a5e0859` — would need a rewrite)

### Technical
- [x] ~~Database backend (PostgreSQL)~~ — Neon + `migrate.mjs`
- [x] ~~Authentication system~~ — Better Auth, multi-user, session-gated API
- [ ] Unit tests for store logic — validation + recurring + income gate + format covered (92 tests total); `parseAmount`, `summarizeMonth`, budget reducers still untested
- [ ] Integration tests
- [ ] E2E tests with Playwright — 27-check PowerShell suite + Playwright smoke exist (temp scripts); promote to repo-hosted `*.spec.ts`
- [x] ~~Performance optimization~~ — routes chunk 747KB → 273KB via lazy-loaded views (`22df5f5`); remaining: bundle analysis
- [x] ~~Bundle analysis~~ — build asset sizes reviewed (2026-11-05): largest chunks export-pdf 423KB (lazy), index 374KB (vendor), chart lib 337KB (lazy), routes 273KB (lazy); assets total 3.2MB incl. unicode-split fonts
- [ ] SEO improvements
- [ ] PWA manifest (only `favicon.svg` exists — no icons/manifest)
- [ ] Offline support (localStorage persists, but no service worker)

### Housekeeping
- [x] Custom domain — `thantsin.website` (Z.com) with NS on Cloudflare; **primary now `shal-su.thantsin.website`** (subdomain CNAME → cname.vercel-dns.com); apex `thantsin.website` kept as Vercel alias; old Z.com DNS records still exist in Z.com panel (orphaned, harmless — optional cleanup); Better Auth origins updated in `CUSTOM_APP_ORIGINS` + `BETTER_AUTH_URL` env
- [ ] Delete 4 leftover QA test accounts in prod DB (`idor-a/b`, `final/final2 @test.local`) — emails unrecoverable, needs `DATABASE_URL` from Vercel dashboard (env values are redacted to CLI/API)
- [ ] Stop local dev server (port 8080) when not in use

### Documentation
- [ ] API documentation
- [ ] Component storybook
- [ ] Deployment guide
- [ ] Contributing guidelines
- [ ] Changelog
- [x] License file (MIT)

## Recommended next (priority order)

1. ~~**Dead code cleanup**~~ — `quick-add-fab.tsx` + `swipeable-transaction-item.tsx` deleted (`a5e0859`); remaining: double-check `dashboard.tsx` for unused handlers (`handleImportJson` still unwired to UI). Gets lint much closer to zero warnings.
2. **First-run experience** — seeded demo budgets (housing 2000, food 500…) are tiny/meaningless MMK values shown to new users. Remove seeds (or replace with an empty-state "Set your first budget" prompt).
3. **PWA manifest + app icons** — add 192/512px icons + manifest so users can "Add to Home Screen"; high value for mobile-first Myanmar audience.
4. ~~**Bundle/perf pass**~~ — done (`22df5f5`): lazy-loaded recharts/yearly/history/settings views, logo shrunk to 256px, images cached.
5. **Recurring reminders** — recurring transactions exist but nothing surfaces upcoming bills; add a "upcoming bills" widget or notifications.
6. **Tests** — unit tests for store logic (parseAmount, summarizeMonth, budget reducers) before more features.
7. **Accessibility sweep** — dialog focus trap, aria-labels on icon-only buttons, contrast check in dark mode.

## Ideas

- **Recurring bill calendar** — Visual calendar showing upcoming bills
- **Spending insights** — AI-powered spending analysis
- **Budget sharing** — Share budgets with family members
- **Export formats** — PDF, Excel, Google Sheets integration
- **Notifications** — Browser notifications for bill reminders
- **Dark mode scheduling** — Auto-switch based on time of day
- **Custom categories** — User-defined spending categories
- **Multi-account** — Track multiple bank accounts
- **Split transactions** — Split expenses across categories
- **Reimbursement tracking** — Track work expenses for reimbursement
