import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import FakeQR from "../components/FakeQR";
import {
  avatarColor, budgetText, categoryLabel, deadlineLabel, formatDate, initials, timeAgo,
} from "../utils";

const ORDER = { accepted: 0, pending: 1, rejected: 2 };
const DONE = ["paid", "received"];

function upiFor(student) {
  if (student.upiId) return student.upiId;
  const slug = (student.name || "").toLowerCase().replace(/[^a-z0-9]/g, "") || "student";
  return `${slug}@campusgigs`;
}

export default function ManageGig() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [gig, setGig] = useState(null);
  const [apps, setApps] = useState([]);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [reload, setReload] = useState(0);
  const [slotsInput, setSlotsInput] = useState("1");
  const [drafts, setDrafts] = useState({});
  const [reviewErrors, setReviewErrors] = useState({});
  const [payOpen, setPayOpen] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const g = await api.get(`/gigs/${id}`);
        const a = await api.get(`/gigs/${id}/apply`);
        if (cancelled) return;
        setGig(g.gig);
        setSlotsInput(String(g.gig.slots || 1));
        setApps(a.applications);
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [id, reload]);

  // Runs an action, shows the error (if any) and refreshes the page data.
  async function act(fn, successText = "") {
    setError("");
    setInfo("");
    setBusy(true);
    try {
      await fn();
      if (successText) setInfo(successText);
      setReload((n) => n + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!gig) {
    return (
      <div className="container">
        {error ? <p className="error">{error}</p> : <p className="muted">Loading…</p>}
      </div>
    );
  }

  const slots = gig.slots || 1;
  const accepted = apps.filter((a) => a.status === "accepted");
  const pendingCount = apps.filter((a) => a.status === "pending").length;
  const isPaidGig = gig.budgetType === "paid" && gig.budgetAmount > 0;
  const dueCount = isPaidGig ? accepted.filter((a) => !DONE.includes(a.paymentStatus)).length : 0;
  const sorted = [...apps].sort((a, b) => ORDER[a.status] - ORDER[b.status]);

  function getDraft(sid) {
    return drafts[sid] || { rating: 5, comment: "" };
  }
  function setDraft(sid, patch) {
    setDrafts((d) => ({ ...d, [sid]: { ...(d[sid] || { rating: 5, comment: "" }), ...patch } }));
  }

  function decide(app, status) {
    const lastSpot = accepted.length + 1 >= slots;
    if (status === "accepted" && lastSpot && pendingCount > 1) {
      const ok = window.confirm(
        `Accept ${app.student.name}? This fills the last spot, so the other pending applicants will be rejected.`
      );
      if (!ok) return;
    }
    act(() => api.patch(`/applications/${app._id}`, { status }));
  }

  function startWork() {
    const ok = window.confirm(
      `Close hiring and start work with ${accepted.length} student${accepted.length > 1 ? "s" : ""}? Pending applicants will be rejected.`
    );
    if (!ok) return;
    act(() => api.patch(`/gigs/${id}`, { status: "in-progress" }));
  }

  function completeGig() {
    if (!window.confirm("Mark this gig as completed?")) return;
    act(() => api.patch(`/gigs/${id}`, { status: "completed" }));
  }

  function updateSlots(e) {
    e.preventDefault();
    act(() => api.patch(`/gigs/${id}`, { slots: Number(slotsInput) }), "Spots updated.");
  }

  async function removeGig() {
    const text =
      gig.status === "completed"
        ? "Remove this gig from your history? Student ratings stay on their profiles."
        : "Delete this gig? Applicants will be notified.";
    if (!window.confirm(text)) return;
    setError("");
    try {
      await api.delete(`/gigs/${id}`);
      navigate("/dashboard");
    } catch (err) {
      setError(err.message);
    }
  }

  function submitReview(app) {
    const sid = app.student._id;
    const draft = getDraft(sid);
    setReviewErrors((r) => ({ ...r, [sid]: "" }));
    setBusy(true);
    api
      .post("/reviews", {
        gigId: id,
        studentId: sid,
        rating: draft.rating,
        comment: draft.comment,
      })
      .then(() => setReload((n) => n + 1))
      .catch((err) => setReviewErrors((r) => ({ ...r, [sid]: err.message })))
      .finally(() => setBusy(false));
  }

  function payNow(app) {
    act(async () => {
      await api.post(`/applications/${app._id}/pay`);
      setPayOpen(null);
    }, `Payment recorded for ${app.student.name}.`);
  }

  return (
    <div className="container narrow-lg">
      <Link to="/dashboard" className="muted small">← Back to dashboard</Link>

      <div className="card" style={{ marginTop: 10 }}>
        <div className="card-top">
          <span className={`cat cat-${gig.category}`}>{categoryLabel(gig.category)}</span>
          <span className={`status ${gig.status}`}>{gig.status}</span>
        </div>
        <h2 style={{ fontSize: "1.7rem", marginTop: 12 }}>{gig.title}</h2>
        <p className="desc">{gig.description}</p>

        <div className="info-row">
          <div>
            <span className="muted">Budget</span><br />
            <strong>{budgetText(gig)}{isPaidGig && slots > 1 ? " per student" : ""}</strong>
          </div>
          <div><span className="muted">Deadline</span><br /><strong>{formatDate(gig.deadline)}</strong></div>
          {gig.status === "open" && (
            <div><span className="muted">Time left</span><br /><strong>{deadlineLabel(gig.deadline)}</strong></div>
          )}
          <div><span className="muted">Students needed</span><br /><strong>{slots}</strong></div>
        </div>

        {gig.status === "open" && (
          <div className="spots-panel">
            <div className="spots-top">
              <strong>Spots filled: {accepted.length} of {slots}</strong>
              <span className="muted small">
                {pendingCount} applicant{pendingCount === 1 ? "" : "s"} waiting
              </span>
            </div>
            <div className="progress"><span style={{ width: `${Math.min(100, (accepted.length / slots) * 100)}%` }} /></div>
            <p className="muted small" style={{ margin: 0 }}>
              Accept applicants until the spots are full. The gig then moves to in progress automatically.
              You can also start earlier with the students you already accepted.
            </p>

            <form className="slot-form" onSubmit={updateSlots}>
              <label className="small" htmlFor="slots-input">Students needed</label>
              <input id="slots-input" type="number" min={Math.max(1, accepted.length)} max="20"
                step="1" value={slotsInput} onChange={(e) => setSlotsInput(e.target.value)} />
              <button className="btn btn-outline btn-sm" disabled={busy}>Update</button>
            </form>
          </div>
        )}

        <div className="actions">
          <Link to={`/gigs/${gig._id}`} className="btn btn-outline btn-sm">Public page</Link>
          {gig.status === "open" && accepted.length >= 1 && accepted.length < slots && (
            <button className="btn btn-purple btn-sm" onClick={startWork} disabled={busy}>
              Close hiring &amp; start work ({accepted.length})
            </button>
          )}
          {gig.status === "in-progress" && (
            <button className="btn btn-lime btn-sm" onClick={completeGig} disabled={busy}>
              Mark as completed
            </button>
          )}
          {gig.status === "open" && (
            <button className="btn btn-danger btn-sm" onClick={removeGig}>Delete gig</button>
          )}
          {gig.status === "completed" && (
            <button className="btn btn-danger btn-sm" onClick={removeGig} disabled={dueCount > 0}
              title={dueCount > 0 ? "Pay all hired students first" : "Remove from your history"}>
              Remove from history
            </button>
          )}
        </div>
        {gig.status === "completed" && dueCount > 0 && (
          <p className="muted small">Pay {dueCount} hired student{dueCount > 1 ? "s" : ""} to be able to remove this gig from your history.</p>
        )}
      </div>

      {error && <p className="error" style={{ marginTop: 12 }}>{error}</p>}
      {info && <p className="success" style={{ marginTop: 12 }}>{info}</p>}

      <h3 style={{ marginTop: 28 }}>Applicants ({apps.length})</h3>
      {apps.length === 0 ? (
        <div className="card empty"><p>No applications yet. Share the gig and check back soon.</p></div>
      ) : (
        <div className="list">
          {sorted.map((a) => {
            const sid = a.student._id;
            const draft = getDraft(sid);
            const showWrapUp = a.status === "accepted" && gig.status === "completed";
            const paid = DONE.includes(a.paymentStatus);

            return (
              <div key={a._id} className="card">
                <div className="applicant-top">
                  <Link to={`/students/${sid}`} className="person">
                    <span className="avatar" style={{ background: avatarColor(a.student.name) }}>
                      {initials(a.student.name)}
                    </span>
                    <span>
                      <strong>{a.student.name}</strong>
                      <div className="muted small">applied {timeAgo(a.createdAt)}</div>
                    </span>
                  </Link>
                  <span className={`status ${a.status}`}>{a.status}</span>
                </div>

                <p>{a.message}</p>
                {a.portfolioLink && (
                  <p><a href={a.portfolioLink} target="_blank" rel="noreferrer">View portfolio link ↗</a></p>
                )}
                {a.student.skills?.length > 0 && (
                  <div className="chips">
                    {a.student.skills.map((s) => <span key={s} className="chip">{s}</span>)}
                  </div>
                )}

                {a.status === "pending" && gig.status === "open" && (
                  <div className="actions">
                    <button className="btn btn-sm" onClick={() => decide(a, "accepted")} disabled={busy}>Accept</button>
                    <button className="btn btn-outline btn-sm" onClick={() => decide(a, "rejected")} disabled={busy}>Reject</button>
                  </div>
                )}

                {showWrapUp && (
                  <>
                    {/* ---------- Review ---------- */}
                    <div className="review-box">
                      {a.review ? (
                        <>
                          <h4>Your review</h4>
                          <div className="star-row">{"★".repeat(a.review.rating)}{"☆".repeat(5 - a.review.rating)}</div>
                          {a.review.comment && <p style={{ margin: "6px 0 0" }}>{a.review.comment}</p>}
                        </>
                      ) : (
                        <>
                          <h4>Rate {a.student.name}</h4>
                          <div className="stars">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <button type="button" key={n}
                                className={`star ${n <= draft.rating ? "on" : ""}`}
                                onClick={() => setDraft(sid, { rating: n })}
                                aria-label={`${n} star${n > 1 ? "s" : ""}`}>
                                ★
                              </button>
                            ))}
                          </div>
                          <textarea rows="2" maxLength={500} placeholder="How was the work?"
                            value={draft.comment}
                            onChange={(e) => setDraft(sid, { comment: e.target.value })} />
                          {reviewErrors[sid] && <p className="error">{reviewErrors[sid]}</p>}
                          <button type="button" className="btn btn-purple btn-sm" disabled={busy}
                            onClick={() => submitReview(a)}>
                            Submit review
                          </button>
                        </>
                      )}
                    </div>

                    {/* ---------- Payment (demo) ---------- */}
                    {isPaidGig && (
                      <div className="pay-block">
                        <div className="pay-line">
                          <strong>Payment: ₹{gig.budgetAmount}</strong>
                          <span className={`status ${a.paymentStatus === "received" ? "received" : paid ? "paid" : "unpaid"}`}>
                            {a.paymentStatus === "received" ? "confirmed" : paid ? "paid" : "unpaid"}
                          </span>
                          <span className="demo-tag">Demo</span>
                        </div>

                        {paid ? (
                          <p className="muted small" style={{ marginBottom: 0 }}>
                            Paid ₹{a.paidAmount || gig.budgetAmount} on {formatDate(a.paidAt)}
                            {a.paymentRef && <> · ref {a.paymentRef}</>}
                            {a.paymentStatus === "received"
                              ? " · the student confirmed it."
                              : " · waiting for the student to confirm."}
                          </p>
                        ) : payOpen === a._id ? (
                          <div className="pay-panel">
                            <div className="qr-box">
                              <FakeQR seed={`${a._id}-${gig.budgetAmount}`} />
                            </div>
                            <div className="pay-info">
                              <p className="muted small">Pay {a.student.name}</p>
                              <div className="pay-amount">₹{gig.budgetAmount}</div>
                              <p className="small">UPI ID: <strong>{upiFor(a.student)}</strong></p>
                              <p className="muted small">
                                This is a demo QR. Nothing is charged. Click the button below after
                                you finish the demo payment to record it.
                              </p>
                              <div className="actions">
                                <button className="btn btn-lime btn-sm" onClick={() => payNow(a)} disabled={busy}>
                                  {busy ? "Saving…" : `I've paid ₹${gig.budgetAmount}`}
                                </button>
                                <button className="btn btn-outline btn-sm" onClick={() => setPayOpen(null)}>
                                  Cancel
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="actions">
                            <button className="btn btn-sm" onClick={() => setPayOpen(a._id)}>
                              Pay ₹{gig.budgetAmount}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}