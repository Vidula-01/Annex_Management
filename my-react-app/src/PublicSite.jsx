import { useState, useRef, useEffect } from "react";
import {
  Link,
  NavLink,
  useLocation,
  useParams,
  useSearchParams,
  useNavigate,
} from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BedDouble,
  Menu,
  X,
  Search,
  UserRound,
  Wallet,
  ChevronDown,
  Check,
  MapPin,
  Phone,
  Mail,
  SlidersHorizontal,
  House,
  Images,
  MessageCircle,
  Wifi,
  Snowflake,
  Bath,
  Car,
  ShieldCheck,
  Sparkles,
  Scale,
  ExternalLink,
} from "lucide-react";
import { useData, request } from "./api";
import { applyBrand } from "./brand";
import { ThemeToggle } from "./ThemeToggle";

const links = {
  "/": "Home",
  "/rooms": "Rooms",
  "/facilities": "Facilities",
  "/gallery": "Gallery",
  "/about": "About",
  "/contact": "Contact",
};
const photos = [6, 5, 3, 2, 1, 7, 9, 8, 10].map((n) => "/photos/" + n + ".jpg");
const captions = [
  "Sunlit lounge",
  "Private bedroom",
  "Shared living space",
  "Garden bedroom",
  "Dining area",
  "Reading corner",
  "Open-plan lounge",
  "Library corner",
  "Living room",
];
const split = (s) =>
  (s || "")
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
const money = (n) => Number(n).toLocaleString("en-US");
const roomTypeLabel = (cap) =>
  +cap === 1 ? "Single room" : +cap === 2 ? "Double room" : `${cap}-bed shared`;

function amenityIcon(label) {
  const s = label.toLowerCase();
  if (/wi[ -]?fi|internet/.test(s)) return <Wifi size={13} />;
  if (/\bac\b|air.?cond|cool/.test(s)) return <Snowflake size={13} />;
  if (/bath|ensuite|attached|wash/.test(s)) return <Bath size={13} />;
  if (/park|bike|car/.test(s)) return <Car size={13} />;
  if (/cctv|secur|lock|guard/.test(s)) return <ShieldCheck size={13} />;
  return <Sparkles size={13} />;
}

function AmenityChips({ facilities, limit = 4 }) {
  const items = split(facilities);
  if (!items.length) return null;
  const visible = limit ? items.slice(0, limit) : items;
  const extra = items.length - visible.length;
  return (
    <div className="amenityList">
      {visible.map((item, i) => (
        <span className="amenityChip" key={i}>
          {amenityIcon(item)}
          {item}
        </span>
      ))}
      {extra > 0 && <span className="amenityChip">+{extra} more</span>}
    </div>
  );
}

function Brand({ name, logo }) {
  return (
    <Link className="wordmark" to="/">
      {logo?.startsWith("/assets/images/") ? (
        <img src={logo} alt="" />
      ) : (
        <svg
          width="38"
          height="40"
          viewBox="0 0 40 40"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
        >
          <path d="M3 35V16L19 4l17 12v19h-7V19l-10-7-9 7v16H3ZM17 35V22l5-4v17Z" />
        </svg>
      )}
      {name}
    </Link>
  );
}

function Header({ name, logo }) {
  const [open, set] = useState(false);
  return (
    <header className="siteNav">
      <div className="wrap">
        <Brand name={name} logo={logo} />
        <nav aria-label="Main navigation" className={open ? "expanded" : ""}>
          {Object.entries(links).map(([url, text]) => (
            <NavLink end key={url} to={url} onClick={() => set(false)}>
              {text}
            </NavLink>
          ))}
        </nav>
        <div style={{ display: "flex", alignItems: "center" }}>
          <ThemeToggle />
          <Link className="green loginLink" to="/login">
            <UserRound size={17} />
            Resident login
          </Link>
          <button
            className="hamb"
            aria-label="Toggle navigation"
            aria-expanded={open}
            onClick={() => set(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  );
}

function Finder({ initial }) {
  const navigate = useNavigate();
  function find(e) {
    e.preventDefault();
    const p = new URLSearchParams();
    for (const [key, value] of new FormData(e.currentTarget))
      if (value.trim()) p.set(key, value.trim());
    navigate("/rooms?" + p);
  }
  return (
    <form className="finder" onSubmit={find}>
      <label>
        <Search />
        <span>
          Room or amenity
          <input
            name="q"
            type="search"
            defaultValue={initial.get("q") || ""}
            placeholder="Room number, Wi-Fi, AC…"
          />
        </span>
      </label>
      <label>
        <BedDouble />
        <span>
          Room type
          <select name="type" defaultValue={initial.get("type") || ""}>
            <option value="">All room types</option>
            <option value="single">Single room</option>
            <option value="double">Double room</option>
            <option value="shared">3+ beds</option>
          </select>
        </span>
        <ChevronDown size={16} />
      </label>
      <label>
        <Wallet />
        <span>
          Monthly budget
          <select name="max" defaultValue={initial.get("max") || ""}>
            <option value="">Any budget</option>
            {[10000, 15000, 20000, 25000, 30000, 50000, 75000, 100000].map(
              (n) => (
                <option value={n} key={n}>
                  Up to Rs. {money(n)}
                </option>
              ),
            )}
          </select>
        </span>
        <ChevronDown size={16} />
      </label>
      <button className="green">
        <Search size={19} />
        Search rooms
      </button>
    </form>
  );
}

function Availability() {
  const { data } = useData("public/rooms");
  if (!data) return null;
  const rooms = data.rooms.filter((r) => Number(r.available_beds) > 0);
  const beds = rooms.reduce((n, r) => n + Number(r.available_beds), 0);
  if (!beds)
    return (
      <Link to="/contact" className="avail none">
        <i /> No beds free right now · ask about the next vacancy
      </Link>
    );
  const from = Math.min(...rooms.map((r) => Number(r.monthly_rent)));
  return (
    <Link to="/rooms" className="avail">
      <i />{" "}
      {`${beds} bed${beds === 1 ? "" : "s"} available now · from Rs.\u00a0${money(from)}\u00a0/\u00a0month`}
    </Link>
  );
}

// Call always; WhatsApp only when the number is in international format (+… or 00…), because wa.me needs the country code.
function QuickContact({ phone, name, path }) {
  const tel = (phone || "").replace(/[^\d+]/g, "");
  const hasPhone = tel.replace(/\D/g, "").length >= 7;
  const international = hasPhone && /^(\+|00)/.test(tel);
  const wa = international
    ? "https://wa.me/" +
      tel.replace(/^(\+|00)/, "").replace(/\D/g, "") +
      "?text=" +
      encodeURIComponent("Hello, I’d like to ask about rooms at " + name + ".")
    : null;
  if (!hasPhone && path === "/rooms") return null;
  return (
    <nav className="quick" aria-label="Quick actions">
      {wa && (
        <a
          className="wa"
          href={wa}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Chat on WhatsApp"
        >
          <MessageCircle />
          <span>WhatsApp</span>
        </a>
      )}
      {hasPhone && (
        <a href={"tel:" + tel} aria-label="Call management">
          <Phone />
          <span>Call</span>
        </a>
      )}
      {path !== "/rooms" && (
        <Link to="/rooms" aria-label="Explore rooms">
          <BedDouble />
          <span>Rooms</span>
        </Link>
      )}
    </nav>
  );
}

const HOUSE_RULES = [
  "Quiet hours respected after 10:30 PM so everyone can rest or study.",
  "Visitors welcome in common areas during daytime hours with sign-in.",
  "Monthly rent is billed transparently with online receipt records in your resident portal.",
  "Common kitchens, hallways, and washrooms are kept clean by everyone.",
];

const FAQS = [
  [
    "How do I arrange a viewing?",
    "Browse available rooms, open the room you like, and click Request a viewing — or call / WhatsApp management directly.",
  ],
  [
    "How do residents get their portal login?",
    "Once you check in, management creates your resident account and hands you a one-time temporary password to set your own.",
  ],
  [
    "Can I switch rooms later?",
    "Yes. Active residents can submit a room-change request directly from their portal whenever another bed is free.",
  ],
  [
    "What is included in the monthly rent?",
    "Check each room's amenities list and the Facilities page, and confirm utilities or deposit terms with management during your visit.",
  ],
];

function Home({ params }) {
  const [slide, set] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => set((s) => (s + 1) % 3), 6500);
    return () => clearInterval(t);
  }, []);
  return (
    <>
      <section className="hero">
        <img
          key={slide}
          className="heroPhoto"
          src={photos[slide]}
          alt={captions[slide]}
          fetchPriority="high"
        />
        <div className="wrap heroInner">
          <div>
            <div className="kicker">Annex living</div>
            <h1>
              Find your place
              <br />
              <em>to feel at home.</em>
            </h1>
            <p>
              Explore available rooms, compare monthly rent and
              <br className="wide" /> find a space that fits your routine.
            </p>
            <div>
              <Availability />
            </div>
            <Link to="/rooms" className="whiteLink">
              Explore rooms <ArrowUpRight size={19} />
            </Link>
          </div>
          <div className="switcher">
            <small>
              0{slide + 1} <i /> 03
            </small>
            <button
              aria-label="Previous photo"
              onClick={() => set((slide + 2) % 3)}
            >
              <ArrowLeft />
            </button>
            <button
              aria-label="Next photo"
              onClick={() => set((slide + 1) % 3)}
            >
              <ArrowRight />
            </button>
          </div>
        </div>
      </section>
      <div className="wrap floating">
        <Finder initial={params} />
      </div>
      <section className="wrap picks">
        <div className="kicker">A look inside</div>
        <div className="splitTitle">
          <h2>Explore the spaces</h2>
          <Link to="/gallery">
            View gallery <ArrowRight size={18} />
          </Link>
        </div>
        <div className="tiles">
          {[
            ["Bedrooms", 1, "/rooms"],
            ["Shared spaces", 2, "/gallery"],
            ["Everyday facilities", 4, "/facilities"],
          ].map(([title, n, url]) => (
            <Link key={title} to={url}>
              <img src={photos[n]} alt={captions[n]} loading="lazy" />
              <span>
                {title}
                <ArrowUpRight />
              </span>
            </Link>
          ))}
        </div>
        <small>
          Illustrative interiors. Contact management to arrange a viewing.
        </small>
      </section>
      <section className="wrap trustBand" aria-label="House rules and FAQ">
        <div className="rulesCard">
          <div className="kicker">Living together</div>
          <h2 style={{ fontSize: "clamp(32px, 3vw, 44px)", margin: "12px 0" }}>
            House guidelines
          </h2>
          <ul>
            {HOUSE_RULES.map((rule, i) => (
              <li key={i}>
                <Check size={18} />
                <span>{rule}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div className="kicker">Common questions</div>
          <h2 style={{ fontSize: "clamp(32px, 3vw, 44px)", margin: "12px 0 18px" }}>
            Frequently asked
          </h2>
          <div className="faqList">
            {FAQS.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

function normalize(s) {
  return String(s ?? "")
    .toLowerCase()
    .replace(/wi[ ‑-]?fi/g, "wifi")
    .replace(/air[ -]?condition(?:ed|ing)?|a\/c/g, "ac")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
const roomFiles = import.meta.glob("./roomPhotos/*.{jpg,png,webp,jpeg}", {
  eager: true,
  query: "?url",
  import: "default",
});
const photoByRoom = new Map(
  Object.entries(roomFiles).map(([key, url]) => [
    key.split("/").pop().split(".").slice(0, -1).join(".").toLowerCase(),
    url,
  ]),
);

function RoomPhoto({ room }) {
  const url = photoByRoom.get(String(room.room_number).toLowerCase());
  return (
    <div className="roomPic">
      <img
        loading="lazy"
        src={url || (+room.capacity === 1 ? photos[1] : photos[3])}
        alt={url ? "Room " + room.room_number : "Illustrative bedroom"}
      />
      {!url && <small>Sample photo</small>}
    </div>
  );
}

function RoomResults({ params }) {
  const { data, error, reload } = useData("public/rooms");
  const [sort, setSort] = useState("");
  const [compareIds, setCompareIds] = useState([]);
  const compareDialog = useRef(null);

  const query = normalize(params.get("q")).replace(/^room /, "");
  const type = params.get("type"),
    max = Number(params.get("max"));
  const rooms = (data?.rooms || [])
    .filter((r) => {
      const words = normalize(
        [r.room_number, r.description, r.facilities].join(" "),
      ).split(" ");
      const number = normalize(r.room_number);
      const fits =
        !type ||
        (type === "shared"
          ? +r.capacity >= 3
          : +r.capacity === (type === "single" ? 1 : 2));
      return (
        fits &&
        (!max || +r.monthly_rent <= max) &&
        +r.available_beds > 0 &&
        (!query ||
          number === query ||
          query
            .split(" ")
            .every((t) =>
              /^\d+$/.test(t)
                ? number === t
                : words.some((w) => (t.length < 3 ? w === t : w.startsWith(t))),
            ))
      );
    })
    .sort((a, b) =>
      sort
        ? (a.monthly_rent - b.monthly_rent) * (sort === "asc" ? 1 : -1)
        : Number(normalize(b.room_number) === query) -
            Number(normalize(a.room_number) === query) ||
          String(a.room_number).localeCompare(
            String(b.room_number),
            undefined,
            { numeric: true },
          ),
    );

  function toggleCompare(id) {
    setCompareIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length >= 3
          ? prev
          : [...prev, id],
    );
  }
  const compared = (data?.rooms || []).filter((r) => compareIds.includes(r.id));

  return (
    <>
      <Finder key={params.toString()} initial={params} />
      <div className="resultHead">
        <strong aria-live="polite">
          {data
            ? rooms.length + " available room" + (rooms.length === 1 ? "" : "s")
            : error
              ? "Rooms unavailable"
              : "Checking availability…"}
        </strong>
        <Link to="/rooms" onClick={() => setSort("")}>
          Clear filters
        </Link>
        <label>
          <SlidersHorizontal size={16} />
          <select
            aria-label="Sort rooms"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="">Best match</option>
            <option value="asc">Lowest rent</option>
            <option value="desc">Highest rent</option>
          </select>
        </label>
      </div>
      {error ? (
        <div className="emptyBox">
          We couldn't load availability.{" "}
          <button onClick={reload}>Try again</button>
        </div>
      ) : data && !rooms.length ? (
        <div className="emptyBox">
          <BedDouble />
          <h3>
            {params.size
              ? "No rooms match these filters"
              : "No beds are currently listed"}
          </h3>
          <Link to={params.size ? "/rooms" : "/contact"}>
            {params.size ? "Show all rooms" : "Ask about upcoming availability"}{" "}
            →
          </Link>
        </div>
      ) : null}
      <div className="roomGrid" id="room-list">
        {rooms.map((r) => {
          const free = Number(r.available_beds);
          const picked = compareIds.includes(r.id);
          return (
            <article key={r.id}>
              <Link to={`/rooms/${r.id}`} aria-label={`View Room ${r.room_number}`}>
                <RoomPhoto room={r} />
              </Link>
              <div>
                <div className="roomCardTop">
                  <span className={"availability" + (free === 1 ? " scarce" : "")}>
                    {free === 1
                      ? "Only 1 bed left"
                      : `${free} free / ${r.capacity} beds`}
                  </span>
                  <button
                    type="button"
                    className={"compareBtn" + (picked ? " selected" : "")}
                    onClick={() => toggleCompare(r.id)}
                    disabled={!picked && compareIds.length >= 3}
                    title={
                      picked
                        ? "Remove from comparison"
                        : "Compare up to 3 rooms"
                    }
                  >
                    <Scale size={13} />
                    {picked ? "Selected" : "Compare"}
                  </button>
                </div>
                <h3>
                  <Link to={`/rooms/${r.id}`}>Room {r.room_number}</Link>
                </h3>
                {r.description && <p>{r.description}</p>}
                <AmenityChips facilities={r.facilities} limit={4} />
                <div className="roomPrice">
                  Rs. {money(r.monthly_rent)} <span>/ month</span>
                </div>
                <div className="roomCardActions">
                  <Link to={`/rooms/${r.id}`}>
                    View details <ArrowRight size={16} />
                  </Link>
                  <Link to={"/contact?room=" + encodeURIComponent(r.room_number)}>
                    Request viewing
                  </Link>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {compared.length > 0 && (
        <div className="compareBar" role="region" aria-label="Room comparison">
          <div>
            <strong>
              Comparing {compared.length} room{compared.length === 1 ? "" : "s"}:
            </strong>
            <span>{compared.map((r) => "Room " + r.room_number).join(" · ")}</span>
          </div>
          <div>
            <button
              type="button"
              className="compareBtn"
              onClick={() => setCompareIds([])}
            >
              Clear
            </button>
            <button
              type="button"
              className="green"
              style={{ padding: "10px 18px" }}
              disabled={compared.length < 2}
              onClick={() => compareDialog.current?.showModal()}
            >
              <Scale size={16} />
              Compare side by side
            </button>
          </div>
        </div>
      )}

      <dialog ref={compareDialog} className="compareModal" aria-label="Compare rooms">
        <div className="compareModalHead">
          <h3>Room comparison</h3>
          <button
            type="button"
            className="compareBtn"
            onClick={() => compareDialog.current?.close()}
            aria-label="Close comparison"
          >
            <X size={16} /> Close
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Detail</th>
                {compared.map((r) => (
                  <th key={r.id}>Room {r.room_number}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Monthly rent</td>
                {compared.map((r) => (
                  <td key={r.id}>
                    <strong>Rs. {money(r.monthly_rent)}</strong>
                  </td>
                ))}
              </tr>
              <tr>
                <td>Room type</td>
                {compared.map((r) => (
                  <td key={r.id}>{roomTypeLabel(r.capacity)}</td>
                ))}
              </tr>
              <tr>
                <td>Available beds</td>
                {compared.map((r) => (
                  <td key={r.id}>
                    {r.available_beds} / {r.capacity}
                  </td>
                ))}
              </tr>
              <tr>
                <td>Amenities</td>
                {compared.map((r) => (
                  <td key={r.id} style={{ whiteSpace: "normal" }}>
                    {r.facilities || "—"}
                  </td>
                ))}
              </tr>
              <tr>
                <td>Action</td>
                {compared.map((r) => (
                  <td key={r.id}>
                    <Link
                      to={"/contact?room=" + encodeURIComponent(r.room_number)}
                      onClick={() => compareDialog.current?.close()}
                    >
                      Request viewing →
                    </Link>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </dialog>
    </>
  );
}

function RoomDetail({ id, settings }) {
  const { data, error } = useData(`public/rooms/${id}`);
  if (error) {
    return (
      <div className="emptyBox">
        <BedDouble />
        <h3>{error}</h3>
        <Link to="/rooms">← Back to available rooms</Link>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="page-skeleton">
        <div className="skel-line lg" />
        <div className="skel-line" />
        <div className="skel-grid">
          <div className="stat-skeleton" />
          <div className="stat-skeleton" />
        </div>
      </div>
    );
  }
  const r = data.room;
  const free = Number(r.available_beds);
  const lat = settings.map_lat != null ? Number(settings.map_lat) : null;
  const lng = settings.map_lng != null ? Number(settings.map_lng) : null;
  const hasMap = Number.isFinite(lat) && Number.isFinite(lng);
  const delta = 0.008;
  const bbox = hasMap
    ? `${lng - delta},${lat - delta},${lng + delta},${lat + delta}`
    : "";

  return (
    <>
      <Link to="/rooms" className="backLink">
        <ArrowLeft size={16} /> Back to available rooms
      </Link>
      <div className="roomDetailGrid">
        <div className="roomDetailPhoto">
          <RoomPhoto room={r} />
        </div>
        <div className="roomDetailCard">
          <span className={"availability" + (free === 1 ? " scarce" : "")}>
            {free === 1
              ? "Only 1 bed left"
              : `${free} of ${r.capacity} beds available`}
          </span>
          <h2 style={{ fontSize: "clamp(38px, 4vw, 56px)", margin: "12px 0" }}>
            Room {r.room_number}
          </h2>
          <div className="roomSpecs">
            <div>
              <small>Monthly rent</small>
              <strong>Rs. {money(r.monthly_rent)}</strong>
            </div>
            <div>
              <small>Room type</small>
              <strong>{roomTypeLabel(r.capacity)}</strong>
            </div>
            <div>
              <small>Beds free</small>
              <strong>
                {free} / {r.capacity}
              </strong>
            </div>
          </div>
          {r.description && <p>{r.description}</p>}
          <AmenityChips facilities={r.facilities} limit={0} />
          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "20px" }}>
            <Link
              className="green"
              to={"/contact?room=" + encodeURIComponent(r.room_number)}
            >
              Request a viewing <ArrowRight size={18} />
            </Link>
          </div>
        </div>
      </div>

      {(hasMap || settings.address) && (
        <section className="mapSection" aria-label="Location">
          <div className="kicker">Location</div>
          <h2 style={{ fontSize: "clamp(30px, 3vw, 44px)", margin: "10px 0 14px" }}>
            Where you’ll be staying
          </h2>
          {settings.address && (
            <p style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <MapPin size={18} /> {settings.address}
            </p>
          )}
          {hasMap && (
            <>
              <iframe
                className="mapFrame"
                title="Annex location map"
                loading="lazy"
                src={`https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${lat},${lng}`}
              />
              <p style={{ marginTop: "10px" }}>
                <a
                  href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontWeight: 700 }}
                >
                  Open in OpenStreetMap <ExternalLink size={15} />
                </a>
              </p>
            </>
          )}
        </section>
      )}
    </>
  );
}

function Gallery({ settings }) {
  const custom = split(settings.gallery_images).filter((s) =>
    s.startsWith("/assets/images/"),
  );
  const items = custom.length ? custom : photos;
  const [index, set] = useState(0),
    dialog = useRef(null);
  function move(d) {
    set((i) => (i + d + items.length) % items.length);
  }
  return (
    <>
      {!custom.length && (
        <p>
          Illustrative interiors. Ask us about a viewing to see the current
          rooms.
        </p>
      )}
      <div className="gallery">
        {items.map((url, i) => (
          <button
            key={url + i}
            onClick={() => {
              set(i);
              dialog.current.showModal();
            }}
          >
            <img
              loading="lazy"
              src={url}
              alt={custom.length ? "Property photo " + (i + 1) : captions[i]}
            />
            <Images />
          </button>
        ))}
      </div>
      <dialog
        ref={dialog}
        className="viewer"
        aria-label="Gallery viewer"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") move(1);
          if (e.key === "ArrowLeft") move(-1);
        }}
      >
        <img src={items[index]} alt={"Photo " + (index + 1)} />
        <div>
          <button aria-label="Previous image" onClick={() => move(-1)}>
            <ArrowLeft />
          </button>
          {index + 1} / {items.length}
          <button aria-label="Next image" onClick={() => move(1)}>
            <ArrowRight />
          </button>
          <button
            aria-label="Close gallery"
            onClick={() => dialog.current.close()}
          >
            <X />
          </button>
        </div>
      </dialog>
    </>
  );
}

function Contact({ settings: s, params }) {
  const [msg, set] = useState(""),
    [busy, wait] = useState(false);
  async function send(e) {
    e.preventDefault();
    const f = e.currentTarget;
    wait(true);
    set("");
    try {
      await request("contact", "POST", Object.fromEntries(new FormData(f)));
      f.reset();
      set("Your message has been sent.");
    } catch (err) {
      set(err.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="twoCol">
      <div>
        <p>
          Ask about a room, arrange a viewing or send a question to management.
        </p>
        {s.address && (
          <p>
            <MapPin /> {s.address}
          </p>
        )}
        {s.contact_phone && (
          <p>
            <Phone /> {s.contact_phone}
          </p>
        )}
        {s.contact_email && (
          <p>
            <Mail /> {s.contact_email}
          </p>
        )}
        <img src={photos[5]} alt="Sunlit reading corner" loading="lazy" />
      </div>
      <form id="contact-form" onSubmit={send}>
        <input
          className="hp"
          name="website"
          tabIndex="-1"
          autoComplete="off"
          aria-hidden="true"
        />
        <label>
          Your name
          <input required name="name" maxLength="120" autoComplete="name" />
        </label>
        <label>
          Email address
          <input required type="email" name="email" autoComplete="email" />
        </label>
        <label>
          Message
          <textarea
            required
            name="message"
            rows="5"
            minLength="5"
            maxLength="5000"
            defaultValue={
              params.get("room")
                ? "I would like to arrange a viewing of Room " +
                  params.get("room") +
                  "."
                : ""
            }
          />
        </label>
        <button className="green" disabled={busy}>
          {busy ? "Sending…" : "Send message"}
          <ArrowRight />
        </button>
        <p role="status">{msg}</p>
      </form>
    </div>
  );
}

export default function PublicSite() {
  const { pathname } = useLocation(),
    { id: roomId } = useParams(),
    [params] = useSearchParams(),
    { data } = useData("website-settings");
  const s = data?.settings || {},
    name = s.annex_name || "Annex Living",
    path = pathname.replace(/\/$/, "") || "/";

  useEffect(() => {
    applyBrand(data?.settings);
  }, [data?.settings]);

  useEffect(() => {
    const label = roomId ? "Room details" : links[path] || "Annex";
    document.title = label + " · " + name;
  }, [path, roomId, name]);

  return (
    <div className="estate">
      <Header name={name} logo={s.logo_path} />
      <main>
        {path === "/" ? (
          <Home params={params} />
        ) : roomId ? (
          <section className="wrap inner">
            <RoomDetail id={roomId} settings={s} />
          </section>
        ) : (
          <section className="wrap inner">
            <div className="kicker">{name}</div>
            <h1>
              {
                {
                  "/rooms": "Available rooms",
                  "/facilities": "Facilities",
                  "/gallery": "Photo gallery",
                  "/contact": "Get in touch",
                  "/about": "About our annex",
                }[path]
              }
            </h1>
            {path === "/rooms" ? (
              <RoomResults params={params} />
            ) : path === "/contact" ? (
              <Contact settings={s} params={params} />
            ) : path === "/gallery" ? (
              <Gallery settings={s} />
            ) : (
              <div className="twoCol">
                <img
                  src={path === "/about" ? photos[2] : photos[4]}
                  alt="Illustrative shared space"
                  loading="lazy"
                />
                <div>
                  <House />
                  <h2>{path === "/about" ? name : "What’s included"}</h2>
                  {path === "/about" ? (
                    <p>
                      {s.about_text ||
                        "Compare rooms, check which beds are free and contact our team to arrange a visit. Once you move in, your resident account brings your room details, rent history and maintenance requests together."}
                    </p>
                  ) : (
                    <ul>
                      {(split(s.facilities).length
                        ? split(s.facilities)
                        : [
                            "Check each room listing for its facilities.",
                            "Contact management to confirm what is included in the rent.",
                          ]
                      ).map((v, i) => (
                        <li key={i}>
                          <Check />
                          {v}
                        </li>
                      ))}
                    </ul>
                  )}
                  <Link className="green" to="/rooms">
                    Find a room <ArrowRight />
                  </Link>
                </div>
              </div>
            )}
          </section>
        )}
      </main>
      <footer>
        <div className="wrap">
          <Brand name={name} logo={s.logo_path} />
          <Link to="/contact">Contact management</Link>
          <Link to="/login">Resident portal ↗</Link>
        </div>
      </footer>
      <QuickContact phone={s.contact_phone} name={name} path={path} />
    </div>
  );
}
