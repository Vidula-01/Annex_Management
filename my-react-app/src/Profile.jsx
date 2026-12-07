import { Shortcuts } from "./Portal";
import { Fragment } from "react";
import { Sidebar } from "./Shared";
import { useData } from "./api";
export default function Profile() {
  const { data, error } = useData("resident/profile");
  if (!data)
    return (
      <div className="layout">
        <Sidebar />
        <p role="status">{error || "Loading profileâ€¦"}</p>
      </div>
    );
  const p = data.profile;
  const cards = p.room_number
    ? [
        ["Room", p.room_number],
        ["Bed", p.bed_number],
        ["Monthly rent", "Rs. " + Number(p.monthly_rent).toLocaleString()],
        ["Since", p.start_date],
      ]
    : [["Room", "Not assigned yet"]];
  const fields = [
    ["Name", p.full_name],
    ["Username", p.username],
    ["Email", p.email],
    ["Phone", p.phone],
    ["Address", p.address || "â€”"],
    [
      "Emergency contact",
      p.emergency_contact
        ? p.emergency_contact + " (" + (p.emergency_phone || "â€”") + ")"
        : "â€”",
    ],
  ];

  return (
    <>
      <div className="layout">
        <Sidebar />
        <div className="main">
          <div className="header">
            <div>
              <span
                style={{
                  display: "block",
                  color: "var(--brand-ink)",
                  fontSize: ".68rem",
                  fontWeight: "800",
                  letterSpacing: ".14em",
                  marginBottom: ".15rem",
                }}
              >
                RESIDENT PORTAL
              </span>
              <strong>My profile &amp; room</strong>
            </div>
            <span id="who" className="hint">
              {p.full_name}
            </span>
          </div>
          <div className="content">
            <div className="dashboard-welcome">
              <div>
                <h1>Welcome, {p.full_name}</h1>
                <p>View your room, rent history and updates from management.</p>
              </div>
            </div>
            <Shortcuts resident />
            <div className="grid" id="room">
              {cards.map(([label, value]) => (
                <div className="card stat" key={label}>
                  <b>{value}</b>
                  <span>{label}</span>
                </div>
              ))}
            </div>
            <div className="card">
              <h3>Profile</h3>
              <dl id="profile">
                {fields.map(([label, value]) => (
                  <Fragment key={label}>
                    <dt className="hint">{label}</dt>
                    <dd style={{ margin: "0 0 .6rem" }}>{value}</dd>
                  </Fragment>
                ))}
              </dl>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
