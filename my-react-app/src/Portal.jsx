import { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  BedDouble,
  House,
  Users,
  Wallet,
  MessageCircle,
  ArrowRightLeft,
  Megaphone,
  ChartColumn,
  Mail,
  Settings,
  KeyRound,
  LogOut,
  Menu,
  X,
  LayoutDashboard,
  CalendarCheck,
  Search,
  ArrowRight,
} from "lucide-react";
import { useData, request } from "./api";
import { ThemeToggle } from "./ThemeToggle";
const adminLinks = [
  ["dashboard", "Overview", LayoutDashboard],
  ["residents", "Residents", Users],
  ["rooms", "Rooms & beds", BedDouble],
  ["stays", "Check-in & out", CalendarCheck],
  ["payments", "Payments", Wallet],
  ["complaints", "Complaints", MessageCircle],
  ["notices", "Notices", Megaphone],
  ["requests", "Room changes", ArrowRightLeft],
  ["reports", "Reports", ChartColumn],
  ["messages", "Inbox", Mail],
  ["settings", "Website settings", Settings],
];
const residentLinks = [
  ["dashboard", "My home", House],
  ["payments", "My payments", Wallet],
  ["complaints", "My complaints", MessageCircle],
  ["requests", "Room change", ArrowRightLeft],
  ["notices", "Notices", Megaphone],
];
export function Sidebar() {
  const { pathname } = useLocation();
  const [open, set] = useState(false);
  const admin = pathname.startsWith("/admin/"),
    prefix = admin ? "/admin/" : "/resident/";
  async function logout(e) {
    e.preventDefault();
    try {
      await request("auth/logout", "POST", {});
      location.replace("/login");
    } catch {
      window.alert("Logout failed. Please retry.");
    }
  }
  return (
    <aside className={"sidebar " + (open ? "show" : "")}>
      <h2>
        {admin ? "Annex Admin" : "My Annex"}
        <button
          aria-expanded={open}
          aria-label="Toggle menu"
          onClick={() => set(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </h2>
      {(admin ? adminLinks : residentLinks).map(([key, label, Icon]) => (
        <Link
          key={key}
          to={prefix + key}
          className={pathname === prefix + key ? "active" : ""}
        >
          <Icon size={18} />
          {label}
        </Link>
      ))}
      <ThemeToggle />
      <Link to="/change-password">
        <KeyRound size={18} />
        Change password
      </Link>
      <Link to="/login" id="logout" onClick={logout}>
        <LogOut size={18} />
        Log out
      </Link>
    </aside>
  );
}
export function Shortcuts({ resident = false }) {
  return (
    <div className="shortcuts">
      {(resident ? residentLinks.slice(1) : adminLinks.slice(1, 5)).map(
        ([path, label, Icon]) => (
          <Link key={path} to={(resident ? "/resident/" : "/admin/") + path}>
            <Icon size={18} />
            {label}
            <ArrowRight size={15} />
          </Link>
        ),
      )}
    </div>
  );
}
export function PeoplePicker({ checkIn = false }) {
  const [text, set] = useState(""),
    [query, update] = useState("");
  useEffect(() => {
    const t = setTimeout(() => update(text.trim()), 230);
    return () => clearTimeout(t);
  }, [text]);
  useEffect(() => {
    function clear() {
      set("");
      update("");
    }
    document.addEventListener("reset", clear);
    return () => document.removeEventListener("reset", clear);
  }, []);
  const { data, error } = useData(
    "residents?limit=100&status=active&search=" + encodeURIComponent(query),
  );
  return (
    <>
      <label>
        Find a resident
        <input
          type="search"
          placeholder="Name, phone, email or #ID"
          value={text}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <select
        aria-label="Select resident"
        name="resident_id"
        id="resident-select"
        key={text}
        required
      >
        <option value="">
          {!data ? error || "Loading…" : "Select resident"}
        </option>
        {query === text.trim() &&
          data?.residents
            .filter((x) => !checkIn || !x.allocation_id)
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.full_name} · #{x.id}{" "}
                {x.room_number ? "· Room " + x.room_number : ""}
              </option>
            ))}
      </select>
      {data?.pagination?.total > 100 && (
        <small>First 100 results. Refine your search.</small>
      )}
      {data && !data.residents.length && <small>No matching residents.</small>}
    </>
  );
}
export function Report({ output }) {
  if (!output)
    return <p className="hint">Select a report to view the latest figures.</p>;
  const { rows, type } = output;
  const fields =
    type === "payments"
      ? ["month", "status", "transactions", "amount"]
      : type === "dues"
        ? ["full_name", "room_number", "invoices", "overdue_invoices", "outstanding", "oldest_due"]
        : ["room_number", "capacity", "beds", "occupied", "available"];
  const title =
    type === "payments"
      ? "Payments by month"
      : type === "dues"
        ? "Outstanding dues by resident"
        : "Occupancy by room";
  return (
    <div id="report-output">
      <h3>{title}</h3>
      {!rows.length ? (
        <p>No records yet.</p>
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {fields.map((k) => (
                    <th key={k}>{k.replaceAll("_", " ")}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i}>
                    {fields.map((k) => (
                      <td key={k}>
                        {k === "amount" || k === "outstanding"
                          ? "Rs. " + Number(row[k]).toLocaleString()
                          : (row[k] ?? "—")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="btn light" onClick={() => window.print()}>
            Print / Save PDF
          </button>
        </>
      )}
    </div>
  );
}
export function BedMap({ rooms = [], beds = [], onChoose }) {
  const [query, set] = useState(""),
    [status, setStatus] = useState("");
  const matches = rooms
    .filter(
      (r) =>
        !query.trim() ||
        String(r.room_number).toLowerCase() ===
          query
            .trim()
            .toLowerCase()
            .replace(/^room\s*/, ""),
    )
    .map((r) => ({
      ...r,
      list: beds.filter(
        (b) =>
          String(b.room_id) === String(r.id) &&
          (!status || b.status === status),
      ),
    }))
    .filter((r) => !status || r.list.length);
  return (
    <section className="card">
      <h2>Bed availability</h2>
      <div className="toolbar">
        <label className="findRoom">
          <Search size={17} />
          <input
            type="search"
            placeholder="Exact room number"
            value={query}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <select
          aria-label="Bed status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All beds</option>
          <option value="available">Available</option>
          <option value="occupied">Occupied</option>
          <option value="maintenance">Maintenance</option>
        </select>
      </div>
      <div className="bedmap">
        {matches.map((r) => (
          <article key={r.id}>
            <strong>Room {r.room_number}</strong>
            <p>Rs. {Number(r.monthly_rent).toLocaleString()} / month</p>
            {r.list.map((b) => (
              <button
                type="button"
                key={b.id}
                className={b.status}
                disabled={
                  b.status !== "available" ||
                  ["maintenance", "inactive", "full"].includes(r.status)
                }
                onClick={() => onChoose(b.id)}
              >
                <BedDouble size={16} />
                {b.bed_number} · {b.status}
              </button>
            ))}
            {!r.list.length && <small>No beds added</small>}
          </article>
        ))}
      </div>
      {!matches.length && <p>No matching rooms or beds.</p>}
      <small>Select an available bed to start check-in.</small>
    </section>
  );
}
