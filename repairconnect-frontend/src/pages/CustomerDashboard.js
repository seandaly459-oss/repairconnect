import { useState, useEffect } from "react";
import {
  LayoutDashboard,
  PlusCircle,
  ClipboardList,
  Users,
  CreditCard,
  Settings,
  LogOut,
  Clock,
  CheckCircle2,
  FileText,
  Paperclip,
  X,
  ChevronRight,
  RefreshCw,
  Search,
} from "lucide-react";
import Notifications from '../components/Notifications';
import InvoiceCenter from '../components/InvoiceCenter';
import EditRequestModal from '../components/EditRequestModal';
import { createInvoiceCheckout, markInvoicePaid, getHeaders } from '../services/api';
import { useNavigate, useLocation } from "react-router-dom";
import jwtDecode from "jwt-decode";
import { getToken, removeToken } from '../utils/auth';

const API_BASE = process.env.REACT_APP_API_BASE_URL || "http://localhost:8081";
const BRAND = "#2563eb";

// ─── Shared style tokens ───────────────────────────────────────────────────────
const s = {
  sidebar: {
    width: 240,
    background: "#0f172a",
    color: "#cbd5e1",
    position: "fixed",
    top: 0,
    left: 0,
    height: "100vh",
    display: "flex",
    flexDirection: "column",
    borderRight: "1px solid #1e293b",
    zIndex: 100,
  },
  sidebarLogo: {
    padding: "24px 20px 20px",
    borderBottom: "1px solid #1e293b",
  },
  logoText: {
    fontSize: 16,
    fontWeight: 700,
    color: "#f8fafc",
    letterSpacing: "-0.3px",
    margin: 0,
  },
  logoSub: {
    fontSize: 12,
    color: "#64748b",
    marginTop: 4,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  nav: { flex: 1, padding: "12px 10px", overflowY: "auto" },
  navItem: (active) => ({
    display: "flex",
    alignItems: "center",
    gap: 10,
    width: "100%",
    padding: "9px 12px",
    marginBottom: 2,
    background: active ? "rgba(37,99,235,0.15)" : "transparent",
    color: active ? "#93c5fd" : "#94a3b8",
    border: "none",
    borderRadius: 8,
    cursor: "pointer",
    fontSize: 13,
    fontWeight: active ? 600 : 400,
    textAlign: "left",
    transition: "background 0.15s, color 0.15s",
  }),
  navItemDisabled: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    width: "100%",
    padding: "9px 12px",
    marginBottom: 2,
    background: "transparent",
    color: "#334155",
    border: "none",
    borderRadius: 8,
    cursor: "not-allowed",
    fontSize: 13,
    fontWeight: 400,
    textAlign: "left",
  },
  sidebarFooter: { padding: "12px 10px 20px" },
  logoutBtn: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    width: "100%",
    padding: "9px 12px",
    background: "transparent",
    color: "#64748b",
    border: "none",
    borderRadius: 8,
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 400,
    textAlign: "left",
    transition: "background 0.15s, color 0.15s",
  },
  main: {
    marginLeft: 240,
    minHeight: "100vh",
    background: "#f8fafc",
    padding: "32px 40px",
  },
  pageHeader: {
    marginBottom: 28,
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: 700,
    color: "#0f172a",
    margin: 0,
  },
  pageSub: {
    fontSize: 13,
    color: "#64748b",
    marginTop: 4,
  },
  card: {
    background: "#fff",
    border: "1px solid #e2e8f0",
    borderRadius: 10,
    boxShadow: "0 1px 4px rgba(0,0,0,0.04)",
    padding: 24,
  },
  statCard: {
    background: "#fff",
    border: "1px solid #e2e8f0",
    borderLeft: `3px solid ${BRAND}`,
    borderRadius: 10,
    boxShadow: "0 1px 4px rgba(0,0,0,0.04)",
    padding: "20px 24px",
  },
  statLabel: {
    fontSize: 12,
    fontWeight: 600,
    color: "#64748b",
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    margin: 0,
  },
  statValue: {
    fontSize: 32,
    fontWeight: 700,
    color: "#0f172a",
    margin: "6px 0 0 0",
    lineHeight: 1,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: 600,
    color: "#0f172a",
    margin: "0 0 16px 0",
  },
  label: {
    display: "block",
    fontSize: 13,
    fontWeight: 500,
    color: "#374151",
    marginBottom: 6,
  },
  input: {
    width: "100%",
    padding: "9px 12px",
    fontSize: 14,
    borderRadius: 7,
    border: "1px solid #d1d5db",
    background: "#fff",
    color: "#111827",
    outline: "none",
    boxSizing: "border-box",
    transition: "border-color 0.15s",
  },
  textarea: {
    width: "100%",
    padding: "9px 12px",
    fontSize: 14,
    borderRadius: 7,
    border: "1px solid #d1d5db",
    background: "#fff",
    color: "#111827",
    outline: "none",
    resize: "vertical",
    fontFamily: "inherit",
    boxSizing: "border-box",
    transition: "border-color 0.15s",
  },
  select: {
    width: "100%",
    padding: "9px 12px",
    fontSize: 14,
    borderRadius: 7,
    border: "1px solid #d1d5db",
    background: "#fff",
    color: "#111827",
    outline: "none",
    boxSizing: "border-box",
  },
  btnPrimary: {
    padding: "9px 20px",
    fontSize: 14,
    fontWeight: 600,
    background: BRAND,
    color: "#fff",
    border: "none",
    borderRadius: 7,
    cursor: "pointer",
    transition: "background 0.15s",
  },
  btnSecondary: {
    padding: "9px 20px",
    fontSize: 14,
    fontWeight: 500,
    background: "#fff",
    color: "#374151",
    border: "1px solid #d1d5db",
    borderRadius: 7,
    cursor: "pointer",
    transition: "background 0.15s",
  },
  btnDanger: {
    padding: "9px 20px",
    fontSize: 14,
    fontWeight: 500,
    background: "#fff",
    color: "#dc2626",
    border: "1px solid #fca5a5",
    borderRadius: 7,
    cursor: "pointer",
    transition: "background 0.15s",
  },
  badge: (status) => {
    const map = {
      pending:   { bg: "#fef9c3", color: "#854d0e" },
      taken:     { bg: "#dbeafe", color: "#1e40af" },
      ongoing:   { bg: "#e0f2fe", color: "#075985" },
      paused:    { bg: "#f3f4f6", color: "#374151" },
      done:      { bg: "#dcfce7", color: "#166534" },
      completed: { bg: "#dcfce7", color: "#166534" },
      cancelled: { bg: "#fee2e2", color: "#991b1b" },
      closed:    { bg: "#f1f5f9", color: "#475569" },
    };
    const { bg, color } = map[status] || { bg: "#f1f5f9", color: "#475569" };
    return {
      display: "inline-block",
      padding: "2px 10px",
      borderRadius: 999,
      fontSize: 12,
      fontWeight: 600,
      background: bg,
      color,
      textTransform: "capitalize",
    };
  },
  alert: (type) => ({
    padding: "12px 16px",
    borderRadius: 8,
    border: `1px solid ${type === "success" ? "#bbf7d0" : "#fecaca"}`,
    background: type === "success" ? "#f0fdf4" : "#fef2f2",
    color: type === "success" ? "#15803d" : "#dc2626",
    fontSize: 14,
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    marginBottom: 20,
  }),
  divider: {
    border: "none",
    borderTop: "1px solid #e2e8f0",
    margin: "20px 0",
  },
};

const focusBorder = (e) => { e.target.style.borderColor = BRAND; };
const blurBorder  = (e) => { e.target.style.borderColor = "#d1d5db"; };

const menuItems = [
  { id: "overview",         label: "Overview",          Icon: LayoutDashboard },
  { id: "submit",           label: "Submit Request",     Icon: PlusCircle },
  { id: "my-requests",      label: "My Requests",        Icon: ClipboardList },
  { id: "browse-providers", label: "Browse Providers",   Icon: Users },
  { id: "payment-history",  label: "Payment History",    Icon: CreditCard, disabled: false },
  { id: "profile",          label: "Profile Settings",   Icon: Settings },
];

export default function CustomerDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const [userName, setUserName]       = useState("");
  const [activeSection, setActiveSection] = useState("overview");

  // Form state
  const [title, setTitle]             = useState("");
  const [category, setCategory]       = useState("");
  const [description, setDescription] = useState("");
  const [preferredDate, setPreferredDate] = useState("");
  const [message, setMessage]         = useState("");
  const [error, setError]             = useState("");
  const [attachments, setAttachments] = useState([]);
  const [attachmentError, setAttachmentError] = useState("");

  // Requests
  const [requests, setRequests]       = useState([]);
  const [editingRequest, setEditingRequest] = useState(null);
  const [loading, setLoading]         = useState(false);

  // Profile
  const [profileLoading, setProfileLoading]   = useState(false);
  const [profileSaving, setProfileSaving]     = useState(false);
  const [profileError, setProfileError]       = useState("");
  const [profileFirstName, setProfileFirstName] = useState("");
  const [profileLastName, setProfileLastName]   = useState("");
  const [profilePhone, setProfilePhone]         = useState("");
  const [profileEmail, setProfileEmail]         = useState("");
  const [profileAddress, setProfileAddress]     = useState("");
  const [profilePhoto, setProfilePhoto]         = useState(null);
  const [profileSuccess, setProfileSuccess]     = useState("");

  // Payment notice
  const [paymentNotice, setPaymentNotice] = useState(null);

  // Providers
  const [providers, setProviders]             = useState([]);
  const [providersLoading, setProvidersLoading] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState(null);
  const [providerQuery, setProviderQuery]     = useState("");

  // Invoices
  const [invoices, setInvoices]               = useState([]);
  const [invoicesLoading, setInvoicesLoading] = useState(false);

  const categories = [
    "Plumbing","Electrical","HVAC","Carpentry",
    "Appliance Repair","Painting","Landscaping","Roofing","Other",
  ];
  const MAX_ATTACHMENTS     = 5;
  const MAX_ATTACHMENT_SIZE = 20 * 1024 * 1024;

  const buildMediaUrl = (url) => {
    if (!url) return "";
    if (/^https?:\/\//i.test(url)) return url;
    return url.startsWith("/") ? `${API_BASE}${url}` : url;
  };

  // ── Effects ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    const token = getToken();
    if (token) {
      try { setUserName(jwtDecode(token).email); } catch {}
    }
    loadRequests();
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/customer/profile`, { headers: getHeaders() });
        if (!res.ok) return;
        const d = await res.json();
        setProfileFirstName(d.firstName || "");
        setProfileLastName(d.lastName || "");
        setProfilePhone(d.phone || "");
        setProfileEmail(d.email || "");
        setProfileAddress(d.address || "");
        setProfilePhoto(d.photoUrl || null);
      } catch {}
    })();
  }, []);

  useEffect(() => {
    if (activeSection === "payment-history") fetchInvoices();
  }, [activeSection]);

  useEffect(() => {
    const params  = new URLSearchParams(location.search || "");
    const payment = params.get("payment");
    if (payment === "success") setPaymentNotice({ type: "success", text: "Payment received. Your provider has been notified." });
    else if (payment === "cancel") setPaymentNotice({ type: "error", text: "Payment cancelled. No charges were made." });
    if (payment) navigate(location.pathname, { replace: true });
  }, [location.pathname, location.search, navigate]);

  useEffect(() => {
    const id = setInterval(() => {
      loadRequests();
      if (activeSection === "payment-history") fetchInvoices();
    }, 20000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSection]);

  // ── Helpers ───────────────────────────────────────────────────────────────────
  const formatFileSize = (size) => {
    if (!size && size !== 0) return "";
    if (size >= 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
    if (size >= 1024)        return `${(size / 1024).toFixed(1)} KB`;
    return `${size} B`;
  };

  const handleAttachmentChange = (e) => {
    setAttachmentError("");
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setAttachments((prev) => {
      const next = [...prev];
      for (const file of files) {
        if (next.length >= MAX_ATTACHMENTS) { setAttachmentError(`Maximum ${MAX_ATTACHMENTS} files allowed.`); break; }
        if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) { setAttachmentError("Only image or video files are allowed."); continue; }
        if (file.size > MAX_ATTACHMENT_SIZE) { setAttachmentError("Each file must be 20 MB or smaller."); continue; }
        next.push(file);
      }
      return next;
    });
    if (e.target) e.target.value = "";
  };

  const removeAttachment = (idx) => {
    setAttachments((prev) => prev.filter((_, i) => i !== idx));
    setAttachmentError("");
  };

  async function loadRequests() {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/service-requests/my-requests`, { headers: getHeaders() });
      if (res.ok) setRequests(await res.json());
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setMessage(""); setError("");
    if (!title.trim() || !category || !description.trim()) {
      setError("Please fill in all required fields."); return;
    }
    try {
      let body, headers;
      if (attachments.length > 0) {
        const fd = new FormData();
        fd.append("title", title.trim());
        fd.append("category", category);
        fd.append("description", description.trim());
        if (preferredDate) fd.append("preferred_date", preferredDate);
        attachments.forEach((f) => fd.append("attachments", f));
        body = fd; headers = getHeaders({ json: false });
      } else {
        body = JSON.stringify({ title: title.trim(), category, description: description.trim(), preferred_date: preferredDate || null });
        headers = getHeaders();
      }
      const res  = await fetch(`${API_BASE}/service-requests`, { method: "POST", headers, body });
      const data = await res.json();
      if (res.ok) {
        setMessage("Service request submitted successfully.");
        setTitle(""); setCategory(""); setDescription(""); setPreferredDate(""); setAttachments([]); setAttachmentError("");
        loadRequests();
      } else { setError(data.error || "Failed to submit request."); }
    } catch { setError("Error submitting request. Please try again."); }
  }

  async function handleCancel(requestId) {
    if (!window.confirm("Cancel this service request?")) return;
    try {
      const res = await fetch(`${API_BASE}/service-requests/${requestId}`, { method: "DELETE", headers: getHeaders() });
      if (res.ok) { setMessage("Request cancelled."); loadRequests(); }
      else { const d = await res.json(); setError(d.error || "Failed to cancel."); }
    } catch { setError("Error cancelling request."); }
  }

  const fetchProviders = async (q = "") => {
    setProvidersLoading(true);
    try {
      const url = `${API_BASE}/providers${q ? `?q=${encodeURIComponent(q)}` : ""}`;
      const res = await fetch(url, { headers: getHeaders() });
      setProviders(res.ok ? await res.json() : []);
    } catch { setProviders([]); }
    finally { setProvidersLoading(false); }
  };

  const fetchInvoices = async () => {
    setInvoicesLoading(true);
    try {
      const res = await fetch(`${API_BASE}/invoices`, { headers: getHeaders() });
      if (!res.ok) throw new Error();
      const d = await res.json();
      setInvoices(Array.isArray(d) ? d : []);
    } catch { setInvoices([]); }
    finally { setInvoicesLoading(false); }
  };

  const handlePay = async (invoiceId) => {
    if (!window.confirm("Proceed to pay this invoice?")) return;
    try {
      const data = await createInvoiceCheckout(invoiceId);
      if (data?.url) { window.location.href = data.url; return; }
      if (data?.debugUrl) {
        try { await navigator.clipboard.writeText(data.debugUrl); } catch {}
        const open = window.confirm("Stripe not configured locally — debug pay link copied. Open it now?");
        if (open) window.open(data.debugUrl, "_blank");
        setTimeout(() => fetchInvoices(), 800); return;
      }
      if (window.confirm("No checkout URL returned. Mark invoice as paid locally?")) {
        await markInvoicePaid(invoiceId); await fetchInvoices();
        alert("Invoice marked as paid — provider notified.");
      }
    } catch (err) {
      if (err?.status === 501 || /stripe/i.test(err?.message || "")) {
        if (window.confirm("Stripe is not configured. Mark invoice as paid locally instead?")) {
          try { await markInvoicePaid(invoiceId); await fetchInvoices(); alert("Marked as paid."); }
          catch (e) { alert(e.message || "Failed to mark invoice paid."); }
        }
      } else { alert(err?.message || "Payment attempt failed."); }
    }
  };

  function handleLogout() { removeToken(); navigate("/"); }

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <div style={{ display: "flex", minHeight: "100vh", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>

      {/* ── Sidebar ── */}
      <aside style={s.sidebar}>
        <div style={s.sidebarLogo}>
          <p style={s.logoText}>RepairConnect</p>
          <p style={s.logoSub}>{userName}</p>
        </div>

        <nav style={s.nav}>
          {menuItems.map(({ id, label, Icon, disabled }) => (
            <button
              key={id}
              onClick={() => !disabled && setActiveSection(id)}
              disabled={disabled}
              style={disabled ? s.navItemDisabled : s.navItem(activeSection === id)}
            >
              <Icon size={16} strokeWidth={1.8} />
              <span>{label}</span>
              {activeSection === id && <ChevronRight size={14} style={{ marginLeft: "auto", opacity: 0.5 }} />}
            </button>
          ))}
        </nav>

        <div style={s.sidebarFooter}>
          <hr style={{ border: "none", borderTop: "1px solid #1e293b", marginBottom: 12 }} />
          <button style={s.logoutBtn} onClick={handleLogout}>
            <LogOut size={16} strokeWidth={1.8} />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      {/* ── Main ── */}
      <main style={s.main}>

        {/* Top bar */}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginBottom: 24 }}>
          <Notifications />
          <InvoiceCenter />
        </div>

        {paymentNotice && (
          <div style={s.alert(paymentNotice.type)}>
            <span>{paymentNotice.text}</span>
            <button onClick={() => setPaymentNotice(null)} style={{ border: "none", background: "transparent", cursor: "pointer", color: "inherit", padding: 0 }}>
              <X size={16} />
            </button>
          </div>
        )}

        {/* ── Overview ── */}
        {activeSection === "overview" && (
          <div>
            <div style={s.pageHeader}>
              <h1 style={s.pageTitle}>Overview</h1>
              <p style={s.pageSub}>Welcome back. Here's a summary of your activity.</p>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16, marginBottom: 28 }}>
              {[
                { label: "Active Requests",  value: requests.filter(r => r.status === "pending").length,   Icon: Clock },
                { label: "In Progress",      value: requests.filter(r => ["taken","ongoing"].includes(r.status)).length, Icon: RefreshCw },
                { label: "Completed",        value: requests.filter(r => ["done","completed"].includes(r.status)).length, Icon: CheckCircle2 },
                { label: "Total Requests",   value: requests.length,                                        Icon: FileText },
              ].map(({ label, value, Icon }) => (
                <div key={label} style={s.statCard}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                    <p style={s.statLabel}>{label}</p>
                    <Icon size={18} color={BRAND} strokeWidth={1.8} />
                  </div>
                  <p style={s.statValue}>{value}</p>
                </div>
              ))}
            </div>

            <div style={s.card}>
              <p style={s.sectionTitle}>Quick Actions</p>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button style={s.btnPrimary} onClick={() => setActiveSection("submit")}>New Request</button>
                <button style={s.btnSecondary} onClick={() => setActiveSection("my-requests")}>View My Requests</button>
                <button style={s.btnSecondary} onClick={() => { setActiveSection("browse-providers"); fetchProviders(); }}>Browse Providers</button>
              </div>
            </div>
          </div>
        )}

        {/* ── Submit Request ── */}
        {activeSection === "submit" && (
          <div>
            <div style={s.pageHeader}>
              <h1 style={s.pageTitle}>Submit a Service Request</h1>
              <p style={s.pageSub}>Describe your issue and we'll connect you with a qualified provider.</p>
            </div>

            <div style={{ ...s.card, maxWidth: 680 }}>
              <form onSubmit={handleSubmit}>
                <div style={{ marginBottom: 18 }}>
                  <label style={s.label}>Title <span style={{ color: "#dc2626" }}>*</span></label>
                  <input style={s.input} type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Broken AC unit" onFocus={focusBorder} onBlur={blurBorder} required />
                </div>

                <div style={{ marginBottom: 18 }}>
                  <label style={s.label}>Category <span style={{ color: "#dc2626" }}>*</span></label>
                  <select style={s.select} value={category} onChange={e => setCategory(e.target.value)} required>
                    <option value="">Select a category</option>
                    {categories.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>

                <div style={{ marginBottom: 18 }}>
                  <label style={s.label}>Description <span style={{ color: "#dc2626" }}>*</span></label>
                  <textarea style={s.textarea} rows={5} value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe the issue in detail..." onFocus={focusBorder} onBlur={blurBorder} required />
                </div>

                <div style={{ marginBottom: 18 }}>
                  <label style={s.label}>Preferred Date <span style={{ color: "#94a3b8", fontWeight: 400 }}>(optional)</span></label>
                  <input style={s.input} type="datetime-local" value={preferredDate} onChange={e => setPreferredDate(e.target.value)} onFocus={focusBorder} onBlur={blurBorder} />
                </div>

                <div style={{ marginBottom: 24 }}>
                  <label style={s.label}>
                    <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <Paperclip size={14} />
                      Attachments <span style={{ color: "#94a3b8", fontWeight: 400 }}>(optional, up to {MAX_ATTACHMENTS} files, 20 MB each)</span>
                    </span>
                  </label>
                  <input type="file" accept="image/*,video/*" multiple onChange={handleAttachmentChange} style={{ fontSize: 13, color: "#374151" }} />
                  {attachmentError && <p style={{ margin: "8px 0 0", fontSize: 13, color: "#dc2626" }}>{attachmentError}</p>}
                  {attachments.length > 0 && (
                    <ul style={{ listStyle: "none", padding: 0, margin: "12px 0 0 0", display: "flex", flexDirection: "column", gap: 6 }}>
                      {attachments.map((file, idx) => (
                        <li key={`${file.name}-${idx}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 12px", border: "1px solid #e2e8f0", borderRadius: 7, background: "#f8fafc" }}>
                          <div>
                            <span style={{ fontSize: 13, fontWeight: 500, color: "#0f172a" }}>{file.name}</span>
                            <span style={{ fontSize: 12, color: "#94a3b8", marginLeft: 8 }}>{formatFileSize(file.size)}</span>
                          </div>
                          <button type="button" onClick={() => removeAttachment(idx)} style={{ border: "none", background: "transparent", cursor: "pointer", color: "#94a3b8", padding: 0, display: "flex" }}>
                            <X size={14} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <button type="submit" style={s.btnPrimary}>Submit Request</button>
              </form>

              {message && <div style={{ ...s.alert("success"), marginTop: 16, marginBottom: 0 }}><span>{message}</span></div>}
              {error   && <div style={{ ...s.alert("error"),   marginTop: 16, marginBottom: 0 }}><span>{error}</span></div>}
            </div>
          </div>
        )}

        {/* ── My Requests ── */}
        {activeSection === "my-requests" && (
          <div>
            <div style={{ ...s.pageHeader, display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <h1 style={s.pageTitle}>My Requests</h1>
                <p style={s.pageSub}>{requests.length} request{requests.length !== 1 ? "s" : ""} total</p>
              </div>
              <button style={s.btnSecondary} onClick={loadRequests}>
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}><RefreshCw size={14} /> Refresh</span>
              </button>
            </div>

            {loading ? (
              <div style={{ ...s.card, textAlign: "center", padding: 48, color: "#94a3b8", fontSize: 14 }}>Loading…</div>
            ) : requests.length === 0 ? (
              <div style={{ ...s.card, textAlign: "center", padding: 48 }}>
                <FileText size={36} color="#cbd5e1" style={{ marginBottom: 12 }} />
                <p style={{ color: "#64748b", fontSize: 14, margin: "0 0 16px" }}>No requests yet.</p>
                <button style={s.btnPrimary} onClick={() => setActiveSection("submit")}>Submit Your First Request</button>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {requests.map(req => (
                  <div key={req.id} style={s.card}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                          <span style={{ fontSize: 15, fontWeight: 600, color: "#0f172a" }}>{req.title || req.category}</span>
                          <span style={s.badge(req.status)}>{req.status}</span>
                        </div>
                        <p style={{ margin: "0 0 4px", fontSize: 12, color: "#64748b" }}>
                          {req.category} &nbsp;·&nbsp; Created {new Date(req.created_at).toLocaleDateString()}
                          {req.preferred_date && ` · Preferred ${new Date(req.preferred_date).toLocaleDateString()}`}
                        </p>
                        <p style={{ margin: "8px 0 0", fontSize: 13, color: "#475569", lineHeight: 1.6 }}>{req.description}</p>

                        {Array.isArray(req.attachments) && req.attachments.length > 0 && (
                          <div style={{ marginTop: 12, display: "flex", flexWrap: "wrap", gap: 8 }}>
                            {req.attachments.map(att => {
                              const url = buildMediaUrl(att.url);
                              return (
                                <a key={att.id || url} href={url} target="_blank" rel="noopener noreferrer"
                                  style={{ width: 72, height: 72, borderRadius: 6, border: "1px solid #e2e8f0", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", background: "#f8fafc", position: "relative", flexShrink: 0 }}>
                                  {att.type === "video"
                                    ? <video src={url} muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                    : <img src={url} alt={att.originalName || "Attachment"} style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
                                </a>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {req.status === "pending" && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 6, flexShrink: 0 }}>
                          <button style={s.btnSecondary} onClick={() => setEditingRequest(req)}>Edit</button>
                          <button style={s.btnDanger}    onClick={() => handleCancel(req.id)}>Cancel</button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Browse Providers ── */}
        {activeSection === "browse-providers" && (
          <div>
            <div style={s.pageHeader}>
              <h1 style={s.pageTitle}>Browse Providers</h1>
              <p style={s.pageSub}>Find and contact verified service providers.</p>
            </div>

            <div style={{ ...s.card, marginBottom: 16 }}>
              <div style={{ display: "flex", gap: 8 }}>
                <div style={{ position: "relative", flex: 1 }}>
                  <Search size={15} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
                  <input
                    value={providerQuery}
                    onChange={e => setProviderQuery(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && fetchProviders(providerQuery)}
                    placeholder="Search by name, company or skill"
                    style={{ ...s.input, paddingLeft: 32 }}
                    onFocus={focusBorder} onBlur={blurBorder}
                  />
                </div>
                <button style={s.btnPrimary} onClick={() => fetchProviders(providerQuery)} disabled={providersLoading}>
                  {providersLoading ? "Searching…" : "Search"}
                </button>
                <button style={s.btnSecondary} onClick={() => { setProviderQuery(""); fetchProviders(""); }}>Clear</button>
              </div>
            </div>

            {providers.length === 0 && !providersLoading ? (
              <div style={{ ...s.card, textAlign: "center", padding: 48 }}>
                <Users size={36} color="#cbd5e1" style={{ marginBottom: 12 }} />
                <p style={{ color: "#64748b", fontSize: 14 }}>No providers found. Try a different search or clear the filter.</p>
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12 }}>
                {providers.map(p => (
                  <div key={p.id} style={s.card}>
                    <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                      <div style={{ width: 48, height: 48, borderRadius: 8, overflow: "hidden", background: "#f1f5f9", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        {p.photoUrl
                          ? <img src={p.photoUrl} alt="provider" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                          : <span style={{ fontSize: 18, color: "#94a3b8" }}>{(p.firstName || p.email || "?")[0].toUpperCase()}</span>}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ margin: 0, fontWeight: 600, fontSize: 14, color: "#0f172a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {`${p.firstName || ""} ${p.lastName || ""}`.trim() || p.email}
                        </p>
                        <p style={{ margin: "2px 0 0", fontSize: 12, color: "#64748b" }}>{p.company || "Independent"}</p>
                      </div>
                    </div>
                    {p.bio && <p style={{ margin: "10px 0 0", fontSize: 13, color: "#475569", lineHeight: 1.5 }}>{p.bio.slice(0, 120)}{p.bio.length > 120 ? "…" : ""}</p>}
                    {p.skills?.length > 0 && (
                      <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {p.skills.slice(0, 4).map(skill => (
                          <span key={skill} style={{ padding: "2px 8px", background: "#eff6ff", color: BRAND, borderRadius: 999, fontSize: 11, fontWeight: 500 }}>{skill}</span>
                        ))}
                      </div>
                    )}
                    <div style={{ marginTop: 12 }}>
                      <button style={{ ...s.btnSecondary, width: "100%" }} onClick={() => setSelectedProvider(p)}>View Profile</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* auto-load on first visit */}
            {activeSection === "browse-providers" && !providersLoading && providers.length === 0 && (() => { fetchProviders().catch(() => {}); return null; })()}

            {/* Provider modal */}
            {selectedProvider && (
              <div
                style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 200 }}
                onClick={e => { if (e.target === e.currentTarget) setSelectedProvider(null); }}
              >
                <div style={{ width: 520, maxWidth: "94vw", background: "#fff", borderRadius: 12, padding: 28, boxShadow: "0 20px 60px rgba(0,0,0,0.2)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
                    <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
                      <div style={{ width: 56, height: 56, borderRadius: 10, overflow: "hidden", background: "#f1f5f9", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        {selectedProvider.photoUrl
                          ? <img src={selectedProvider.photoUrl} alt="provider" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                          : <span style={{ fontSize: 22, color: "#94a3b8" }}>{(selectedProvider.firstName || selectedProvider.email || "?")[0].toUpperCase()}</span>}
                      </div>
                      <div>
                        <p style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "#0f172a" }}>
                          {`${selectedProvider.firstName || ""} ${selectedProvider.lastName || ""}`.trim() || selectedProvider.email}
                        </p>
                        <p style={{ margin: "3px 0 0", fontSize: 13, color: "#64748b" }}>{selectedProvider.company || "Independent"}</p>
                        {selectedProvider.hourlyRate && <p style={{ margin: "3px 0 0", fontSize: 13, color: "#64748b" }}>${selectedProvider.hourlyRate}/hr</p>}
                      </div>
                    </div>
                    <button onClick={() => setSelectedProvider(null)} style={{ border: "none", background: "transparent", cursor: "pointer", color: "#94a3b8", padding: 0 }}>
                      <X size={18} />
                    </button>
                  </div>

                  {selectedProvider.bio && (
                    <>
                      <p style={{ margin: "0 0 4px", fontSize: 12, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em" }}>About</p>
                      <p style={{ margin: "0 0 16px", fontSize: 14, color: "#374151", lineHeight: 1.6 }}>{selectedProvider.bio}</p>
                    </>
                  )}

                  {selectedProvider.skills?.length > 0 && (
                    <>
                      <p style={{ margin: "0 0 8px", fontSize: 12, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em" }}>Skills</p>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 20 }}>
                        {selectedProvider.skills.map(skill => (
                          <span key={skill} style={{ padding: "3px 10px", background: "#eff6ff", color: BRAND, borderRadius: 999, fontSize: 12, fontWeight: 500 }}>{skill}</span>
                        ))}
                      </div>
                    </>
                  )}

                  <div style={{ display: "flex", gap: 8 }}>
                    {selectedProvider.phone && (
                      <a href={`tel:${selectedProvider.phone}`} style={{ ...s.btnPrimary, textDecoration: "none", display: "inline-flex" }}>Call</a>
                    )}
                    {selectedProvider.email && (
                      <button
                        style={s.btnSecondary}
                        onClick={() => { const url = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(selectedProvider.email)}&su=${encodeURIComponent("Inquiry about your services")}`; window.open(url, "_blank"); }}
                      >Email</button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Payment History ── */}
        {activeSection === "payment-history" && (
          <div>
            <div style={{ ...s.pageHeader, display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <h1 style={s.pageTitle}>Payment History</h1>
                <p style={s.pageSub}>Invoices received and payments made.</p>
              </div>
              <button style={s.btnSecondary} onClick={fetchInvoices}>
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}><RefreshCw size={14} /> Refresh</span>
              </button>
            </div>

            {invoicesLoading ? (
              <div style={{ ...s.card, textAlign: "center", padding: 48, color: "#94a3b8", fontSize: 14 }}>Loading…</div>
            ) : invoices.length === 0 ? (
              <div style={{ ...s.card, textAlign: "center", padding: 48 }}>
                <CreditCard size={36} color="#cbd5e1" style={{ marginBottom: 12 }} />
                <p style={{ color: "#64748b", fontSize: 14, margin: 0 }}>No invoices found.</p>
              </div>
            ) : (
              <div style={s.card}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid #e2e8f0" }}>
                      {["Service", "Notes", "Amount", "Date", "Status", ""].map(h => (
                        <th key={h} style={{ textAlign: "left", padding: "8px 12px", fontSize: 12, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map(inv => (
                      <tr key={inv.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                        <td style={{ padding: "12px", fontWeight: 500, color: "#0f172a" }}>{inv.serviceTitle || `Request #${inv.serviceRequestId}`}</td>
                        <td style={{ padding: "12px", color: "#64748b" }}>{inv.notes || "—"}</td>
                        <td style={{ padding: "12px", fontWeight: 600, color: "#0f172a" }}>{inv.currency || "USD"} {Number(inv.amount).toFixed(2)}</td>
                        <td style={{ padding: "12px", color: "#64748b" }}>{inv.createdAt ? new Date(inv.createdAt).toLocaleDateString() : "—"}</td>
                        <td style={{ padding: "12px" }}><span style={s.badge(inv.paid ? "done" : "pending")}>{inv.paid ? "Paid" : "Unpaid"}</span></td>
                        <td style={{ padding: "12px", textAlign: "right" }}>
                          {!inv.paid && <button style={s.btnPrimary} onClick={() => handlePay(inv.id)}>Pay</button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── Profile ── */}
        {activeSection === "profile" && (
          <div>
            <div style={s.pageHeader}>
              <h1 style={s.pageTitle}>Profile Settings</h1>
              <p style={s.pageSub}>Update your personal information.</p>
            </div>

            <div style={{ ...s.card, maxWidth: 560 }}>
              {/* Avatar */}
              <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 24 }}>
                <div style={{ width: 64, height: 64, borderRadius: 10, overflow: "hidden", background: "#f1f5f9", border: "1px solid #e2e8f0", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  {profilePhoto
                    ? <img src={profilePhoto} alt="Profile" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    : <span style={{ fontSize: 24, color: "#94a3b8" }}>{(profileFirstName || profileEmail || "?")[0]?.toUpperCase()}</span>}
                </div>
                <div>
                  <p style={{ margin: 0, fontSize: 14, fontWeight: 500, color: "#0f172a" }}>Profile photo</p>
                  <input type="file" accept="image/*" style={{ marginTop: 6, fontSize: 12 }} onChange={async e => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => setProfilePhoto(reader.result.toString());
                    reader.readAsDataURL(file);
                  }} />
                </div>
              </div>

              <hr style={s.divider} />

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
                <div>
                  <label style={s.label}>First name</label>
                  <input style={s.input} type="text" value={profileFirstName} onChange={e => setProfileFirstName(e.target.value)} onFocus={focusBorder} onBlur={blurBorder} />
                </div>
                <div>
                  <label style={s.label}>Last name</label>
                  <input style={s.input} type="text" value={profileLastName} onChange={e => setProfileLastName(e.target.value)} onFocus={focusBorder} onBlur={blurBorder} />
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={s.label}>Email</label>
                <input style={{ ...s.input, background: "#f8fafc", color: "#94a3b8" }} type="email" value={profileEmail} readOnly disabled />
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={s.label}>Phone</label>
                <input style={s.input} type="tel" value={profilePhone} onChange={e => setProfilePhone(e.target.value)} placeholder="+1 555 123 4567" onFocus={focusBorder} onBlur={blurBorder} />
              </div>

              <div style={{ marginBottom: 20 }}>
                <label style={s.label}>Address</label>
                <input style={s.input} type="text" value={profileAddress} onChange={e => setProfileAddress(e.target.value)} placeholder="Street, City, State, ZIP" onFocus={focusBorder} onBlur={blurBorder} />
              </div>

              {profileError   && <p style={{ margin: "0 0 12px", fontSize: 13, color: "#dc2626" }}>{profileError}</p>}
              {profileSuccess && <p style={{ margin: "0 0 12px", fontSize: 13, color: "#15803d" }}>{profileSuccess}</p>}

              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                <button style={s.btnSecondary} onClick={async () => {
                  setProfileLoading(true); setProfileError("");
                  try {
                    const res = await fetch(`${API_BASE}/customer/profile`, { headers: getHeaders() });
                    if (!res.ok) throw new Error();
                    const d = await res.json();
                    setProfileFirstName(d.firstName || ""); setProfileLastName(d.lastName || "");
                    setProfilePhone(d.phone || ""); setProfileEmail(d.email || "");
                    setProfileAddress(d.address || ""); setProfilePhoto(d.photoUrl || null);
                  } catch { setProfileError("Failed to reload profile."); }
                  finally { setProfileLoading(false); }
                }}>Reload</button>

                <button style={s.btnPrimary} disabled={profileSaving} onClick={async () => {
                  setProfileSaving(true); setProfileError("");
                  try {
                    if (profilePhoto && profilePhoto.length > 1000000) throw new Error("Photo is too large. Please choose a smaller image (≤1 MB).");
                    const res = await fetch(`${API_BASE}/customer/profile`, {
                      method: "PUT",
                      headers: getHeaders(),
                      body: JSON.stringify({ firstName: profileFirstName, lastName: profileLastName, phone: profilePhone, photoUrl: profilePhoto, address: profileAddress }),
                    });
                    if (!res.ok) { const d = await res.json(); throw new Error(d.error || "Failed to save."); }
                    const d = await res.json();
                    const display = `${d.firstName || ""} ${d.lastName || ""}`.trim();
                    if (display) setUserName(display);
                    setProfileSuccess("Profile saved."); setTimeout(() => setProfileSuccess(""), 3500);
                  } catch (err) { setProfileError(err.message || "Failed to save profile."); }
                  finally { setProfileSaving(false); }
                }}>{profileSaving ? "Saving…" : "Save Changes"}</button>
              </div>
            </div>
          </div>
        )}

        {/* Edit modal */}
        {editingRequest && (
          <EditRequestModal
            request={editingRequest}
            onClose={() => setEditingRequest(null)}
            onSaved={() => { setEditingRequest(null); loadRequests(); }}
            categories={categories}
          />
        )}
      </main>
    </div>
  );
}
