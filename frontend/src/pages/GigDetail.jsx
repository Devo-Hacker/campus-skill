import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../context/AuthContext";
import { budgetText, categoryLabel, daysLeft, deadlineLabel, formatDate } from "../utils";

export default function GigDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ message: "", portfolioLink: "" });
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get(`/gigs/${id}`).then(setData).catch((err) => setError(err.message));
  }, [id]);

  async function handleApply(e) {
    e.preventDefault();
    setMsg({ type: "", text: "" });
    setBusy(true);
    try {
      const res = await api.post(`/gigs/${id}/apply`, form);
      setData((d) => ({
        ...d,
        applicantsCount: d.applicantsCount + 1,
        myApplication: { _id: res.application._id, status: "pending", paymentStatus: "unpaid" },
      }));
    } catch (err) {
      setMsg({ type: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function withdraw() {
    if (!window.confirm("Withdraw your application?")) return;
    try {
      await api.delete(`/applications/${data.myApplication._id}`);
      setData((d) => ({ ...d, applicantsCount: d.applicantsCount - 1, myApplication: null }));
      setMsg({ type: "", text: "" });
    } catch (err) {
      setMsg({ type: "error", text: err.message });
    }
  }

  async function confirmReceived() {
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      const res = await api.post(`/applications/${data.myApplication._id}/confirm`);
      setData((d) => ({
        ...d,
        myApplication: {
          ...d.myApplication,
          paymentStatus: res.application.paymentStatus,
          receivedAt: res.application.receivedAt,
        },
      }));
    } catch (err) {
      setMsg({ type: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  }

  if (error) return <div className="container"><p className="error">{error}</p></div>;
  if (!data) return <div className="container"><p className="muted">Loading…</p></div>;

  const { gig, applicantsCount, acceptedCount, hired, myApplication } = data;
  const slots = gig.slots || 1;
  const club = gig.postedBy?.clubName || gig.postedBy?.name;
  const isOwner = user && String(gig.postedBy?._id) === String(user.id);
  const expired = daysLeft(gig.deadline) < 0;
  const isPaidGig = gig.budgetType === "paid" && gig.budgetAmount > 0;
  const budgetLabel =
    isPaidGig && slots > 1 ? `${budgetText(gig)} per student` : budgetText(gig);

  // A plain function (called below), NOT a component, so the form
  // is not re-created on every keystroke and keeps its focus.
  function renderSideSection() {
    if (isOwner) {
      return (
        <>
          <p className="muted">This is your gig.</p>
          <Link to={`/manage/${gig._id}`} className="btn btn-purple" style={{ width: "100%" }}>
            Manage applicants
          </Link>
        </>
      );
    }
    if (!user) {
      return (
        <p>
          <Link to="/login">Log in</Link> as a student to apply, or{" "}
          <Link to="/register?role=student">create an account</Link>.
        </p>
      );
    }
    if (user.role !== "student") return <p className="muted">Only students can apply to gigs.</p>;

    if (myApplication) {
      const accepted = myApplication.status === "accepted";
      const showPayment = accepted && gig.status === "completed" && isPaidGig;
      const pay = myApplication.paymentStatus;
      return (
        <>
          <div
            className={`notice ${
              accepted ? "good" : myApplication.status === "rejected" ? "bad" : "warn"
            }`}
          >
            {myApplication.status === "pending" && "You applied. The club hasn't decided yet."}
            {accepted && "You were selected for this gig!"}
            {myApplication.status === "rejected" && "The club chose another applicant this time."}
          </div>

          {myApplication.status === "pending" && (
            <button className="btn btn-danger btn-sm" onClick={withdraw}>
              Withdraw application
            </button>
          )}

          {showPayment && (
            <div className="pay-block">
              <h4 style={{ margin: "0 0 6px" }}>Payment</h4>
              {pay === "received" ? (
                <p className="success">
                  ₹{myApplication.paidAmount || gig.budgetAmount} received and confirmed.
                </p>
              ) : pay === "paid" ? (
                <>
                  <p>
                    The club paid you ₹{myApplication.paidAmount || gig.budgetAmount}
                    {myApplication.paymentRef && <> (ref {myApplication.paymentRef})</>}.
                    Confirm once you have it.
                  </p>
                  <button className="btn btn-lime btn-sm" onClick={confirmReceived} disabled={busy}>
                    {busy ? "Confirming…" : "I received the payment"}
                  </button>
                </>
              ) : (
                <p className="muted">Waiting for the club to pay ₹{gig.budgetAmount}.</p>
              )}
              <p className="muted small">
                <span className="demo-tag">Demo</span> No real money moves in this project.
              </p>
            </div>
          )}

          {msg.text && <p className="error">{msg.text}</p>}
        </>
      );
    }

    if (gig.status !== "open") {
      return <div className="notice">This gig is no longer accepting applications.</div>;
    }
    if (expired) return <div className="notice bad">The deadline for this gig has passed.</div>;

    return (
      <form onSubmit={handleApply} className="form">
        <textarea
          rows="5"
          placeholder="Why are you a good fit?"
          value={form.message}
          required
          maxLength={1000}
          onChange={(e) => setForm({ ...form, message: e.target.value })}
        />
        <input
          type="url"
          placeholder="Portfolio link (optional)"
          value={form.portfolioLink}
          onChange={(e) => setForm({ ...form, portfolioLink: e.target.value })}
        />
        {msg.text && <p className={msg.type === "error" ? "error" : "success"}>{msg.text}</p>}
        <button className="btn btn-purple" disabled={busy}>
          {busy ? "Sending…" : "Apply now"}
        </button>
      </form>
    );
  }

  return (
    <div className="container">
      <div className="detail-grid">
        <div className="card">
          <div className="card-top">
            <span className={`cat cat-${gig.category}`}>{categoryLabel(gig.category)}</span>
            <span className={`status ${gig.status}`}>{gig.status}</span>
          </div>
          <h2 style={{ fontSize: "1.9rem", marginTop: 14 }}>{gig.title}</h2>
          <p className="muted">
            Posted by <Link to={`/gigs?club=${gig.postedBy?._id}`}>{club}</Link>
          </p>

          <h4 style={{ marginTop: 18 }}>About this gig</h4>
          <p className="desc">{gig.description}</p>

          {gig.skillsRequired?.length > 0 && (
            <>
              <h4 style={{ marginTop: 18 }}>Skills needed</h4>
              <div className="chips">
                {gig.skillsRequired.map((s) => <span key={s} className="chip">{s}</span>)}
              </div>
            </>
          )}

          {hired.length > 0 && (
            <div className="notice good" style={{ marginTop: 18 }}>
              Hired:{" "}
              {hired.map((h, i) => (
                <span key={h._id}>
                  {i > 0 && ", "}
                  <Link to={`/students/${h._id}`}><strong>{h.name}</strong></Link>
                </span>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="card side-card">
            <h3>Gig details</h3>
            <div className="kv"><span>Budget</span><strong>{budgetLabel}</strong></div>
            <div className="kv">
              <span>Students needed</span>
              <strong>
                {gig.status === "open"
                  ? `${Math.max(0, slots - acceptedCount)} of ${slots} spots open`
                  : `${acceptedCount} hired (of ${slots})`}
              </strong>
            </div>
            <div className="kv"><span>Deadline</span><strong>{formatDate(gig.deadline)}</strong></div>
            <div className="kv">
              <span>Time left</span>
              <strong>{gig.status === "open" ? deadlineLabel(gig.deadline) : "—"}</strong>
            </div>
            <div className="kv"><span>Applicants</span><strong>{applicantsCount}</strong></div>
          </div>

          <div className="card side-card" style={{ marginTop: 18 }}>
            <h3>{myApplication || isOwner ? "Your status" : "Apply for this gig"}</h3>
            {renderSideSection()}
          </div>
        </div>
      </div>
    </div>
  );
}