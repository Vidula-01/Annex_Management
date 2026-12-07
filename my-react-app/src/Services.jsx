import { useLocation } from "react-router-dom";
import { Sidebar, Feedback, Cells } from "./Shared";
import { request, useActions, useData } from "./api";

export default function Services() {
  const tab = useLocation().pathname.split("/")[2];
  const all = tab === "services";
  const { notice, run, submit } = useActions();
  const payments = useData(all || tab === "payments" ? "payments" : null),
    complaints = useData(all || tab === "complaints" ? "complaints" : null),
    notices = useData(all || tab === "notices" ? "notices" : null),
    requests = useData(
      all || tab === "requests" ? "room-change-requests" : null,
    ),
    rooms = useData(
      all || tab === "requests" ? "resident/available-rooms" : null,
    );

  return (
    <>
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
                YOUR ANNEX SERVICES
              </span>
              <strong style={{ textTransform: "capitalize" }}>
                {all
                  ? "All services"
                  : tab === "requests"
                    ? "Room changes"
                    : tab}
              </strong>
            </div>
          </div>
          <div className="content">
            <Feedback
              notice={notice}
              errors={[
                payments.error,
                complaints.error,
                notices.error,
                requests.error,
                rooms.error,
              ]}
            />
            {(all || tab === "payments") && (
              <section className="card">
                <h2>My payments</h2>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Amount</th>
                        <th>Method</th>
                        <th>Status</th>
                        <th>Description</th>
                      </tr>
                    </thead>
                    <tbody id="payments">
                      {payments.data?.payments.map((x) => (
                        <tr key={x.id}>
                          <Cells
                            row={x}
                            fields="payment_date amount payment_method status description"
                          />
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            {(all || tab === "complaints") && (
              <section className="card">
                <h2>Submit a complaint</h2>
                <form
                  id="complaint-form"
                  onSubmit={submit(
                    "complaints",
                    "Complaint submitted",
                    complaints.reload,
                  )}
                >
                  <label>Subject *</label>
                  <input name="subject" required maxLength="150" />
                  <label>Description *</label>
                  <textarea
                    name="description"
                    rows="4"
                    required
                    minLength="5"
                  ></textarea>
                  <button className="btn">Submit complaint</button>
                </form>
                <h3>My complaints</h3>
                <div id="complaints">
                  {complaints.data?.complaints.map((x) => (
                    <div className="card" key={x.id}>
                      <strong>
                        {x.subject} Â· {x.status}
                      </strong>
                      <p>{x.description}</p>
                      <p className="hint">
                        Admin response:{" "}
                        {x.admin_response || "Not yet responded"}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}
            {(all || tab === "requests") && (
              <section className="card">
                <h2>Request a room change</h2>
                <form
                  id="change-form"
                  onSubmit={submit(
                    "room-change-requests",
                    "Room change request submitted",
                    requests.reload,
                  )}
                >
                  <label>Requested room *</label>
                  <select name="requested_room_id" id="rooms" required>
                    <option value="">Select a room</option>
                    {rooms.data?.rooms.map((x) => (
                      <option key={x.id} value={x.id}>
                        Room {x.room_number} Â· rent {x.monthly_rent}
                      </option>
                    ))}
                  </select>
                  <label>Reason *</label>
                  <textarea name="reason" required minLength="5"></textarea>
                  <button className="btn">Submit request</button>
                </form>
                <h3>My requests</h3>
                <div id="requests">
                  {requests.data?.requests.map((x) => (
                    <p className="card" key={x.id}>
                      Room {x.requested_room} Â· {x.status} â€” {x.reason}{" "}
                      {x.status === "pending" && (
                        <button
                          className="btn small danger"
                          onClick={() =>
                            run(
                              () =>
                                request(
                                  "room-change-requests/" + x.id + "/cancel",
                                  "PATCH",
                                  {},
                                ),
                              "Request cancelled",
                              requests.reload,
                            )
                          }
                        >
                          Cancel request
                        </button>
                      )}
                    </p>
                  ))}
                </div>
              </section>
            )}
            {(all || tab === "notices") && (
              <section className="card">
                <h2>Annex notices</h2>
                <div id="notices">
                  {notices.data?.notices.map((x) => (
                    <article className="card" key={x.id}>
                      <h3>{x.title}</h3>
                      <p>{x.content}</p>
                      <small className="hint">{x.published_at}</small>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </div>
        </main>
      </div>
    </>
  );
}
