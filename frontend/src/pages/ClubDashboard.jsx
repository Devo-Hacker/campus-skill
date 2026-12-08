import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { budgetText, categoryLabel, deadlineLabel, formatDate } from "../utils";

function dueCount(g) {
  if (g.budgetType !== "paid" || !(g.budgetAmount > 0)) return 0;
  return Math.max(0, g.acceptedCount - g.paidCount);
}
function reviewDue(g) {
  return Math.max(0, g.acceptedCount - g.reviewsCount);
}

export default function ClubDashboard() {
  const [gigs, setGigs] = useState([]);
  const [tab, setTab] = useState("active");
  const [search, setSearch] = useState("");
  const [onlyAction, setOnlyAction] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .get("/me/gigs")
      .then((d) => !cancelled && setGigs(d.gigs))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [reload]);

  async function removeOpen(g) {
    if (!window.confirm(`Delete "${g.title}"? Applicants will be notified.`)) return;
    setError("");
    setInfo("");
    try {
      await api.delete(`/gigs/${g._id}`);
      setReload((n) => n + 1);
    } catch (err) {
      setError(err.message);
    }
  }

  async function removeFromHistory(g) {
    const ok = window.confirm(
      `Remove "${g.title}" from your history? Student ratings stay on their profiles.`
    );
    if (!ok) return;
    setError("");
    setInfo("");
    try {
      await api.delete(`/gigs/${g._id}`);
      setReload((n) => n + 1);
    } catch (err) {
      setError(err.message);
    }
  }

  async function clearHistory(count) {
    const ok = window.confirm(
      `Remove all ${count} gigs from your history? Student ratings stay. Gigs with a student still to be paid are kept.`
    );
    if (!ok) return;
    setError("");
    setInfo("");
    try {
      const res = await api.delete("/me/history");
      setInfo(
        `Removed ${res.removed} gig${res.removed === 1 ? "" : "s"}` +
          (res.kept > 0 ? `. Kept ${res.kept} with payment still due.` : ".")
      );
      setReload((n) => n + 1);
    } catch (err) {
      setError(err.message);
    }
  }

  const active = gigs.filter((g) => g.status === "open" || g.status === "in-progress");
  const history = gigs
    .filter((g) => g.status === "completed")
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));

  const openCount = gigs.filter((g) => g.status === "open").length;
  const progressCount = gigs.filter((g) => g.status === "in-progress").length;
  const waiting = gigs
    .filter((g) => g.status === "open")
    .reduce((n, g) => n + (g.pendingCount || 0), 0);
  const totalPaid = gigs.reduce((n, g) => n + (g.amountPaid || 0), 0);

  const q = search.trim().toLowerCase();
  const shownHistory = history.filter((g) => {
    if (onlyAction && dueCount(g) === 0 && reviewDue(g) === 0) return false;
    if (!q) return true;
    return (
      g.title.toLowerCase().includes(q) ||
      g.hired.some((h) => h.name.toLowerCase().includes(q))
    );
  });
  const needsAction = history.filter((g) => dueCount(g) > 0 || reviewDue(g) > 0).length;

  return (
    <>
      <div className="tiles">
        <div className="tile t1"><strong>{openCount}</strong><span>Open gigs</span></div>
        <div className="tile t2"><strong>{progressCount}</strong><span>In progress</span></div>
        <div className="tile t3"><strong>{history.length}</strong><span>Completed</span></div>
        <div className="tile t4"><strong>{waiting}</strong><span>Applicants waiting</span></div>
        <div className="tile t1"><strong>₹{totalPaid}</strong><span>Paid out (demo)</span></div>
      </div>

      <div className="tabs">
        <button className={`tab ${tab === "active" ? "active" : ""}`} onClick={() => setTab("active")}>
          Active ({active.length})
        </button>
        <button className={`tab ${tab === "history" ? "active" : ""}`} onClick={() => setTab("history")}>
          History ({history.length}){needsAction > 0 && ` · ${needsAction} to do`}
        </button>
      </div>

      {error && <p className="error">{error}</p>}
      {info && <p className="success">{info}</p>}

      {loading ? (
        <p className="muted">Loading…</p>
      ) : tab === "active" ? (
        active.length === 0 ? (
          <div className="card empty">
            <p>{gigs.length === 0 ? "You haven't posted any gigs yet." : "No active gigs. Post a new one or check your history."}</p>
            <Link to="/post-gig" className="btn btn-sm">Post a gig</Link>
          </div>
        ) : (
          <div className="list">
            {active.map((g) => (
              <div key={g._id} className="card">
                <div className="applicant-top">
                  <div>
                    <Link to={`/manage/${g._id}`}><strong>{g.title}</strong></Link>
                    <div className="muted small">
                      {categoryLabel(g.category)} · {budgetText(g)}
                      {g.budgetType === "paid" && g.slots > 1 && " each"}
                      {g.status === "open" && ` · ${deadlineLabel(g.deadline)}`}
                    </div>
                  </div>
                  <span className={`status ${g.status}`}>{g.status}</span>
                </div>

                <div className="chips">
                  <span className="chip">{g.acceptedCount} of {g.slots} hired</span>
                  <span className="chip">{g.applicantsCount} applicant{g.applicantsCount === 1 ? "" : "s"}</span>
                  {g.status === "open" && g.pendingCount > 0 && (
                    <span className="chip" style={{ background: "#fde68a" }}>{g.pendingCount} waiting</span>
                  )}
                </div>

                <div className="actions">
                  <Link to={`/manage/${g._id}`} className="btn btn-sm">Manage</Link>
                  <Link to={`/gigs/${g._id}`} className="btn btn-outline btn-sm">Public page</Link>
                  {g.status === "open" && (
                    <button className="btn btn-danger btn-sm" onClick={() => removeOpen(g)}>Delete</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      ) : history.length === 0 ? (
        <div className="card empty"><p>Completed gigs will show up here.</p></div>
      ) : (
        <>
          <div className="history-bar">
            <input placeholder="Search by gig or student name" value={search}
              onChange={(e) => setSearch(e.target.value)} />
            <button className={`mini-chip ${onlyAction ? "active" : ""}`}
              onClick={() => setOnlyAction((v) => !v)}>
              Needs action ({needsAction})
            </button>
            <button className="btn btn-danger btn-sm" onClick={() => clearHistory(history.length)}>
              Clear history
            </button>
          </div>
          <p className="history-note">
            Removing a gig only clears it from this list. Student ratings and payment records are kept.
          </p>

          {shownHistory.length === 0 ? (
            <div className="card empty"><p>No completed gigs match.</p></div>
          ) : (
            <div className="list">
              {shownHistory.map((g) => {
                const due = dueCount(g);
                const needReview = reviewDue(g);
                return (
                  <div key={g._id} className="card">
                    <div className="applicant-top">
                      <div>
                        <Link to={`/manage/${g._id}`}><strong>{g.title}</strong></Link>
                        <div className="muted small">
                          Completed {formatDate(g.updatedAt)} · {categoryLabel(g.category)}
                        </div>
                      </div>
                      <span className="status completed">completed</span>
                    </div>

                    <p className="muted small" style={{ margin: "8px 0 0" }}>
                      {g.hired.length > 0
                        ? `Hired: ${g.hired.map((h) => h.name).join(", ")}`
                        : "No students were hired"}
                    </p>

                    <div className="chips">
                      <span className={`flag ${needReview === 0 ? "ok" : ""}`}>
                        {g.reviewsCount} of {g.acceptedCount} reviewed
                      </span>
                      {g.budgetType === "paid" && g.budgetAmount > 0 ? (
                        <span className={`flag ${due === 0 ? "ok" : "bad"}`}>
                          {due === 0 ? `₹${g.amountPaid} paid` : `${due} payment${due > 1 ? "s" : ""} due`}
                        </span>
                      ) : (
                        <span className="flag ok">{budgetText(g)}</span>
                      )}
                    </div>

                    <div className="actions">
                      <Link to={`/manage/${g._id}`} className="btn btn-sm">
                        {due > 0 ? "Pay now" : needReview > 0 ? "Review" : "Open"}
                      </Link>
                      <button className="btn btn-danger btn-sm" onClick={() => removeFromHistory(g)}
                        disabled={due > 0}
                        title={due > 0 ? "Pay all hired students first" : "Remove from history"}>
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </>
  );
}