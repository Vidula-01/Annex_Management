import { useState } from "react";
import { BedMap, PeoplePicker } from "./Portal";
import { useLocation, useNavigate } from "react-router-dom";
import { Sidebar, Feedback, Cells } from "./Shared";
import { request, useActions, useData } from "./api";

export default function Rooms() {
  const { pathname, search } = useLocation(),
    navigate = useNavigate();
  const stays = pathname.includes("/stays");
  const selected = new URLSearchParams(search).get("bed") || "";
  const history = useData(stays ? "allocations?status=ended" : null);
  const { notice, run, submit } = useActions();
  const rooms = useData("rooms"),
    beds = useData("beds"),
    allocations = useData("allocations?status=active");

  function refresh() {
    rooms.reload();
    beds.reload();
    allocations.reload();
    history.reload();
    if (selected) navigate("/admin/stays", { replace: true });
  }
  function remove(type, id, message) {
    if (confirm(message))
      run(() => request(type + "/" + id, "DELETE"), "Deleted", refresh);
  }
  const [editing, edit] = useState(null);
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
                PROPERTY MANAGEMENT
              </span>
              <strong>{stays ? "Check-in & check-out" : "Rooms & beds"}</strong>
            </div>
          </div>
          <div className="content">
            <Feedback
              notice={notice}
              errors={[
                rooms.error,
                beds.error,
                allocations.error,
                history.error,
              ]}
            />
            <BedMap
              rooms={rooms.data?.rooms}
              beds={beds.data?.beds}
              onChoose={(id) => {
                navigate("/admin/stays?bed=" + id);
                setTimeout(
                  () =>
                    document
                      .getElementById("allocation-form")
                      ?.scrollIntoView({ block: "center" }),
                  220,
                );
              }}
            />
            {!stays ? (
              <>
                <section className="card">
                  <h2>{editing ? "Edit room" : "Add room"}</h2>
                  <form
                    id="room-form"
                    key={editing?.id || 0}
                    onSubmit={
                      editing
                        ? submit(
                            "rooms/" + editing.id,
                            "Room updated",
                            () => {
                              edit(null);
                              refresh();
                            },
                            "PUT",
                          )
                        : submit("rooms", "Room created", refresh)
                    }
                    className="row2"
                  >
                    <div>
                      <label>Room number</label>
                      <input
                        name="room_number"
                        defaultValue={editing?.room_number ?? ""}
                        required
                        maxLength="20"
                      />
                    </div>
                    <div>
                      <label>Monthly rent (LKR)</label>
                      <input
                        name="monthly_rent"
                        defaultValue={editing?.monthly_rent ?? ""}
                        type="number"
                        min="0"
                        step="0.01"
                        required
                      />
                    </div>
                    <div>
                      <label>Bed capacity</label>
                      <input
                        name="capacity"
                        defaultValue={editing?.capacity ?? ""}
                        type="number"
                        min="1"
                        max="50"
                        required
                      />
                    </div>
                    <div>
                      <label>Facilities</label>
                      <input
                        name="facilities"
                        defaultValue={editing?.facilities ?? ""}
                      />
                    </div>
                    <div>
                      <label>Description</label>
                      <textarea
                        name="description"
                        defaultValue={editing?.description ?? ""}
                      ></textarea>
                    </div>
                    <div>
                      <button className="btn">
                        {editing ? "Save changes" : "Create room"}
                      </button>
                      {editing && (
                        <button
                          type="button"
                          className="btn light"
                          onClick={() => edit(null)}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </form>
                </section>
                <section className="card">
                  <h2>Rooms</h2>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Room</th>
                          <th>Rent</th>
                          <th>Capacity</th>
                          <th>Beds</th>
                          <th>Available</th>
                          <th>Status</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody id="rooms">
                        {rooms.data?.rooms.map((x) => (
                          <tr key={x.id}>
                            <Cells
                              row={x}
                              fields="room_number monthly_rent capacity bed_count available_beds status"
                            />
                            <td>
                              <button
                                className="btn small"
                                onClick={() => {
                                  edit(x);
                                  document
                                    .getElementById("room-form")
                                    .scrollIntoView({ block: "center" });
                                }}
                              >
                                Edit
                              </button>{" "}
                              <button
                                className="btn small danger"
                                onClick={() =>
                                  remove(
                                    "rooms",
                                    x.id,
                                    "Delete room? It must have no beds.",
                                  )
                                }
                              >
                                Delete
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
                <section className="card">
                  <h2>Add bed</h2>
                  <form
                    id="bed-form"
                    onSubmit={submit("beds", "Bed created", refresh)}
                    className="row2"
                  >
                    <div>
                      <label>Room</label>
                      <select name="room_id" id="bed-room" required>
                        <option value="">Selectâ€¦</option>
                        {rooms.data?.rooms.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.room_number}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label>Bed number</label>
                      <input name="bed_number" required maxLength="20" />
                    </div>
                    <div>
                      <button className="btn">Add bed</button>
                    </div>
                  </form>
                </section>
                <section className="card">
                  <h2>Beds</h2>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Room</th>
                          <th>Bed</th>
                          <th>Status</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody id="beds">
                        {beds.data?.beds.map((x) => (
                          <tr key={x.id}>
                            <Cells
                              row={x}
                              fields="room_number bed_number status"
                            />
                            <td>
                              <button
                                className="btn small"
                                disabled={x.status === "occupied"}
                                onClick={() =>
                                  run(
                                    () =>
                                      request("beds/" + x.id, "PUT", {
                                        status:
                                          x.status === "maintenance"
                                            ? "available"
                                            : "maintenance",
                                      }),
                                    "Bed updated",
                                    refresh,
                                  )
                                }
                              >
                                {x.status === "maintenance"
                                  ? "Mark available"
                                  : "Maintenance"}
                              </button>{" "}
                              <button
                                className="btn small danger"
                                onClick={() =>
                                  remove("beds", x.id, "Delete this bed?")
                                }
                              >
                                Delete
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            ) : (
              <>
                <section className="card">
                  <h2>Check in a resident</h2>
                  <form
                    id="allocation-form"
                    onSubmit={submit("allocations", "Bed allocated", refresh)}
                    className="row2"
                  >
                    <div>
                      <PeoplePicker checkIn />
                    </div>
                    <div>
                      <label>Available bed</label>
                      <select
                        key={selected + String(!!beds.data)}
                        defaultValue={selected}
                        name="bed_id"
                        id="available-bed"
                        required
                      >
                        <option value="">Selectâ€¦</option>
                        {beds.data?.beds
                          .filter((x) => x.status === "available")
                          .map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.room_number} / {x.bed_number}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div>
                      <label>Start date</label>
                      <input name="start_date" type="date" />
                    </div>
                    <div>
                      <button className="btn">Check in</button>
                    </div>
                  </form>
                </section>
                <section className="card">
                  <h2>Current allocations</h2>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Resident</th>
                          <th>Room</th>
                          <th>Bed</th>
                          <th>Start date</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody id="allocations">
                        {allocations.data?.allocations.map((x) => (
                          <tr key={x.id}>
                            <Cells
                              row={x}
                              fields="full_name room_number bed_number start_date"
                            />
                            <td>
                              <button
                                className="btn small danger"
                                onClick={() =>
                                  confirm(
                                    "Check out this resident and release the bed?",
                                  ) &&
                                  run(
                                    () =>
                                      request(
                                        "allocations/" + x.id + "/end",
                                        "PATCH",
                                        {},
                                      ),
                                    "Allocation ended",
                                    refresh,
                                  )
                                }
                              >
                                Check out
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
                <section className="card">
                  <h2>Stay history</h2>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Resident</th>
                          <th>Room</th>
                          <th>Bed</th>
                          <th>Check-in</th>
                          <th>Check-out</th>
                        </tr>
                      </thead>
                      <tbody>
                        {history.data?.allocations.map((x) => (
                          <tr key={x.id}>
                            <Cells
                              row={x}
                              fields="full_name room_number bed_number start_date end_date"
                            />
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            )}
          </div>
        </main>
      </div>
    </>
  );
}
