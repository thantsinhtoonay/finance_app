import { createFileRoute } from "@tanstack/react-router";
import { dueOccurrences } from "@/lib/budget/recurring";
import { getSql } from "@/lib/db";

/**
 * TEMPORARY diagnostic (CRON_SECRET-gated like keep-awake): reports why
 * recurring occurrences are not materializing for the current month —
 * anchors, due-but-missing dates, tombstones, series rows, and per-month
 * row counts. Remove after diagnosis.
 */
export const Route = createFileRoute("/api/debug/recurring")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const secret = process.env.CRON_SECRET?.trim();
        const auth = request.headers.get("authorization") ?? "";
        if (!secret || auth !== `Bearer ${secret}`) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        try {
          const sql = await getSql();
          const today = new Date().toISOString().slice(0, 10);
          const monthStart = today.slice(0, 8) + "01";
          const threeMonthsAgo = today.slice(0, 4) + "-" + String(Math.max(1, Number(today.slice(5, 7)) - 2)).padStart(2, "0") + "-01";

          const anchors = await sql.query<{
            id: string;
            user_id: string;
            type: string;
            amount: string;
            date: string;
            recurring: string;
            series_id: string | null;
          }>(
            `SELECT id, user_id, type, amount, date, recurring, series_id
             FROM transactions WHERE recurring IS NOT NULL
             ORDER BY user_id, date`,
          );

          // All due dates across anchors (bounded) for existence checks.
          const perAnchor = anchors.map((a) => ({
            a,
            seriesId: a.series_id ?? a.id,
            due: dueOccurrences(a.date, a.recurring as any, today),
          }));
          const flatSeries: string[] = [];
          const flatDates: string[] = [];
          for (const p of perAnchor) {
            for (const d of p.due) {
              flatSeries.push(p.seriesId);
              flatDates.push(d);
            }
          }
          let existing: Array<{ user_id: string; series_id: string; date: string }> = [];
          let tombstones: Array<{ user_id: string; series_id: string; date: string }> = [];
          if (flatDates.length > 0) {
            const [rows, tombs] = await Promise.all([
              sql.query<{ user_id: string; series_id: string; date: string }>(
                `SELECT user_id, series_id, date FROM transactions
                 WHERE (series_id, date) IN (SELECT * FROM unnest($1::text[], $2::text[]))`,
                [flatSeries, flatDates],
              ),
              sql.query<{ user_id: string; series_id: string; date: string }>(
                `SELECT user_id, series_id, date FROM recurring_tombstones
                 WHERE (series_id, date) IN (SELECT * FROM unnest($1::text[], $2::text[]))`,
                [flatSeries, flatDates],
              ),
            ]);
            existing = rows;
            tombstones = tombs;
          }
          const rowKeys = new Set(existing.map((r) => `${r.series_id}|${r.date}`));
          const tombKeys = new Set(tombstones.map((r) => `${r.series_id}|${r.date}`));

          // Forensics: did recurring EVER exist? tombstones and series_id
          // survive even if `recurring` itself gets wiped to NULL.
          const [counts, tombCounts, monthHist, recent, emails, decRows] = await Promise.all([
            sql.query<{
              user_id: string;
              total: string;
              month_rows: string;
              series_rows: string;
              min_date: string;
              max_date: string;
              nov_income: string;
              nov_expense: string;
            }>(
              `SELECT user_id, count(*) AS total,
                      count(*) FILTER (WHERE date >= $1) AS month_rows,
                      count(*) FILTER (WHERE series_id IS NOT NULL) AS series_rows,
                      min(date) AS min_date, max(date) AS max_date,
                      coalesce(sum(amount) FILTER (WHERE date >= '2026-11-01' AND date < '2026-12-01' AND type = 'income'), 0) AS nov_income,
                      coalesce(sum(amount) FILTER (WHERE date >= '2026-11-01' AND date < '2026-12-01' AND type = 'expense'), 0) AS nov_expense
               FROM transactions GROUP BY user_id`,
              [monthStart],
            ),
            sql.query<{ user_id: string; n: string }>(
              `SELECT user_id, count(*) AS n FROM recurring_tombstones GROUP BY user_id`,
            ),
            sql.query<{ user_id: string; ym: string; n: string }>(
              `SELECT user_id, left(date::text, 7) AS ym, count(*) AS n
               FROM transactions WHERE date >= $1
               GROUP BY user_id, left(date::text, 7) ORDER BY user_id, ym`,
              [threeMonthsAgo],
            ),
            sql.query<{
              user_id: string;
              date: string;
              type: string;
              amount: string;
              note: string;
              recurring: string | null;
              series_id: string | null;
            }>(
              `SELECT user_id, date, type, amount, note, recurring, series_id
               FROM transactions ORDER BY date DESC, created_at DESC LIMIT 12`,
            ),
            sql.query<{ id: string; email: string }>(`SELECT id, email FROM "user"`),
            sql.query<{ user_id: string; date: string; created_at: string; amount: string }>(
              `SELECT user_id, date, created_at::text, amount FROM transactions
               WHERE date >= '2026-12-01' ORDER BY created_at`,
            ),
          ]);

          const byUser = new Map<string, any>();
          for (const p of perAnchor) {
            const u = p.a.user_id;
            if (!byUser.has(u)) byUser.set(u, []);
            byUser.get(u).push({
              id: p.a.id,
              date: p.a.date,
              recurring: p.a.recurring,
              type: p.a.type,
              amount: p.a.amount,
              isAnchor: (p.a.series_id ?? p.a.id) === p.a.id,
              dueCount: p.due.length,
              due: p.due.slice(-6),
              missing: p.due.filter((d) => !rowKeys.has(`${p.seriesId}|${d}`) && !tombKeys.has(`${p.seriesId}|${d}`)),
              tombstoned: p.due.filter((d) => tombKeys.has(`${p.seriesId}|${d}`)),
            });
          }

          const tombByUser = new Map(tombCounts.map((t) => [t.user_id, Number(t.n)]));
          const histByUser = new Map<string, Array<{ ym: string; n: number }>>();
          for (const h of monthHist) {
            if (!histByUser.has(h.user_id)) histByUser.set(h.user_id, []);
            histByUser.get(h.user_id)!.push({ ym: h.ym, n: Number(h.n) });
          }
          const emailByUser = new Map(emails.map((e) => [e.id, e.email]));

          return Response.json({
            today,
            monthStart,
            users: counts.map((c) => ({
              userId: c.user_id,
              email: emailByUser.get(c.user_id) ?? "?",
              totalRows: Number(c.total),
              currentMonthRows: Number(c.month_rows),
              seriesRows: Number(c.series_rows),
              tombstones: tombByUser.get(c.user_id) ?? 0,
              minDate: c.min_date,
              maxDate: c.max_date,
              novIncome: String(c.nov_income),
              novExpense: String(c.nov_expense),
              months: histByUser.get(c.user_id) ?? [],
              anchors: byUser.get(c.user_id) ?? [],
            })),
            decRows: decRows.map((r) => ({
              userId: r.user_id.slice(0, 8),
              date: r.date,
              createdAt: r.created_at,
              amount: r.amount,
            })),
            recentRows: recent.map((r) => ({
              userId: r.user_id.slice(0, 6),
              date: r.date,
              type: r.type,
              amount: r.amount,
              recurring: r.recurring,
              hasSeries: r.series_id != null,
              note: (r.note ?? "").slice(0, 30),
            })),
          });
        } catch (e) {
          console.error("[debug/recurring] failed:", e);
          return Response.json({ error: "Internal server error" }, { status: 500 });
        }
      },
    },
  },
});
