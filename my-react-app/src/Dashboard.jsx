import { Link } from "react-router-dom";
import {
  Users,
  House,
  Wallet,
  MessageCircle,
  TrendingUp,
  BedDouble,
  AlertCircle,
  ArrowRight,
} from "lucide-react";
import { Shortcuts } from "./Portal";
import { Sidebar, Feedback } from "./Shared";
import { useData } from "./api";
const money = (value) =>
  Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });
const monthLabel = (value) => {
  const [y, m] = value.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, {
    month: "short",
  });
};

function Stats({ d }) {
  const items = [
    {
      label: "Residents",
      value: d.total_residents || 0,
      note: `${d.active_residents || 0} active`,
      icon: <Users size={19} />,
      tone: "blue",
    },
    {
      label: "Rooms",
      value: d.total_rooms || 0,
      note: `${d.available_rooms || 0} available`,
      icon: <House size={19} />,
      tone: "violet",
    },
    {
      label: "Payments",
      value: d.payment_count || 0,
      note: `${d.pending_payments || 0} pending`,
      icon: <Wallet size={19} />,
      tone: "teal",
    },
    {
      label: "Complaints",
      value: d.pending_complaints || 0,
      note: "Awaiting attention",
      icon: <MessageCircle size={19} />,
      tone: "amber",
    },
  ];

  return items.map((x) => (
    <article className={"dashboard-stat " + x.tone} key={x.label}>
      <span className="dashboard-stat-icon" aria-hidden="true">
        {x.icon}
      </span>
      <span className="dashboard-stat-label">{x.label}</span>
      <strong className="dashboard-stat-value">{money(x.value)}</strong>
      <span className="dashboard-stat-note">{x.note}</span>
    </article>
  ));
}
function Income({ rows }) {
  const now = new Date();
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
    );
  }
  const totals = new Map(months.map((m) => [m, 0]));
  (rows || [])
    .filter((r) => r.status === "paid")
    .forEach((r) => {
      if (totals.has(r.month))
        totals.set(r.month, Number(r.amount || 0) + totals.get(r.month));
    });
  const max = Math.max(1, ...totals.values());

  return (
    <>
      <div className="income-bars">
        {months.map((m) => {
          const amount = totals.get(m);
          return (
            <div
              key={m}
              className="income-bar-column"
              title={monthLabel(m) + ": LKR " + money(amount)}
            >
              <span className="income-bar-value">
                {amount ? money(amount) : "—"}
              </span>
              <div className="income-bar-track">
                <div
                  className="income-bar"
                  style={{
                    height:
                      (amount ? Math.max(4, (amount / max) * 100) : 0) + "%",
                  }}
                />
              </div>
              <span className="income-bar-label">{monthLabel(m)}</span>
            </div>
          );
        })}
      </div>
      {![...totals.values()].some((v) => v > 0) && (
        <p className="chart-no-data">
          No paid income recorded in the last six months.
        </p>
      )}
    </>
  );
}

export default function Dashboard({ user }) {
  const stats = useData("reports/dashboard"),
    income = useData("reports/payments"),
    occupancy = useData("reports/occupancy");
  const rows = occupancy.data?.rows || [];
  const occupied = rows.reduce((n, r) => n + Number(r.occupied), 0),
    available = rows.reduce((n, r) => n + Number(r.available), 0);
  const total = occupied + available,
    percent = total ? (occupied / total) * 100 : 0;
  const background = total
    ? "conic-gradient(var(--brand) 0 " +
      percent +
      "%, var(--line) " +
      percent +
      "% 100%)"
    : "var(--card-soft)";

  return (
    <>
      <div className="layout">
        <Sidebar />
        <div className="main">
          <div className="header">
            <div>
              <span className="workspace-kicker">MANAGEMENT WORKSPACE</span>
              <strong>Dashboard overview</strong>
            </div>
            <span id="who" className="hint">
              {user.username}
            </span>
          </div>
          <main className="content dashboard-content">
            <div className="dashboard-welcome">
              <div>
                <span className="welcome-kicker">YOUR ANNEX AT A GLANCE</span>
                <h1>Welcome, {user.username}</h1>
                <p>
                  {occupancy.data ? (
                    <>
                      Available beds: {available} · Occupied beds: {occupied}
                    </>
                  ) : (
                    occupancy.error || "Checking bed availability…"
                  )}
                </p>
              </div>
              <div className="welcome-mark" aria-hidden="true">
                A
              </div>
            </div>
            <Shortcuts />
            <section aria-label="Key statistics">
              <Feedback errors={[stats.error]} />
              <div className="dashboard-stats" id="stats">
                {stats.data ? (
                  <Stats d={stats.data} />
                ) : (
                  !stats.error &&
                  Array.from({ length: 4 }, (_, i) => (
                    <div className="stat-skeleton" key={i} />
                  ))
                )}
              </div>
            </section>
            {stats.data && (
              <section className="attention-grid" aria-label="Needs attention">
                <Link
                  to="/admin/payments"
                  className={
                    "attention-item " +
                    (Number(stats.data.overdue_payments) > 0 ? "warn" : "info")
                  }
                >
                  <div>
                    <span>Overdue invoices</span>
                    <strong>{money(stats.data.overdue_payments)}</strong>
                    <span>
                      Outstanding: Rs. {money(stats.data.outstanding_total)}
                    </span>
                  </div>
                  <AlertCircle size={20} />
                </Link>
                <Link to="/admin/complaints" className="attention-item info">
                  <div>
                    <span>Open complaints</span>
                    <strong>{money(stats.data.pending_complaints)}</strong>
                    <span>Pending or in progress</span>
                  </div>
                  <ArrowRight size={18} />
                </Link>
                <Link to="/admin/requests" className="attention-item info">
                  <div>
                    <span>Room change requests</span>
                    <strong>{money(stats.data.pending_room_changes)}</strong>
                    <span>Awaiting decision</span>
                  </div>
                  <ArrowRight size={18} />
                </Link>
                <Link to="/admin/payments" className="attention-item info">
                  <div>
                    <span>Collected this month</span>
                    <strong>Rs. {money(stats.data.collected_this_month)}</strong>
                    <span>
                      Unpaid due this month: Rs. {money(stats.data.due_this_month)}
                    </span>
                  </div>
                  <Wallet size={20} />
                </Link>
              </section>
            )}
            <section className="dashboard-charts" aria-label="Analytics">
              <article className="chart-card">
                <div className="chart-heading">
                  <div>
                    <span className="chart-eyebrow">REVENUE OVERVIEW</span>
                    <h2>Monthly income</h2>
                    <p>Successful payments received each month</p>
                  </div>
                  <span className="chart-icon">
                    <TrendingUp size={20} />
                  </span>
                </div>
                <div
                  id="income-chart"
                  className="income-chart"
                  role="img"
                  aria-label="Bar chart of monthly income"
                >
                  {income.data ? (
                    <Income rows={income.data.rows} />
                  ) : (
                    <p className="chart-empty">
                      {income.error || "Loading payment data…"}
                    </p>
                  )}
                </div>
                <div className="chart-footnote">
                  <span className="legend-dot income-dot"></span> Paid income{" "}
                  <span className="chart-unit">LKR</span>
                </div>
              </article>
              <article className="chart-card occupancy-card">
                <div className="chart-heading">
                  <div>
                    <span className="chart-eyebrow">BED UTILISATION</span>
                    <h2>Occupancy overview</h2>
                    <p>Occupied beds compared with available beds</p>
                  </div>
                  <span className="chart-icon">
                    <BedDouble size={20} />
                  </span>
                </div>
                <div className="occupancy-body">
                  <div
                    id="occupancy-donut"
                    style={{ background }}
                    className="occupancy-donut"
                    role="img"
                    aria-label="Pie chart of occupied and available beds"
                  >
                    <div className="donut-center">
                      <strong id="occupancy-total">
                        {occupancy.data ? money(total) : "—"}
                      </strong>
                      <span>Total beds</span>
                    </div>
                  </div>
                  <div id="occupancy-legend" className="occupancy-legend">
                    {occupancy.data ? (
                      <>
                        {[
                          ["Occupied beds", occupied, "occupied-dot"],
                          ["Available beds", available, "available-dot"],
                        ].map(([label, value, color]) => (
                          <div key={label} className="occupancy-legend-row">
                            <span className={"legend-dot " + color} />
                            <span className="occupancy-legend-label">
                              {label}
                            </span>
                            <strong>{money(value)}</strong>
                          </div>
                        ))}
                        {!total && (
                          <p className="chart-no-data">
                            No bed records available yet.
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="chart-empty">
                        {occupancy.error || "Loading bed data…"}
                      </p>
                    )}
                  </div>
                </div>
              </article>
            </section>
            <p id="dashboard-updated" className="dashboard-footnote">
              Figures are based on the latest records in your database.
            </p>
          </main>
        </div>
      </div>
    </>
  );
}
