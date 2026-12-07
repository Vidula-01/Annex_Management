import { useState } from "react";
import { useLocation } from "react-router-dom";
import { Report, PeoplePicker } from "./Portal";
import { Sidebar, Feedback, Cells } from "./Shared";
import { request, useActions, useData } from "./api";
import { applyBrand } from "./brand";

const today = () => {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
};

function Pager({ pagination, page, setPage, label = "records" }) {
  if (!pagination || pagination.total <= pagination.limit) return null;
  const pages = Math.max(1, pagination.pages);
  return (
    <div className="pager">
      <span>
        {pagination.total} {label} · Page {page} of {pages}
      </span>
      <div className="pager-btns">
        <button
          type="button"
          className="btn small light"
          disabled={page <= 1}
          onClick={() => setPage(page - 1)}
        >
          Previous
        </button>
        <button
          type="button"
          className="btn small light"
          disabled={page >= pages}
          onClick={() => setPage(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

function ComplaintRow({ item, save }) {
  const [status, setStatus] = useState(item.status),
    [response, setResponse] = useState(item.admin_response || "");
  return (
    <tr>
      <Cells row={item} fields="full_name subject description" />
      <td>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          {["pending", "in_progress", "resolved", "closed"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </td>
      <td>
        <input
          placeholder="Admin response"
          value={response}
          onChange={(e) => setResponse(e.target.value)}
        />
      </td>
      <td>
        <button
          className="btn small"
          onClick={() => save(item.id, { status, admin_response: response })}
        >
          Update
        </button>
      </td>
    </tr>
  );
}

function PaymentRow({ item, save }) {
  const [method, setMethod] = useState(item.payment_method || "cash");
  const unpaid = item.status === "pending" || item.status === "overdue";
  return (
    <tr>
      <Cells
        row={item}
        fields="payment_date full_name amount description payment_method status reference_number"
      />
      <td style={{ whiteSpace: "nowrap" }}>
        {unpaid ? (
          <>
            <select
              style={{ width: "auto", minWidth: 0, padding: ".35rem .5rem" }}
              aria-label="Payment method"
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              <option value="cash">cash</option>
              <option value="bank_transfer">bank_transfer</option>
              <option value="card">card</option>
              <option value="online">online</option>
            </select>{" "}
            <button
              className="btn small"
              onClick={() =>
                save(item.id, {
                  status: "paid",
                  payment_method: method,
                  payment_date: today(),
                })
              }
            >
              Mark paid
            </button>
          </>
        ) : (
          "—"
        )}
      </td>
    </tr>
  );
}

function PaymentsTab({ run, submit }) {
  const [status, setStatus] = useState(""),
    [page, setPage] = useState(1);
  const qs = new URLSearchParams({ page, limit: 25 });
  if (status) qs.set("status", status);
  const payments = useData("payments?" + qs);

  function savePayment(id, body) {
    run(
      () => request("payments/" + id, "PATCH", body),
      "Payment marked as paid",
      payments.reload,
    );
  }
  function generateRent(e) {
    e.preventDefault();
    const month = new FormData(e.currentTarget).get("month");
    run(
      () => request("payments/generate-rent", "POST", month ? { month } : {}),
      (d) =>
        `Rent ${d.month}: ${d.created} new invoice(s), ${d.overdue} marked overdue`,
      payments.reload,
    );
  }
  const exportUrl =
    "/api/payments/export" + (status ? "?status=" + encodeURIComponent(status) : "");

  return (
    <>
      <Feedback errors={[payments.error]} />
      <section className="card">
        <h2>Record payment</h2>
        <form
          id="payment-form"
          onSubmit={submit("payments", "Payment saved", payments.reload)}
          className="row2"
        >
          <div>
            <PeoplePicker />
          </div>
          <div>
            <label>Amount *</label>
            <input
              name="amount"
              type="number"
              min="0.01"
              step="0.01"
              required
            />
          </div>
          <div>
            <label>Payment date *</label>
            <input name="payment_date" type="date" required />
          </div>
          <div>
            <label>Method</label>
            <select name="payment_method">
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank transfer</option>
              <option value="card">Card</option>
              <option value="online">Online</option>
            </select>
          </div>
          <div>
            <label>Reference</label>
            <input name="reference_number" />
          </div>
          <div>
            <label>Description</label>
            <input name="description" />
          </div>
          <div>
            <button className="btn">Save payment</button>
          </div>
        </form>
      </section>
      <section className="card">
        <h2>Payments</h2>
        <form id="rent-form" className="toolbar" onSubmit={generateRent}>
          <input
            type="month"
            name="month"
            aria-label="Rent month (leave blank for this month)"
          />
          <button className="btn">Generate rent invoices</button>
        </form>
        <p style={{ color: "var(--muted)", fontSize: ".85rem" }}>
          Creates a pending “Rent YYYY-MM” payment for every active resident
          (blank = this month). Safe to run again: nothing is duplicated, and
          residents who already paid this month are skipped.
        </p>
        <div className="toolbar">
          <select
            id="pay-status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option>pending</option>
            <option>paid</option>
            <option>overdue</option>
            <option>cancelled</option>
          </select>
          <button
            className="btn"
            id="load-payments"
            onClick={payments.reload}
          >
            Refresh
          </button>
          <a className="btn light" href={exportUrl} download="payments.csv">
            Export CSV
          </a>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Resident</th>
                <th>Amount</th>
                <th>Description</th>
                <th>Method</th>
                <th>Status</th>
                <th>Reference</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody id="payments">
              {payments.data?.payments.map((x) => (
                <PaymentRow key={x.id} item={x} save={savePayment} />
              ))}
            </tbody>
          </table>
        </div>
        <Pager
          pagination={payments.data?.pagination}
          page={page}
          setPage={setPage}
          label="payments"
        />
      </section>
    </>
  );
}

function ComplaintsTab({ run }) {
  const [page, setPage] = useState(1);
  const complaints = useData(`complaints?page=${page}&limit=25`);
  function save(id, body) {
    run(
      () => request("complaints/" + id, "PATCH", body),
      "Complaint updated",
      complaints.reload,
    );
  }
  return (
    <>
      <Feedback errors={[complaints.error]} />
      <section className="card">
        <h2>Complaints</h2>
        <div className="toolbar">
          <button
            className="btn"
            id="load-complaints"
            onClick={complaints.reload}
          >
            Refresh
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Resident</th>
                <th>Subject</th>
                <th>Description</th>
                <th>Status</th>
                <th>Response</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody id="complaints">
              {complaints.data?.complaints.map((x) => (
                <ComplaintRow key={x.id} item={x} save={save} />
              ))}
            </tbody>
          </table>
        </div>
        <Pager
          pagination={complaints.data?.pagination}
          page={page}
          setPage={setPage}
          label="complaints"
        />
      </section>
    </>
  );
}

function NoticesTab({ run, submit }) {
  const [page, setPage] = useState(1);
  const notices = useData(`admin/notices?page=${page}&limit=25`);
  return (
    <>
      <Feedback errors={[notices.error]} />
      <section className="card">
        <h2>Notices</h2>
        <form
          id="notice-form"
          onSubmit={submit("notices", "Notice created", notices.reload)}
        >
          <label>Title *</label>
          <input name="title" required maxLength="150" />
          <label>Content *</label>
          <textarea name="content" required rows="3"></textarea>
          <label>Status</label>
          <select name="status">
            <option value="draft">Draft</option>
            <option value="published">Publish now</option>
          </select>
          <button className="btn">Create notice</button>
        </form>
        <div id="notices">
          {notices.data?.notices.map((n) => (
            <p key={n.id}>
              <strong>
                {n.title} ({n.status}){" "}
              </strong>
              {n.content}{" "}
              <button
                className="btn small danger"
                onClick={() =>
                  confirm("Delete this notice?") &&
                  run(
                    () => request("notices/" + n.id, "DELETE"),
                    "Notice deleted",
                    notices.reload,
                  )
                }
              >
                Delete
              </button>
            </p>
          ))}
        </div>
        <Pager
          pagination={notices.data?.pagination}
          page={page}
          setPage={setPage}
          label="notices"
        />
      </section>
    </>
  );
}

function RequestsTab({ run }) {
  const [page, setPage] = useState(1);
  const requests = useData(`room-change-requests?page=${page}&limit=25`);
  function decide(id, status) {
    run(
      () => request("room-change-requests/" + id, "PATCH", { status }),
      "Request " + status,
      requests.reload,
    );
  }
  return (
    <>
      <Feedback errors={[requests.error]} />
      <section className="card">
        <h2>Room change requests</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Resident</th>
                <th>Requested room</th>
                <th>Reason</th>
                <th>Status</th>
                <th>Decision</th>
              </tr>
            </thead>
            <tbody id="requests">
              {requests.data?.requests.map((x) => (
                <tr key={x.id}>
                  <Cells
                    row={x}
                    fields="full_name requested_room reason status"
                  />
                  <td>
                    {x.status === "pending" ? (
                      <>
                        <button
                          className="btn small"
                          onClick={() => decide(x.id, "approved")}
                        >
                          Approve
                        </button>{" "}
                        <button
                          className="btn small danger"
                          onClick={() => decide(x.id, "rejected")}
                        >
                          Reject
                        </button>
                      </>
                    ) : (
                      x.status
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager
          pagination={requests.data?.pagination}
          page={page}
          setPage={setPage}
          label="requests"
        />
      </section>
    </>
  );
}

function SettingsTab({ run }) {
  const settings = useData("website-settings");
  function saveSettings(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    run(
      () => request("website-settings", "PUT", body),
      "Settings saved",
      (d) => {
        applyBrand(d?.settings);
        settings.reload();
      },
    );
  }
  return (
    <>
      <Feedback errors={[settings.error]} />
      <section className="card">
        <h2>Website settings</h2>
        {settings.data && (
          <form id="settings-form" onSubmit={saveSettings} className="row2">
            <div>
              <label>Annex name</label>
              <input
                name="annex_name"
                defaultValue={settings.data.settings?.annex_name ?? ""}
              />
            </div>
            <div>
              <label>Contact email</label>
              <input
                name="contact_email"
                defaultValue={settings.data.settings?.contact_email ?? ""}
                type="email"
              />
            </div>
            <div>
              <label>Contact phone</label>
              <input
                name="contact_phone"
                defaultValue={settings.data.settings?.contact_phone ?? ""}
              />
            </div>
            <div>
              <label>Address</label>
              <input
                name="address"
                defaultValue={settings.data.settings?.address ?? ""}
              />
            </div>
            <div>
              <label>Map latitude (optional, for room page map)</label>
              <input
                name="map_lat"
                type="number"
                step="0.000001"
                min="-90"
                max="90"
                defaultValue={settings.data.settings?.map_lat ?? ""}
                placeholder="e.g. 6.927079"
              />
            </div>
            <div>
              <label>Map longitude (optional, for room page map)</label>
              <input
                name="map_lng"
                type="number"
                step="0.000001"
                min="-180"
                max="180"
                defaultValue={settings.data.settings?.map_lng ?? ""}
                placeholder="e.g. 79.861244"
              />
            </div>
            <div>
              <label>Primary brand color</label>
              <input
                name="primary_color"
                defaultValue={settings.data.settings?.primary_color ?? ""}
                placeholder="#176048"
              />
            </div>
            <div>
              <label>Secondary accent color</label>
              <input
                name="secondary_color"
                defaultValue={settings.data.settings?.secondary_color ?? ""}
                placeholder="#c88e33"
              />
            </div>
            <div>
              <label>
                Logo path (place file under my-react-app/public/assets/images)
              </label>
              <input
                name="logo_path"
                defaultValue={settings.data.settings?.logo_path ?? ""}
                placeholder="/assets/images/logo.png"
              />
            </div>
            <div>
              <label>Gallery image paths (one local path per line)</label>
              <textarea
                name="gallery_images"
                defaultValue={settings.data.settings?.gallery_images ?? ""}
                rows="3"
                placeholder="/assets/images/room-1.jpg"
              ></textarea>
            </div>
            <div>
              <label>About</label>
              <textarea
                name="about_text"
                defaultValue={settings.data.settings?.about_text ?? ""}
              ></textarea>
            </div>
            <div>
              <label>Facilities (text)</label>
              <textarea
                name="facilities"
                defaultValue={settings.data.settings?.facilities ?? ""}
              ></textarea>
            </div>
            <div>
              <button className="btn">Save settings</button>
            </div>
          </form>
        )}
      </section>
    </>
  );
}

function MessagesTab() {
  const [page, setPage] = useState(1);
  const inbox = useData(`admin/contact-messages?page=${page}&limit=25`);
  return (
    <>
      <Feedback errors={[inbox.error]} />
      <section className="card">
        <h2>Contact messages</h2>
        <div className="toolbar">
          <button
            className="btn"
            id="load-contacts"
            onClick={inbox.reload}
          >
            Refresh messages
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Message</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody id="contacts">
              {inbox.data?.messages?.map((x) => (
                <tr key={x.id}>
                  <Cells row={x} fields="name email message created_at" />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager
          pagination={inbox.data?.pagination}
          page={page}
          setPage={setPage}
          label="messages"
        />
      </section>
    </>
  );
}

function ReportsTab({ run }) {
  const [output, setOutput] = useState("");
  function report(type) {
    run(
      () => request("reports/" + type),
      null,
      (d) => setOutput({ type, rows: d.rows }),
    );
  }
  return (
    <section className="card">
      <h2>Reports</h2>
      <div className="toolbar">
        <button
          className="btn"
          id="report-pay"
          onClick={() => report("payments")}
        >
          Payment report
        </button>
        <button
          className="btn"
          id="report-occ"
          onClick={() => report("occupancy")}
        >
          Occupancy report
        </button>
        <button
          className="btn"
          id="report-dues"
          onClick={() => report("dues")}
        >
          Outstanding dues
        </button>
      </div>
      <Report output={output} />
    </section>
  );
}

const TABS = [
  ["payments", "Payments"],
  ["complaints", "Complaints"],
  ["notices", "Notices"],
  ["requests", "Room changes"],
  ["settings", "Settings"],
  ["messages", "Messages"],
  ["reports", "Reports"],
];

export default function Operations() {
  const routeTab = useLocation().pathname.split("/")[2];
  const isAll = routeTab === "operations";
  const [selected, setSelected] = useState("payments");
  const activeTab = isAll ? selected : routeTab;
  const { notice, run, submit } = useActions();

  return (
    <div className="layout">
      <Sidebar />
      <main className="main">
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
              DAILY MANAGEMENT
            </span>
            <strong style={{ textTransform: "capitalize" }}>
              {activeTab === "requests" ? "Room changes" : activeTab}
            </strong>
          </div>
        </div>
        <div className="content">
          <Feedback notice={notice} />
          {isAll && (
            <div className="toolbar" role="tablist" aria-label="Operations sections">
              {TABS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === id}
                  className={"btn small" + (activeTab === id ? "" : " light")}
                  onClick={() => setSelected(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {activeTab === "payments" && <PaymentsTab run={run} submit={submit} />}
          {activeTab === "complaints" && <ComplaintsTab run={run} />}
          {activeTab === "notices" && <NoticesTab run={run} submit={submit} />}
          {activeTab === "requests" && <RequestsTab run={run} />}
          {activeTab === "settings" && <SettingsTab run={run} />}
          {activeTab === "messages" && <MessagesTab />}
          {activeTab === "reports" && <ReportsTab run={run} />}
        </div>
      </main>
    </div>
  );
}
