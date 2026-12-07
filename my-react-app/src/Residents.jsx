import { Sidebar, Feedback, Cells } from "./Shared";
import { request, useActions, useData } from "./api";
import { useState, useEffect, useRef } from "react";
function Modal({ id, close, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog id={id} ref={ref} onCancel={close}>
      {children}
    </dialog>
  );
}

export default function Residents() {
  const { notice, run } = useActions();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(""),
    [term, setTerm] = useState(""),
    [status, setStatus] = useState("");
  const [editing, setEditing] = useState(null),
    [password, setPassword] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [copyMessage, setCopyMessage] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const params = new URLSearchParams({ limit: 20, page });
  if (term) params.set("search", term);
  if (status) params.set("status", status);
  const residents = useData("residents?" + params);
  const beds = useData(editing && !editing.id ? "beds?status=available" : null);
  function openForm(row) {
    setError("");
    setEditing(row);
    if (!row.id) beds.reload();
  }
  function show(user, value) {
    setCopyMessage("");
    setPassword({ user, value });
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(password.value);
      setCopyMessage("Copied");
    } catch {
      setCopyMessage("Select and copy manually");
    }
  }
  async function save(e) {
    e.preventDefault();
    const body = Object.fromEntries(
      [...new FormData(e.currentTarget)].filter((entry) => entry[1] !== ""),
    );
    setBusy(true);
    try {
      if (editing.id) await request("residents/" + editing.id, "PUT", body);
      else {
        const data = await request("residents", "POST", body);
        show(data.resident.username, data.temporaryPassword);
      }
      setEditing(null);
      residents.reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  function reset(x) {
    if (
      confirm(
        "Generate a new temporary password for " +
          x.full_name +
          "? Their current password will stop working.",
      )
    )
      run(
        () => request("residents/" + x.id + "/reset-password", "POST", {}),
        null,
        (d) => show(x.username, d.temporaryPassword),
      );
  }
  function toggle(x) {
    const active = x.status === "active";
    if (confirm((active ? "Deactivate " : "Activate ") + x.full_name + "?"))
      run(
        () =>
          request("residents/" + x.id + "/status", "PATCH", {
            status: active ? "inactive" : "active",
          }),
        "Status updated",
        residents.reload,
      );
  }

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
                PEOPLE & ACCOUNTS
              </span>
              <strong>Resident management</strong>
            </div>
          </div>
          <div className="content">
            <Feedback notice={notice} errors={[residents.error, beds.error]} />
            <div className="toolbar">
              <input
                id="search"
                onChange={(e) => {
                  setPage(1);
                  setSearch(e.target.value);
                }}
                type="search"
                placeholder="Name, phone, email or #ID"
                aria-label="Search residents"
              />
              <select
                id="status-filter"
                onChange={(e) => {
                  setPage(1);
                  setStatus(e.target.value);
                }}
                aria-label="Status"
                style={{ maxWidth: "150px" }}
              >
                <option value="">All</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
              <button className="btn" id="add" onClick={() => openForm({})}>
                + Add resident
              </button>
            </div>
            <div className="card table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Name</th>
                    <th>Username</th>
                    <th>Email</th>
                    <th>Phone</th>
                    <th>Room / Bed</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody id="rows">
                  {residents.data?.residents.map((x) => (
                    <tr key={x.id}>
                      <td>#{x.id}</td>
                      <Cells row={x} fields="full_name username email phone" />
                      <td>
                        {x.room_number
                          ? x.room_number + " / " + x.bed_number
                          : "â€”"}
                      </td>
                      <td>
                        <span className={"badge " + x.status}>{x.status}</span>
                      </td>
                      <td>
                        <div className="toolbar" style={{ margin: 0 }}>
                          <button
                            className="btn small light"
                            onClick={() => openForm(x)}
                          >
                            Edit
                          </button>
                          <button
                            className="btn small light"
                            onClick={() => reset(x)}
                          >
                            Reset password
                          </button>
                          <button
                            className={
                              "btn small " +
                              (x.status === "active" ? "danger" : "")
                            }
                            onClick={() => toggle(x)}
                          >
                            {x.status === "active" ? "Deactivate" : "Activate"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p
                id="empty"
                className="empty"
                hidden={residents.data?.residents.length !== 0}
              >
                No residents found.
              </p>
              {!residents.data && !residents.error && (
                <p role="status">Searchingâ€¦</p>
              )}
              {residents.data?.pagination && (
                <div className="toolbar">
                  <button
                    disabled={page === 1}
                    className="btn light"
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </button>
                  <span>
                    {residents.data.pagination.total} residents Â· Page {page} of{" "}
                    {Math.max(1, residents.data.pagination.pages)}
                  </span>
                  <button
                    className="btn light"
                    disabled={page >= residents.data.pagination.pages}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {editing && (
        <Modal id="form-dlg" close={() => setEditing(null)}>
          <form id="res-form" onSubmit={save}>
            <h3 id="dlg-title">
              {editing.id ? "Edit resident" : "Add resident"}
            </h3>
            <div className="row2">
              <div>
                <label htmlFor="full_name">Full name *</label>
                <input
                  id="full_name"
                  name="full_name"
                  defaultValue={editing.full_name ?? ""}
                  required
                  maxLength="120"
                />
              </div>
              <div>
                <label htmlFor="phone">Phone *</label>
                <input
                  id="phone"
                  name="phone"
                  defaultValue={editing.phone ?? ""}
                  required
                />
              </div>
            </div>
            <div className="row2">
              <div>
                <label htmlFor="email">Email *</label>
                <input
                  id="email"
                  name="email"
                  defaultValue={editing.email ?? ""}
                  type="email"
                  required
                />
              </div>
              <div>
                <label htmlFor="username">Username *</label>
                <input
                  id="username"
                  name="username"
                  defaultValue={editing.username ?? ""}
                  disabled={!!editing.id}
                  required
                  pattern="[A-Za-z0-9._\-]{3,50}"
                />
              </div>
            </div>
            <label htmlFor="address">Address</label>
            <input
              id="address"
              name="address"
              defaultValue={editing.address ?? ""}
              maxLength="255"
            />
            <div className="row2">
              <div>
                <label htmlFor="emergency_contact">Emergency contact</label>
                <input
                  id="emergency_contact"
                  name="emergency_contact"
                  defaultValue={editing.emergency_contact ?? ""}
                />
              </div>
              <div>
                <label htmlFor="emergency_phone">Emergency phone</label>
                <input
                  id="emergency_phone"
                  name="emergency_phone"
                  defaultValue={editing.emergency_phone ?? ""}
                />
              </div>
            </div>
            {!editing.id && (
              <div id="alloc-fields" className="row2">
                <div>
                  <label htmlFor="bed_id">Bed (optional)</label>
                  <select id="bed_id" name="bed_id">
                    <option value="">No bed yet</option>
                    {beds.data?.beds.map((x) => (
                      <option key={x.id} value={x.id}>
                        Room {x.room_number} â€“ Bed {x.bed_number}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="start_date">Start date</label>
                  <input
                    id="start_date"
                    name="start_date"
                    defaultValue={editing.start_date ?? ""}
                    type="date"
                  />
                </div>
              </div>
            )}
            <p id="form-err" className="error" role="alert">
              {error}
            </p>
            <div className="toolbar">
              <button className="btn" type="submit" disabled={busy}>
                Save
              </button>
              <button
                className="btn light"
                type="button"
                id="cancel"
                onClick={() => setEditing(null)}
              >
                Cancel
              </button>
            </div>
          </form>
        </Modal>
      )}

      {password && (
        <Modal id="pw-dlg" close={() => setPassword(null)}>
          <h3>Temporary password</h3>
          <p>
            Give this to <strong id="pw-user">{password.user}</strong> securely
            (in person or a trusted channel).{" "}
            <strong>It is shown only once</strong>; the resident must change it
            at first login.
          </p>
          <p role="status">{copyMessage}</p>
          <div className="pw-box" id="pw-val">
            {password.value}
          </div>
          <div className="toolbar" style={{ marginTop: "1rem" }}>
            <button className="btn" id="copy" onClick={copy}>
              Copy
            </button>
            <button
              className="btn light"
              id="pw-close"
              onClick={() => setPassword(null)}
            >
              Done
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
