import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createClient } from "@supabase/supabase-js";
import { Html5Qrcode } from "html5-qrcode";
import { QRCodeSVG } from "qrcode.react";
import InternDashboard from "./components/InternDashboard";
import AttendanceScanActions from "./components/AttendanceScanActions";
import { canScanAction, applyDemoScan } from "./attendanceScan";
import ParticipantProfile from "./components/ParticipantProfile";
import ProfilePhoto, { PhotoUrlContext } from "./components/ProfilePhoto";
import { getPhotoPath, createPhotoUrlResolver, validateProfilePhoto } from "./profilePhotos";
import PageHeading from "./components/PageHeading";
import AdminDashboard from "./components/AdminDashboard";
import PendingRequestBadge from "./components/PendingRequestBadge";
import usePendingRequests from "./components/usePendingRequests";
import useRequestReplies from "./components/useRequestReplies";
import { dateLabel, jakartaToday } from "./attendanceVisuals";
import { hasInternshipEnded, deactivateEndedInterns } from "./internshipPeriod";
import AttendanceReports from "./components/AttendanceReports";
import Skeleton from "./components/Skeleton";
import { attendanceDisplayState, fetchAllPages } from "./attendanceSummary";
import ConfirmDialog from "./components/ConfirmDialog";
import NotificationPanel from "./components/NotificationPanel";
import PasswordInput from "./components/PasswordInput";
import WebsiteLogo, { websiteLogoSrc } from "./components/WebsiteLogo";
import BrandName from "./components/BrandName";
import LeaveRequestReminder from "./components/LeaveRequestReminder";
import RequestCard from "./components/RequestCard";
import EmptyState from "./components/EmptyState";
import AttendanceSuccess from "./components/AttendanceSuccess";
import LoginFeedback from "./components/LoginFeedback";
import AttendanceTable from "./components/AttendanceTable";
import AttendanceCards from "./components/AttendanceCards";
import StatusBadge from "./components/StatusBadge";
import AttendanceCalendar from "./components/AttendanceCalendar";
import { loginErrorMessage } from "./loginErrorMessage";
import {
  AlertCircle,
  CheckCircle2,
  Bell,
  CalendarDays,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  FileSpreadsheet,
  FileText,
  Home,
  LayoutDashboard,
  LogOut,
  MapPin,
  MoreHorizontal,
  QrCode,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  User,
  Users,
  X,
} from "lucide-react";
import "./styles.css";
import "./interactions.css";
import "./tablePresentation.css";

const cfg = {
  url: import.meta.env.VITE_SUPABASE_URL,
  key: import.meta.env.VITE_SUPABASE_ANON_KEY,
};
// Nilai contoh di .env tidak dianggap sebagai konfigurasi aktif; aplikasi tetap dapat dicoba dalam mode demo.
const hasSupabase =
  cfg.url &&
  cfg.key &&
  !cfg.url.includes("your-project.supabase.co") &&
  cfg.key !== "your-anon-key";
const supabase = hasSupabase
  ? createClient(cfg.url, cfg.key, {
      auth: {
        // Sesi hanya berlaku pada tab ini: refresh tetap login, sedangkan
        // membuka aplikasi dari link/QR pada tab baru meminta login kembali.
        storage: window.sessionStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
const today = (() => {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (t) => p.find((x) => x.type === t).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
})();
const sampleRows = [
  {
    name: "Andi Pratama",
    initials: "AP",
    in: "07:55",
    out: "16:02",
    status: "Hadir",
    university: "Universitas Indonesia",
    major: "Ilmu Komputer",
  },
  {
    name: "Budi Santoso",
    initials: "BS",
    in: "08:12",
    out: "-",
    status: "Terlambat",
    university: "Universitas Gadjah Mada",
    major: "Sistem Informasi",
  },
  {
    name: "Sinta Maharani",
    initials: "SM",
    in: "-",
    out: "-",
    status: "Belum Absen",
    university: "Institut Teknologi Bandung",
    major: "Teknik Informatika",
  },
  {
    name: "Rizky Ramadhan",
    initials: "RR",
    in: "07:48",
    out: "16:08",
    status: "Hadir",
    university: "Universitas Indonesia",
    major: "Manajemen Informatika",
  },
];
const demoAccountsKey = "magang-accounts";
const demoEnabled = import.meta.env.DEV && !supabase;
const getDemoAccounts = () => {
  const previous = JSON.parse(localStorage.getItem(demoAccountsKey) || "[]");
  const accounts = deactivateEndedInterns(previous, jakartaToday());
  if (accounts.some((account, index) => account !== previous[index]))
    localStorage.setItem(demoAccountsKey, JSON.stringify(accounts));
  return accounts;
};
const getDemoRows = () => {
  const accounts = getDemoAccounts().filter((x) => x.role === "intern");
  return accounts.length
    ? accounts.map((x) => ({
        id: x.email,
        email: x.email,
        name: x.name,
        initials: x.name
          .split(" ")
          .map((p) => p[0])
          .slice(0, 2)
          .join("")
          .toUpperCase(),
        university: x.university || "-",
        major: x.major || "-",
        internship_start: x.internship_start || "",
        internship_end: x.internship_end || "",
        is_active: x.is_active !== false,
        in: "-",
        out: "-",
        status: "Belum Absen",
      }))
    : sampleRows.map((row, index) => ({ ...row, id: `demo-${index}`, is_active: true }));
};
const getTime = () =>
  new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).format(new Date());
const workStartKey = "magang-work-start-time";
const getWorkStartTime = () => localStorage.getItem(workStartKey) || "08:00";
const workEndKey = "magang-work-end-time";
const getWorkEndTime = () => localStorage.getItem(workEndKey) || "16:00";
const formatDate = (d) =>
  new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(d));

const formatTime = (v) =>
  v
    ? new Intl.DateTimeFormat("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: "Asia/Jakarta",
      }).format(new Date(v))
    : "-";

const timeOfDayJakarta = (v) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(v));
  const get = (t) => parts.find((x) => x.type === t).value;
  return `${get("hour")}:${get("minute")}`;
};

const getSignedPhotoUrl = createPhotoUrlResolver(supabase);

const showAppMessage = (message, type = "success") =>
  window.dispatchEvent(
    new CustomEvent("app-message", { detail: { message, type } }),
  );

const saveFailureNotification = async (message) => {
  if (!supabase) return;
  await supabase.rpc("create_own_system_notification", {
    notification_title: "Absensi gagal",
    notification_message: String(message).slice(0, 300),
  });
};

function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-heading">
        <WebsiteLogo />
        <span>
          <small>WEBSITE ABSENSI MAGANG</small>
          <strong>CAH MAGANG</strong>
        </span>
      </div>
      <div className="site-footer-divider" />
      <p>Dibuat oleh <b>Yosia Agnesa Togatorop</b></p>
      <small>Sistem Informasi · Atmajaya Yogyakarta</small>
      <div className="site-footer-copyright">
        <span>© 2026 CAH MAGANG</span>
        <span>Hak cipta dilindungi</span>
      </div>
    </footer>
  );
}

function App() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(!supabase);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [page, setPage] = useState("dashboard");
  const [toast, setToast] = useState(null);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const pendingRequests = usePendingRequests(
    supabase,
    user?.role === "admin" ? user.id : null,
  );
  const requestReplies = useRequestReplies(supabase, user?.role === "intern" ? user.id : null);
  const [attendance, setAttendance] = useState(() =>
    JSON.parse(localStorage.getItem("magang-attendance") || "[]"),
  );
  const flash = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };
  useEffect(
    () => localStorage.setItem("magang-attendance", JSON.stringify(attendance)),
    [attendance],
  );
  useEffect(() => {
    const handleMessage = ({ detail }) => {
      setToast(detail);
      setTimeout(() => setToast(null), 3500);
    };
    window.addEventListener("app-message", handleMessage);
    return () => window.removeEventListener("app-message", handleMessage);
  }, []);
  useEffect(() => {
    if (!supabase) return;
    const isRecoveryLink = window.location.hash.includes("type=recovery");
    supabase.auth
      .getSession()
      .then(async ({ data: { session } }) => {
        if (!session?.user || isRecoveryLink) return;
        const { data: profile } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", session.user.id)
          .single();
        if (profile?.is_active && !hasInternshipEnded(profile, jakartaToday())) {
          const photoPath = getPhotoPath(profile.photo_url || "");
          const signedPhotoUrl = await getSignedPhotoUrl(photoPath);
          setUser({
            ...profile,
            photo_path: photoPath,
            photo_url: signedPhotoUrl,
            initials: profile.name
              .split(" ")
              .map((x) => x[0])
              .slice(0, 2)
              .join("")
              .toUpperCase(),
          });
        } else if (profile) {
          await supabase.auth.signOut();
        }
      })
      .finally(() => setAuthReady(true));
    const { data: authListener } = supabase.auth.onAuthStateChange(
      (event) => {
        if (event === "SIGNED_OUT") {
          setUser(null);
          flash(
            "Sesi Anda telah berakhir, silakan masuk kembali.",
            "error",
          );
        } else if (event === "PASSWORD_RECOVERY") {
          setRecoveryMode(true);
        }
      },
    );
    return () => authListener.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (user?.role !== "intern") return;
    let disposed = false;
    const checkStatus = async () => {
      if (document.visibilityState !== "visible") return;
      let profile = user;
      if (supabase) {
        const { data, error } = await supabase.from("profiles")
          .select("role,is_active,internship_end").eq("id", user.id).maybeSingle();
        if (disposed || error || !data) return;
        profile = data;
      } else {
        profile = getDemoAccounts().find((account) => account.email === user.email) || user;
      }
      if (disposed) return;
      if (profile.is_active === false || hasInternshipEnded(profile, jakartaToday())) {
        setUser(null);
        if (supabase) await supabase.auth.signOut();
      } else if (profile.internship_end !== user.internship_end) {
        setUser((current) => current ? { ...current, internship_end: profile.internship_end } : current);
      }
    };
    const refresh = () => { checkStatus().catch(() => {}); };
    refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const channel = supabase?.channel(`intern-account-status-${user.id}`)
      .on("postgres_changes", {event: "UPDATE", schema: "public", table: "profiles", filter: `id=eq.${user.id}`}, refresh)
      .subscribe();
    return () => {
      disposed = true;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      if (channel) supabase.removeChannel(channel);
    };
  }, [user?.id, user?.email, user?.role, user?.internship_end]);
  useEffect(() => {
    if (!supabase || !user?.id) return;
    const loadNotifications = async () => {
      const { data } = await supabase
        .from("notifications")
        .select("id,title,message,read_at,created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(10);
      setNotifications(data || []);
    };
    loadNotifications();
    const channel = supabase
      .channel("user-notifications-" + user.id)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: "user_id=eq." + user.id,
        },
        loadNotifications,
      )
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [user?.id]);
  const openNotifications = async () => {
    setNotificationsOpen((value) => !value);
    const unread = notifications
      .filter((item) => !item.read_at)
      .map((item) => item.id);
    if (supabase && unread.length) {
      const { error } = await supabase
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .in("id", unread);
      if (error) return flash("Notifikasi belum dapat ditandai dibaca. Silakan coba lagi.", "error");
      requestReplies.refresh();
      setNotifications((items) =>
        items.map((item) => ({
          ...item,
          read_at: item.read_at || new Date().toISOString(),
        })),
      );
    }
  };
  const completeLogin = (profile) => setUser(profile);
  if (!authReady)
    return (
      <div className="auth-loading">
        <WebsiteLogo />
        <b>Memeriksa sesi login...</b>
      </div>
    );
  if (recoveryMode)
    return (
      <ResetPassword
        onDone={() => {
          setRecoveryMode(false);
          history.replaceState(null, "", window.location.pathname);
        }}
        flash={flash}
      />
    );
  if (!user) return <Login onLogin={completeLogin} />;
  const logout = async () => {
    if (supabase && user.id) {
      await supabase.from("audit_logs").insert({
        actor_id: user.id,
        action: "logout",
        details: { name: user.name },
      });
      await supabase.auth.signOut();
    }
    localStorage.removeItem("magang-attendance");
    setLogoutOpen(false);
    setUser(null);
  };
  const nav =
    user.role === "admin"
      ? [
          ["dashboard", "Dashboard", LayoutDashboard],
          ["qr", "QR Absensi", QrCode],
          ["monitor", "Monitoring", CalendarDays],
          ["interns", "Anak Magang", Users],
          ["requests", "Kelola Pengajuan", FileText],
          ["reports", "Laporan", FileText],
          ["settings", "Pengaturan", Settings],
        ]
      : [
          ["dashboard", "Beranda", Home],
          ["history", "Riwayat", CalendarDays],
          ["leave", "Izin / Sakit", FileText],
          ["profile", "Profil", User],
        ];
  const content =
    user.role === "admin" ? (
      <AdminPage page={page} nav={setPage} flash={flash} pendingRequests={pendingRequests} />
    ) : (
      <InternPage
        page={page}
        nav={setPage}
        user={user}
        requestReplies={requestReplies}
        attendance={attendance}
        setAttendance={setAttendance}
        flash={flash}
        updateUser={(changes) =>
          setUser((current) => ({ ...current, ...changes }))
        }
      />
    );
  return (
    <div className="app-shell">
      <aside>
        <div className="brand">
          <WebsiteLogo />
          <BrandName />
        </div>
        <p className="side-label">MENU UTAMA</p>
        {nav.map(([id, label, Icon]) => (
          <button
            className={"nav-item " + (page === id ? "active" : "")}
            onClick={() => setPage(id)}
            key={id}
          >
            <Icon size={19} />
            {label}
            {user.role === "admin" && id === "requests" && (
              <PendingRequestBadge count={pendingRequests.count} />
            )}
            {user.role === "intern" && id === "leave" && (
              <PendingRequestBadge count={requestReplies.count} label="balasan pengajuan belum dibaca" />
            )}
          </button>
        ))}
        <div className="side-bottom">
          <button className="nav-item" onClick={() => setLogoutOpen(true)}>
            <LogOut size={19} />
            Keluar
          </button>
        </div>
      </aside>
      <main>
        <header>
          <div className="mobile-brand">
            <WebsiteLogo />
          </div>
          <div>
            <p className="crumb">
              {user.role === "admin"
                ? "Admin Panel"
                : "Selamat datang kembali,"}
            </p>
            <h1>
              {user.role === "admin"
                ? nav.find((x) => x[0] === page)?.[1]
                : user.name.split(" ")[0] + "! 👋"}
            </h1>
          </div>
          <div className="header-actions">
            <button
              className="icon-btn mobile-logout"
              onClick={() => setLogoutOpen(true)}
              aria-label="Keluar dari akun"
              title="Keluar"
            >
              <LogOut size={19} />
            </button>
            <button
              className="icon-btn"
              onClick={openNotifications}
              aria-label="Notifikasi"
            >
              <Bell size={20} />
              {notifications.some((item) => !item.read_at) && <i />}
            </button>
            {notificationsOpen && (
              <NotificationPanel
                notifications={notifications}
                onClose={() => setNotificationsOpen(false)}
              />
            )}
            <button
              type="button"
              className="avatar header-avatar-btn"
              onClick={() =>
                setPage(user.role === "admin" ? "settings" : "profile")
              }
              aria-label="Lihat profil"
              title="Profil"
            >
              <ProfilePhoto src={user.photo_path || user.photo_url} initials={user.initials} alt={user.name} className="avatar table-photo" />
            </button>
          </div>
        </header>
        {content}
        {(page === "profile" || (user.role === "admin" && page === "settings")) && (
          <SiteFooter />
        )}
      </main>
      <nav className={"bottom-nav" + (nav.length > 5 ? " compact" : "")}>
        {nav.map(([id, label, Icon]) => (
          <button
            className={page === id ? "active" : ""}
            onClick={() => setPage(id)}
            key={id}
          >
            <Icon size={nav.length > 5 ? 17 : 20} />
            {user.role === "admin" && id === "requests" && (
              <PendingRequestBadge count={pendingRequests.count} />
            )}
            {user.role === "intern" && id === "leave" && (
              <PendingRequestBadge count={requestReplies.count} label="balasan pengajuan belum dibaca" />
            )}
            <span>{label}</span>
          </button>
        ))}
      </nav>
      {toast && (
        <div className={"toast " + toast.type}>
          {toast.type === "error" ? (
            <AlertCircle size={18} />
          ) : (
            <Check size={18} />
          )}
          {toast.message}
        </div>
      )}
      {logoutOpen && (
        <ConfirmDialog
          icon={<LogOut size={23} />}
          title="Keluar dari akun?"
          message="Sesi Anda akan diakhiri dari perangkat ini."
          confirmLabel="Ya, keluar"
          onCancel={() => setLogoutOpen(false)}
          onConfirm={logout}
        />
      )}
    </div>
  );
}
function Login({ onLogin }) {
  const [admin, setAdmin] = useState(false),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [forgotMode, setForgotMode] = useState(false),
    [forgotSent, setForgotSent] = useState(false),
    [forgotLoading, setForgotLoading] = useState(false),
    [forgotError, setForgotError] = useState("");
  const [loginFeedback, setLoginFeedback] = useState(null);
  const loginBusy = useRef(false);
  const pendingProfile = useRef(null);
  const continueLogin = () => {
    if (pendingProfile.current) {
      const profile = pendingProfile.current;
      pendingProfile.current = null;
      onLogin(profile);
    } else {
      setLoginFeedback(null);
    }
  };
  const submitForgot = async (e) => {
    e.preventDefault();
    if (!supabase) {
      setForgotError("Reset kata sandi hanya tersedia saat Supabase terhubung.");
      return;
    }
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    setForgotLoading(true);
    setForgotError("");
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(
      email,
      { redirectTo: window.location.origin },
    );
    setForgotLoading(false);
    if (resetError) {
      setForgotError(resetError.message);
      return;
    }
    setForgotSent(true);
  };
  const submit = async (e) => {
    e.preventDefault();
    if (loginBusy.current || pendingProfile.current) return;
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email")).trim().toLowerCase();
    const password = String(form.get("password"));
    loginBusy.current = true;
    setLoading(true);
    setError("");
    setLoginFeedback({ phase: "loading" });
    try {
      let profile;
      if (!supabase) {
        if (!demoEnabled) {
          throw new Error(
            "Konfigurasi Supabase belum tersedia. Mode demo dinonaktifkan pada produksi.",
          );
        }
        profile = getDemoAccounts().find(
          (account) =>
            account.email.toLowerCase() === email && account.password === password,
        );
        if (!profile) {
          throw new Error(
            "Email atau kata sandi tidak sesuai. Periksa kembali dan coba lagi.",
          );
        }
      } else {
        const { data, error: authError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (authError) throw authError;
        const { data: foundProfile, error: profileError } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", data.user.id)
          .single();
        if (profileError || !foundProfile?.is_active || hasInternshipEnded(foundProfile, jakartaToday())) {
          await supabase.auth.signOut();
          if (profileError) throw profileError;
          throw new Error(
            "Profil tidak aktif atau belum tersedia. Hubungi pembimbing Anda.",
          );
        }
        profile = foundProfile;
      }
      if (profile.is_active === false || hasInternshipEnded(profile, jakartaToday())) {
        throw new Error("Akun sudah nonaktif atau masa magang telah selesai. Hubungi pembimbing.");
      }
      if (
        (admin && profile.role !== "admin") ||
        (!admin && profile.role !== "intern")
      ) {
        if (supabase) await supabase.auth.signOut();
        throw new Error(
          "Akun tidak sesuai portal yang dipilih. Pilih Anak magang atau Admin/pembimbing sesuai akun Anda.",
        );
      }
      const photoPath = getPhotoPath(profile.photo_url || "");
      pendingProfile.current = {
        ...profile,
        ...(supabase
          ? {
              photo_path: photoPath,
              photo_url: await getSignedPhotoUrl(photoPath),
            }
          : {}),
        initials: profile.name
          .split(" ")
          .map((part) => part[0])
          .slice(0, 2)
          .join("")
          .toUpperCase(),
      };
      setLoginFeedback({ phase: "success", name: profile.name });
    } catch (loginError) {
      const message = loginErrorMessage(loginError);
      setError(message);
      setLoginFeedback({ phase: "error", message });
    } finally {
      loginBusy.current = false;
      setLoading(false);
    }
  };
  return (
    <div className="login">
      <section className="login-copy">
        <div className="brand">
          <WebsiteLogo />
          <BrandName />
        </div>
        <div>
          <span className="eyebrow">SISTEM ABSENSI MAGANG</span>
          <h1>
            Hadir tepat waktu,
            <br />
            <em>bertumbuh setiap hari.</em>
          </h1>
          <p>
            Kelola kehadiran magang dengan cepat, aman, dan modern melalui QR
            Code.
          </p>
        </div>
        <div className="quote">
          “Disiplin adalah jembatan antara tujuan dan pencapaian.”
        </div>
      </section>
      <section className="login-form">
        <div className="login-card">
          <div className="brand login-card-brand">
            <WebsiteLogo />
            <BrandName />
          </div>
          {forgotMode ? (
            <>
              <span className="eyebrow">LUPA KATA SANDI</span>
              <h2>Reset kata sandi</h2>
              {forgotSent ? (
                <>
                  <p>
                    Link reset kata sandi sudah dikirim. Periksa inbox atau
                    folder spam email Anda, lalu ikuti tautan tersebut untuk
                    membuat kata sandi baru.
                  </p>
                  <button
                    type="button"
                    className="primary full"
                    onClick={() => {
                      setForgotMode(false);
                      setForgotSent(false);
                    }}
                  >
                    Kembali ke halaman masuk
                  </button>
                </>
              ) : (
                <>
                  <p>
                    Masukkan email akun Anda, kami akan mengirimkan tautan
                    untuk membuat kata sandi baru.
                  </p>
                  <form onSubmit={submitForgot} autoComplete="off">
                    <label>
                      Email
                      <input name="email" type="email" required />
                    </label>
                    {forgotError && <p className="error">{forgotError}</p>}
                    <button disabled={forgotLoading} className="primary full">
                      {forgotLoading ? "Mengirim..." : "Kirim link reset"}
                    </button>
                  </form>
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => {
                      setForgotMode(false);
                      setForgotError("");
                    }}
                  >
                    Kembali ke halaman masuk
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              <span className="eyebrow">
                {admin ? "PORTAL PEMBIMBING" : "SELAMAT DATANG"}
              </span>
              <h2>Masuk ke akun Anda</h2>
              <p>Gunakan akun terdaftar untuk melanjutkan.</p>
              <form onSubmit={submit} autoComplete="off">
                <label>
                  Email atau username
                  <input
                    name="email"
                    type="email"
                    autoComplete="off"
                    required
                  />
                </label>
                <label>
                  Kata sandi
                  <PasswordInput
                    name="password"
                    autoComplete="new-password"
                    required
                  />
                </label>
                {error && <p className="error" role="alert">{error}</p>}
                <button disabled={loading} className="primary full">
                  {loading ? "Memverifikasi..." : "Masuk"}{" "}
                  <ChevronLeft className="rotate" size={18} />
                </button>
              </form>
              <button
                type="button"
                className="text-btn"
                onClick={() => setForgotMode(true)}
              >
                Lupa kata sandi?
              </button>
              <div className="role-switch" aria-label="Pilih portal login">
                <button
                  type="button"
                  className={!admin ? "active" : ""}
                  onClick={() => setAdmin(false)}
                >
                  <ChevronLeft size={16} /> Anak magang
                </button>
                <button
                  type="button"
                  className={admin ? "active" : ""}
                  onClick={() => setAdmin(true)}
                >
                  Admin/pembimbing <ChevronRight size={16} />
                </button>
              </div>
              <small className="secure">
                <ShieldCheck size={14} /> Koneksi aman dan terlindungi
              </small>
            </>
          )}
        </div>
        <section className="login-mobile-note" aria-label="Semangat magang">
          <p>
            Hadir tepat waktu,
            <br />
            <strong>bertumbuh setiap hari.</strong>
          </p>
          <small>Sistem absensi magang &middot; CAH MAGANG</small>
        </section>
      </section>
      <SiteFooter />
      {loginFeedback && (
        <LoginFeedback {...loginFeedback} onContinue={continueLogin} />
      )}
    </div>
  );
}
function ResetPassword({ onDone, flash }) {
  const [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = form.get("password"),
      confirm = form.get("confirm");
    if (password !== confirm) {
      setError("Konfirmasi kata sandi tidak sama.");
      return;
    }
    setSaving(true);
    setError("");
    const { error: updateError } = await supabase.auth.updateUser({
      password,
    });
    if (updateError) {
      setError(updateError.message);
      setSaving(false);
      return;
    }
    await supabase.auth.signOut();
    setSaving(false);
    flash(
      "Kata sandi berhasil diperbarui, silakan masuk dengan kata sandi baru.",
    );
    onDone();
  };
  return (
    <div className="login">
      <section className="login-copy">
        <div className="brand">
          <WebsiteLogo />
          <BrandName />
        </div>
        <div>
          <span className="eyebrow">RESET KATA SANDI</span>
          <h1>
            Buat kata sandi
            <br />
            <em>baru untuk akun Anda.</em>
          </h1>
        </div>
      </section>
      <section className="login-form">
        <div className="login-card">
          <div className="brand login-card-brand">
            <WebsiteLogo />
            <BrandName />
          </div>
          <span className="eyebrow">KATA SANDI BARU</span>
          <h2>Atur ulang kata sandi</h2>
          <p>Kata sandi minimal 6 karakter.</p>
          <form onSubmit={submit} autoComplete="off">
            <label>
              Kata sandi baru
              <PasswordInput
                name="password"
                minLength="6"
                autoComplete="new-password"
                required
              />
            </label>
            <label>
              Konfirmasi kata sandi
              <PasswordInput
                name="confirm"
                minLength="6"
                autoComplete="new-password"
                required
              />
            </label>
            {error && <p className="error">{error}</p>}
            <button disabled={saving} className="primary full">
              {saving ? "Menyimpan..." : "Simpan kata sandi baru"}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
function InternPage({
  page,
  nav,
  user,
  attendance,
  setAttendance,
  flash,
  updateUser,
  requestReplies,
}) {
  const [currentDay, setCurrentDay] = useState(jakartaToday);
  const [scanSession, setScanSession] = useState(null);
  const scanRequestBusy = useRef(false);
  const record = attendance.find((x) => x.date === currentDay);
  useEffect(() => {
    const update = () => setCurrentDay(jakartaToday());
    const timer = window.setInterval(update, 15000);
    window.addEventListener("focus", update);
    return () => { clearInterval(timer); window.removeEventListener("focus", update); };
  }, []);
  useEffect(() => { if (page !== "scan") setScanSession(null); }, [page]);
  const [scanSuccess, setScanSuccess] = useState(null);
  const closeScanSuccess = useCallback(() => setScanSuccess(null), []);
  const [attendanceLoading, setAttendanceLoading] = useState(!!supabase);
  const [attendanceError, setAttendanceError] = useState("");
  const [attendanceRevision, setAttendanceRevision] = useState(0);
  useEffect(() => {
    if (!supabase || !user.id) return;
    let disposed = false;
    let request = 0;
    let controller;
    const load = async () => {
      controller?.abort();
      controller = new AbortController();
      const current = ++request;
      setAttendanceLoading(true);
      setAttendanceError("");
      try {
        const data = await fetchAllPages(() => supabase.from("attendance").select("date,check_in,check_out,status").eq("user_id", user.id).order("date", { ascending: false }), controller.signal);
        if (disposed || current !== request) return;
        setAttendance(data.map((row) => ({ ...row, check_in: row.check_in ? formatTime(row.check_in) : null, check_out: row.check_out ? formatTime(row.check_out) : null })));
      } catch {
        if (!disposed && current === request) setAttendanceError("Absensi belum dapat dimuat. Periksa koneksi dan coba lagi.");
      } finally {
        if (!disposed && current === request) setAttendanceLoading(false);
      }
    };
    load();
    const channel = supabase.channel("intern-attendance-" + user.id).on("postgres_changes", { event: "*", schema: "public", table: "attendance", filter: "user_id=eq." + user.id }, load).subscribe();
    return () => { disposed = true; controller?.abort(); supabase.removeChannel(channel); };
  }, [user.id, attendanceRevision]);
  const startScan = (action) => {
    if (attendanceLoading || attendanceError || !canScanAction(record, action)) return;
    setScanSession({ action, date: currentDay });
    nav("scan");
  };
  const processScan = async (token, location, session) => {
    if (scanRequestBusy.current) return false;
    if (
      !session ||
      session.date !== jakartaToday() ||
      attendanceLoading ||
      attendanceError ||
      !canScanAction(record, session.action)
    ) {
      flash(
        "Absensi belum dapat diproses. Periksa status hari ini atau hubungi pembimbing.",
        "error",
      );
      return false;
    }
    scanRequestBusy.current = true;
    try {
      if (supabase) {
        const { data, error } = await supabase.rpc("scan_attendance", {
          qr_token: token,
          scan_latitude: location?.latitude,
          scan_longitude: location?.longitude,
          scan_action: session.action,
          scan_date: session.date,
        });
        if (error) {
          const message =
            error.code === "PGRST202"
              ? "Layanan scan perlu diperbarui. Hubungi pembimbing."
              : error.message;
          flash(message, "error");
          saveFailureNotification(message).catch(() => {});
          return false;
        }
        setAttendance((a) => [
          {
            date: data.date,
            check_in: data.check_in
              ? new Intl.DateTimeFormat("id-ID", {
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                  timeZone: "Asia/Jakarta",
                }).format(new Date(data.check_in))
              : null,
            check_out: data.check_out
              ? new Intl.DateTimeFormat("id-ID", {
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                  timeZone: "Asia/Jakarta",
                }).format(new Date(data.check_out))
              : null,
            status: data.status,
          },
          ...a.filter((x) => x.date !== data.date),
        ]);
        setScanSuccess({
          checkout: session.action === "check_out",
          time: formatTime(
            session.action === "check_out" ? data.check_out : data.check_in,
          ),
        });
        nav("dashboard");
        return true;
      }
      const now = getTime();
      setAttendance((a) => applyDemoScan(a, session.date, session.action, now));
      setScanSuccess({ checkout: session.action === "check_out", time: now });
      nav("dashboard");
      return true;
    } catch {
      flash(
        "Scan belum dapat dipastikan. Periksa koneksi dan status absensi sebelum mencoba kembali.",
        "error",
      );
      setAttendanceRevision((value) => value + 1);
      return false;
    } finally {
      scanRequestBusy.current = false;
    }
  };
  let content;
  if ((page === "scan" || page === "dashboard") && attendanceLoading) {
    content = <><Skeleton variant="cards" label="Memuat status absensi..." /><Skeleton variant="table" label="Memuat aktivitas..." /></>;
  } else if ((page === "scan" || page === "dashboard") && attendanceError) {
    content = <DataLoadError message={attendanceError} loading={false} onRetry={() => setAttendanceRevision((value) => value + 1)} />;
  } else if (page === "scan" && (!scanSession || scanSession.date !== currentDay || !canScanAction(record, scanSession.action))) {
    content = <div className="panel"><h2>Pilih jenis absensi</h2><p>{attendanceDisplayState(record).description}</p><AttendanceScanActions record={record} onStart={startScan} /><button className="outline" onClick={() => nav("dashboard")}>Kembali ke beranda</button></div>;
  } else if (page === "scan") {
    content = (
      <Scanner
        key={`${scanSession.date}:${scanSession.action}`}
        session={scanSession}
        onDone={processScan}
        onCancel={() => nav("dashboard")}
      />
    );
  } else if (page === "history") {
    content = <History data={attendance} user={user} loading={attendanceLoading} loadError={attendanceError} />;
  } else if (page === "leave") {
    content = <LeaveRequests user={user} flash={flash} requestReplies={requestReplies} />;
  } else if (page === "profile") {
    content = (
      <Profile
        user={user}
        updateUser={updateUser}
        attendance={attendance}
        attendanceLoading={attendanceLoading}
        attendanceError={attendanceError}
      />
    );
  } else {
    content = (
      <InternDashboard
        onStartScan={startScan}
        user={user}
        record={record}
        nav={nav}
        attendance={attendance}
      />
    );
  }
  return (
    <>
      {content}
      {scanSuccess && (
        <AttendanceSuccess
          {...scanSuccess}
          name={user.name}
          onClose={closeScanSuccess}
        />
      )}
    </>
  );
}
function Scanner({ session, onDone, onCancel }) {
  const [retryScan, setRetryScan] = useState(false);
  const [processing, setProcessing] = useState(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const [error, setError] = useState(""),
    [userLocation, setUserLocation] = useState(null),
    [requesting, setRequesting] = useState(false),
    [cameraReady, setCameraReady] = useState(false);
  const scanner = useRef(),
    busy = useRef(false),
    locationRef = useRef(null);
  const activateLocation = async () => {
    if (!window.isSecureContext && window.location.hostname !== "localhost") {
      setError("Lokasi dan kamera hanya dapat digunakan melalui HTTPS.");
      return;
    }
    if (!navigator.geolocation || !navigator.mediaDevices?.getUserMedia) {
      setError("Browser ini tidak mendukung GPS atau kamera.");
      return;
    }
    setRequesting(true);
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      stream.getTracks().forEach((track) => track.stop());
      setCameraReady(true);
    } catch {
      setError(
        "Izin kamera ditolak. Izinkan Kamera untuk situs ini pada pengaturan browser.",
      );
      setRequesting(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const next = {
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
        };
        locationRef.current = next;
        setUserLocation(next);
        setRequesting(false);
      },
      (e) => {
        const message =
          e.code === 1
            ? "Izin lokasi ditolak. Izinkan Lokasi untuk situs ini pada pengaturan browser."
            : e.code === 2
              ? "GPS/lokasi perangkat belum aktif atau sinyal belum tersedia. Nyalakan Lokasi perangkat lalu coba lagi."
              : "Lokasi terlalu lama ditemukan. Pastikan GPS aktif, lalu coba lagi.";
        setError(message);
        setRequesting(false);
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  };
  useEffect(() => {
    if (!userLocation || !cameraReady) return;
    let disposed = false;
    const html5Qrcode = new Html5Qrcode("qr-reader");
    scanner.current = html5Qrcode;
    // Paksa kamera belakang secara eksplisit. Tanpa constraint ini, browser
    // kadang memilih kamera depan (urutan enumerasi kamera berbeda-beda
    // per perangkat), jadi tidak bisa mengandalkan pemilihan otomatis library.
    const started = html5Qrcode
      .start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        async (decoded) => {
          if (disposed || busy.current) return;
          busy.current = true;
          setProcessing(true);
          try {
            html5Qrcode.pause(true);
            const success = await onDoneRef.current(decoded, locationRef.current, session);
            if (disposed) return;
            if (success) {
              if (html5Qrcode.isScanning) await html5Qrcode.stop();
            } else {
              setRetryScan(true);
            }
          } catch {
            if (!disposed) { setError("Scan belum berhasil. Periksa status absensi sebelum mencoba kembali."); setRetryScan(true); }
          } finally {
            if (!disposed) setProcessing(false);
          }
        },
        () => {},
      )
      .catch(() => { if (!disposed) setError("Tidak dapat membuka kamera belakang. Kembali lalu coba lagi."); });
    return () => {
      disposed = true;
      started.then(async () => {
        try {
          if (html5Qrcode.isScanning) await html5Qrcode.stop();
        } catch {}
        try {
          html5Qrcode.clear();
        } catch {}
      });
    };
  }, [userLocation, cameraReady]);
  return (
    <div className={`scanner-page scan-${session.action}`}>
      <button className="back" onClick={onCancel} disabled={processing}>
        <ChevronLeft size={20} /> Kembali
      </button>
      <div className="scanner-copy">
        <span className="eyebrow">{session.action === "check_out" ? "ABSEN PULANG" : "ABSEN MASUK"}</span>
        <h2>{session.action === "check_out" ? "Scan Absen Pulang" : "Scan Absen Masuk"}</h2>
        <p>Tekan tombol untuk mengizinkan lokasi dan kamera.</p>
      </div>
      <button
        className={
          "primary full location-button " +
          (userLocation ? "location-ready" : "")
        }
        onClick={activateLocation}
        disabled={requesting || Boolean(userLocation)}
      >
        {userLocation ? (
          <>
            <Check size={17} /> Lokasi aktif — kamera terbuka
          </>
        ) : (
          <>
            <MapPin size={17} />
            {requesting
              ? "Meminta izin perangkat..."
              : "Aktifkan lokasi & kamera"}
          </>
        )}
      </button>
      <div className="reader-wrap">
        {userLocation && cameraReady ? (
          <div id="qr-reader" />
        ) : (
          <div className="camera-placeholder">
            <Camera size={28} />
            <b>Kamera siap digunakan</b>
            <span>
              Tekan tombol di atas untuk memberi izin lokasi dan kamera.
            </span>
          </div>
        )}
      </div>
      {error && <p className="error">{error}</p>}
      {processing && <p role="status">Menyimpan absensi...</p>}
      {retryScan && <button className="outline" onClick={() => {
        try { scanner.current?.resume(); busy.current = false; setRetryScan(false); setError(""); }
        catch { setError("Kamera belum siap. Kembali lalu buka scan lagi."); }
      }}>Coba scan lagi</button>}
      <p className="scanner-tip">
        <MapPin size={16} /> Pemindaian hanya menggunakan kamera perangkat.
      </p>
    </div>
  );
}
function History({ data, user, loading = false, loadError = "" }) {
  const [historyDate, setHistoryDate] = useState(""),
    [historyMonth, setHistoryMonth] = useState(""),
    [historyStatus, setHistoryStatus] = useState("Semua");
  const rows = [...data]
    .filter((x) =>
      historyDate
        ? x.date === historyDate
        : !historyMonth || x.date.startsWith(historyMonth),
    )
    .filter((x) => historyStatus === "Semua" || x.status === historyStatus)
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
      <AttendanceCalendar client={supabase} user={user} data={data} />
      <div className="panel table-panel">
        <div className="panel-heading">
          <div>
            <h2>Riwayat Absensi</h2>
            <p>Catatan kehadiran magang Anda</p>
          </div>
        </div>
        <div className="history-filters">
          <input
            type="date"
            value={historyDate}
            onChange={(event) => {
              setHistoryDate(event.target.value);
              if (event.target.value) setHistoryMonth("");
            }}
            aria-label="Filter tanggal absensi"
          />
          <input
            type="month"
            value={historyMonth}
            onChange={(event) => {
              setHistoryMonth(event.target.value);
              if (event.target.value) setHistoryDate("");
            }}
            aria-label="Filter bulan absensi"
          />
          <select
            value={historyStatus}
            onChange={(event) => setHistoryStatus(event.target.value)}
            aria-label="Filter status absensi"
          >
            <option>Semua</option>
            <option>Hadir</option>
            <option>Terlambat</option>
            <option>Izin</option>
            <option>Sakit</option>
            <option>Alpa</option>
          </select>
        </div>
        {loading ? <Skeleton variant="table" label="Memuat riwayat absensi..." /> : loadError ? <p className="error" role="alert">{loadError}</p> : rows.length ? (
          <>
            <AttendanceCards
              rows={rows.map((row) => ({
                ...user,
                ...row,
                in: row.check_in,
                out: row.check_out,
              }))}
            />
            <table className="attendance-desktop-table">
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Jam Masuk</th>
                  <th>Jam Pulang</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((x, i) => (
                  <tr key={i}>
                    <td>
                      <b>{formatDate(x.date)}</b>
                    </td>
                    <td>{x.check_in || "-"}</td>
                    <td>{x.check_out || "-"}</td>
                    <td>
                      <StatusBadge status={x.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <EmptyState icon={historyDate || historyMonth || historyStatus !== "Semua" ? Search : CalendarDays}
            title={historyDate || historyMonth || historyStatus !== "Semua" ? "Absensi tidak ditemukan" : "Belum ada riwayat absensi"}
            description="Catatan kehadiran Anda akan tampil di sini. Jika memakai filter, coba pilih tanggal atau status lain."
            actionLabel={historyDate || historyMonth || historyStatus !== "Semua" ? "Hapus filter" : undefined}
            onAction={() => { setHistoryDate(""); setHistoryMonth(""); setHistoryStatus("Semua"); }} />
        )}
      </div>
    </>
  );
}
function Profile({ user, updateUser, attendance, attendanceLoading, attendanceError }) {
  const [profile, setProfile] = useState(user),
    [open, setOpen] = useState(false),
    [saving, setSaving] = useState(false),
    [photoName, setPhotoName] = useState(""),
    [viewingPhoto, setViewingPhoto] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setSaving(true);
    let photoPath = profile.photo_path || getPhotoPath(profile.photo_url || ""),
      photoUrl = profile.photo_url || "",
      file = form.get("photo");
    if (file instanceof File && file.size) {
      try {
        await validateProfilePhoto(file);
      } catch (error) {
        showAppMessage(error.message, "error");
        setSaving(false);
        return;
      }
      const path = `${user.id}/profile-${crypto.randomUUID()}`;
      const { error } = await supabase.storage
        .from("profile-photos")
        .upload(path, file, { contentType: file.type });
      if (error) {
        showAppMessage(error.message, "error");
        setSaving(false);
        return;
      }
      photoPath = path;
      photoUrl = await getSignedPhotoUrl(path);
    }
    const body = {
      name: form.get("name"),
      email: form.get("email"),
      password: form.get("password"),
      photo_url: photoPath,
    };
    const { error } = await supabase.functions.invoke("update-own-profile", {
      body,
    });
    setSaving(false);
    if (error) {
      showAppMessage(error.message || "Profil tidak dapat diperbarui", "error");
      return;
    }
    setProfile((p) => ({
      ...p,
      ...body,
      photo_path: photoPath,
      photo_url: photoUrl,
      initials: body.name
        .split(" ")
        .map((x) => x[0])
        .slice(0, 2)
        .join("")
        .toUpperCase(),
    }));
    updateUser({
      name: body.name,
      email: body.email,
      photo_path: photoPath,
      photo_url: photoUrl,
      initials: body.name
        .split(" ")
        .map((part) => part[0])
        .slice(0, 2)
        .join("")
        .toUpperCase(),
    });
    setOpen(false);
  };
  return (
    <div className="participant-profile-page">
      <ParticipantProfile
        profile={profile}
        attendance={attendance}
        attendanceLoading={attendanceLoading}
        attendanceError={attendanceError}
        onEdit={() => setOpen(true)}
        onViewPhoto={() => setViewingPhoto(true)}
      />
      {open && (
        <div className="modal-backdrop">
          <form className="modal profile-edit-modal" onSubmit={submit}>
            <button
              type="button"
              className="modal-close"
              onClick={() => setOpen(false)}
            >
              <X size={20} />
            </button>
            <h2>Edit Profil</h2>
            <p>Ubah data dan foto profil Anda.</p>
            <label>
              Nama lengkap
              <input name="name" defaultValue={profile.name} required />
            </label>
            <label>
              Email
              <input
                type="email"
                name="email"
                defaultValue={profile.email}
                required
              />
            </label>
            <label>
              Foto profil
              <input
                name="photo"
                type="file"
                accept="image/*"
                onChange={(e) => setPhotoName(e.target.files?.[0]?.name || "")}
              />
              <small>{photoName || "Pilih file gambar, maksimal 5 MB."}</small>
            </label>
            <label>
              Kata sandi baru <small>(kosongkan jika tidak diubah)</small>
              <PasswordInput name="password" minLength="6" />
            </label>
            <button disabled={saving} className="primary full">
              {saving ? "Menyimpan..." : "Simpan perubahan"}
            </button>
          </form>
        </div>
      )}
      {viewingPhoto && (
        <PhotoViewerModal
          intern={profile}
          onClose={() => setViewingPhoto(false)}
        />
      )}
    </div>
  );
}
function AdminPage({ page, nav, flash, pendingRequests }) {
  const [now, setNow] = useState(() => new Date());
  const currentToday = jakartaToday(now);
  const [rows, setRows] = useState(() => (supabase ? [] : getDemoRows()));
  const [loading, setLoading] = useState(!!supabase);
  const [loadError, setLoadError] = useState("");
  const [attendanceDate, setAttendanceDate] = useState(currentToday);
  const [loadedDate, setLoadedDate] = useState(null);
  const [workEndTime, setWorkEndTime] = useState(() =>
    supabase ? null : getWorkEndTime(),
  );
  const selectedDate = page === "monitor" ? attendanceDate : currentToday;
  const sequence = useRef(0);
  const controller = useRef(null);
  const load = useCallback(
    async (date = selectedDate) => {
      const request = ++sequence.current;
      controller.current?.abort();
      if (!supabase) {
        setRows(getDemoRows());
        setWorkEndTime(getWorkEndTime());
        setLoadedDate(date);
        return;
      }
      const abort = new AbortController();
      controller.current = abort;
      setLoading(true);
      setLoadError("");
      try {
        const [profiles, attendances, settingsResult] = await Promise.all([
          fetchAllPages(
            () =>
              supabase
                .from("profiles")
                .select(
                  "id,name,email,role,photo_url,university,major,internship_start,internship_end,is_active",
                )
                .order("name")
                .order("id"),
            abort.signal,
          ),
          fetchAllPages(
            () =>
              supabase
                .from("attendance")
                .select("user_id,check_in,check_out,status")
                .eq("date", date)
                .order("user_id"),
            abort.signal,
          ),
          supabase
            .from("system_settings")
            .select("work_end_time")
            .eq("id", 1)
            .maybeSingle()
            .abortSignal(abort.signal),
        ]);
        const endTime =
          !settingsResult.error && settingsResult.data?.work_end_time
            ? String(settingsResult.data.work_end_time).slice(0, 5)
            : null;
        const byUser = new Map(attendances.map((a) => [a.user_id, a]));
        // Keep legacy non-admin profiles visible, as in the participant list.
        const nextRows = await Promise.all(
          profiles
            .filter((p) => p.role !== "admin")
            .map(async (p) => {
              const a = byUser.get(p.id);
              return {
                ...p,
                photo_path: getPhotoPath(p.photo_url),
                photo_url: await getSignedPhotoUrl(p.photo_url),
                initials: p.name
                  .split(" ")
                  .map((x) => x[0])
                  .slice(0, 2)
                  .join("")
                  .toUpperCase(),
                university: p.university || "",
                major: p.major || "",
                check_in: a?.check_in || null,
                check_out: a?.check_out || null,
                in: formatTime(a?.check_in),
                out: formatTime(a?.check_out),
                checkoutPending: Boolean(a?.check_in && !a?.check_out),
                checkoutEarly: Boolean(
                  a?.check_out &&
                  endTime &&
                  timeOfDayJakarta(a.check_out) < endTime,
                ),
                status: a?.status || (p.is_active ? "Belum Absen" : "Nonaktif"),
              };
            }),
        );
        if (request !== sequence.current || abort.signal.aborted) return;
        setRows(nextRows);
        setWorkEndTime(endTime);
        setLoadedDate(date);
      } catch (error) {
        if (request !== sequence.current || abort.signal.aborted) return;
        setLoadError(error.message || "Data admin belum dapat dimuat.");
      } finally {
        if (request === sequence.current && !abort.signal.aborted)
          setLoading(false);
      }
    },
    [selectedDate],
  );
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = window.setInterval(tick, 15000);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, []);
  useEffect(() => {
    load();
    const channel = supabase
      ?.channel("admin-live-attendance")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "attendance" },
        () => load(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        () => load(),
      )
      .subscribe();
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    const timer = window.setInterval(onVisible, 30000);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      sequence.current++;
      controller.current?.abort();
      clearInterval(timer);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
      if (channel) supabase.removeChannel(channel);
    };
  }, [load]);
  useEffect(() => {
    if (page !== "monitor") setAttendanceDate(currentToday);
  }, [page, currentToday]);
  const dataLoading = loading || (!loadError && loadedDate !== selectedDate);
  if (page === "qr") return <QrGenerator flash={flash} />;
  if (page === "monitor")
    return (
      <Monitoring
        rows={rows}
        loading={dataLoading}
        loadError={loadError}
        onRetry={() => load()}
        attendanceDate={attendanceDate}
        onAttendanceDateChange={setAttendanceDate}
      />
    );
  if (page === "interns")
    return (
      <Interns
        rows={rows}
        loading={dataLoading}
        loadError={loadError}
        onRetry={() => load()}
        refresh={load}
        flash={flash}
      />
    );
  if (page === "requests")
    return (
      <AdminWorkflows
        rows={rows}
        pendingRequests={pendingRequests}
        refresh={() => load()}
        flash={flash}
      />
    );
  if (page === "reports")
    return <AttendanceReports client={supabase} flash={flash} />;
  if (page === "settings") return <SettingsPage />;
  return (
    <AdminDashboard
      rows={rows}
      nav={nav}
      loading={dataLoading}
      error={loadError}
      onRetry={() => load()}
      client={supabase}
      now={now}
      today={currentToday}
      workEndTime={workEndTime}
      pendingRequests={pendingRequests}
    />
  );
}
function TablePagination({ page, totalItems, pageSize = 10, onChange }) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) return null;
  const activePage = Math.min(page, totalPages);
  return (
    <div className="table-pagination" aria-label="Navigasi halaman tabel">
      <small>
        Menampilkan {(activePage - 1) * pageSize + 1}–
        {Math.min(activePage * pageSize, totalItems)} dari {totalItems} data
      </small>
      <div>
        <button
          className="outline"
          disabled={activePage === 1}
          onClick={() => onChange(activePage - 1)}
        >
          Sebelumnya
        </button>
        <span>Halaman {activePage} / {totalPages}</span>
        <button
          className="outline"
          disabled={activePage === totalPages}
          onClick={() => onChange(activePage + 1)}
        >
          Berikutnya
        </button>
      </div>
    </div>
  );
}
function DataLoadError({ message, loading, onRetry }) {
  if (!message) return null;
  return (
    <div className="data-load-error" role="alert">
      <span>Data tidak dapat dimuat: {message}</span>
      <button className="outline" disabled={loading} onClick={onRetry}>
        {loading ? "Memuat..." : "Coba lagi"}
      </button>
    </div>
  );
}
function PhotoViewerModal({ intern, onClose }) {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);
  return (
    <div
      className="modal-backdrop photo-viewer-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="photo-viewer"
        role="dialog"
        aria-modal="true"
        aria-label={`Foto profil ${intern.name}`}
      >
        <button type="button" className="modal-close" onClick={onClose} aria-label="Tutup foto">
          <X size={20} />
        </button>
        <ProfilePhoto src={intern.photo_path || intern.photo_url} alt={`Foto profil ${intern.name}`} initials={intern.initials} />
        <p>{intern.name}</p>
      </section>
    </div>
  );
}
function QrGenerator({ flash }) {
  const [token, setToken] = useState(""),
    [location, setLocation] = useState(null),
    [locationError, setLocationError] = useState(""),
    [loading, setLoading] = useState(!!supabase);
  const getLocation = () => {
    if (!navigator.geolocation) {
      setLocationError("Perangkat tidak mendukung GPS.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocation({
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
        });
        setLocationError("");
      },
      () =>
        setLocationError("Aktifkan izin lokasi saat pembimbing membuat QR."),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  };
  useEffect(() => {
    getLocation();
    if (!supabase) {
      setToken("DEMO-QR-MEJA-ABSENSI");
      setLoading(false);
      return;
    }
    supabase
      .from("qr_sessions")
      .select("token")
      .eq("is_static", true)
      .eq("is_active", true)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) flash(error.message, "error");
        if (data) setToken(data.token);
        setLoading(false);
      });
  }, []);
  const createPrintedQr = async () => {
    if (!location) {
      getLocation();
      flash("Izinkan lokasi terlebih dahulu, lalu klik buat QR lagi.", "error");
      return;
    }
    const next = crypto.randomUUID();
    if (supabase) {
      await supabase
        .from("qr_sessions")
        .update({ is_active: false })
        .eq("is_static", true)
        .eq("is_active", true);
      const { error } = await supabase.from("qr_sessions").insert({
        token: next,
        label: "QR Meja Absensi",
        is_static: true,
        expires_at: new Date(
          Date.now() + 365 * 24 * 60 * 60 * 1000,
        ).toISOString(),
        is_active: true,
        latitude: location.latitude,
        longitude: location.longitude,
        radius_m: 150,
      });
      if (error) {
        flash(error.message, "error");
        return;
      }
    }
    setToken(next);
    flash("QR Meja berhasil dibuat. Silakan cetak dan tempel di meja.");
  };
  return (
    <div className="qr-page">
      <section>
        <span className="eyebrow">QR MEJA + GEOFENCING</span>
        <h2>QR Absensi untuk Dicetak</h2>
        <p>
          QR ini dibuat di meja absensi dan berlaku satu tahun. Scan hanya
          diterima dalam radius 150 meter.
        </p>
      </section>
      <div className="qr-card">
        <div className="qr-status">
          <span className={location ? "dot" : "dot offline"} />{" "}
          {location
            ? "Lokasi meja terverifikasi"
            : "Menunggu izin lokasi pembimbing"}
        </div>
        <div className="qr-box">
          {token ? (
            <QRCodeSVG
              value={token}
              size={230}
              level="H"
              includeMargin
              imageSettings={{
                src: websiteLogoSrc,
                height: 42,
                width: 42,
                excavate: true,
              }}
            />
          ) : (
            <span>Menyiapkan QR...</span>
          )}
        </div>
        <h3>QR Meja Absensi</h3>
        <p>
          {location
            ? "Tempel QR ini pada meja absensi. Lokasi scan tetap divalidasi GPS."
            : locationError || "Meminta akses lokasi GPS..."}
        </p>
        <div className="countdown">
          <MapPin size={18} />
          <b>Radius area: 150 meter</b>
        </div>
        <div className="qr-actions">
          <button className="outline" onClick={createPrintedQr}>
            <QrCode size={17} /> Buat QR Baru
          </button>
          <button
            className="primary"
            disabled={!token || loading}
            onClick={() => window.print()}
          >
            <FileText size={17} /> Cetak QR
          </button>
        </div>
      </div>
    </div>
  );
}
function Monitoring({
  rows,
  loading,
  loadError,
  onRetry,
  attendanceDate,
  onAttendanceDateChange,
}) {
  const [q, setQ] = useState(""),
    [statusFilter, setStatusFilter] = useState("all"),
    [currentPage, setCurrentPage] = useState(1);
  const filtered = rows.filter((x) => {
    const matchesQuery = x.name.toLowerCase().includes(q.toLowerCase());
    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "absent" && x.status === "Belum Absen") ||
      (statusFilter === "late" && x.status === "Terlambat") ||
      (statusFilter === "attended" && x.in !== "-");
    return matchesQuery && matchesStatus;
  });
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const activePage = Math.min(currentPage, totalPages);
  const visibleRows = filtered.slice((activePage - 1) * pageSize, activePage * pageSize);
  useEffect(() => setCurrentPage(1), [q, statusFilter, attendanceDate]);
  return (
    <div className="panel table-panel">
      <PageHeading icon={CalendarDays} title="Monitoring Absensi"
        description="Pantau kehadiran, jam masuk, dan jam pulang peserta setiap hari."
        actions={<label className="filter">
          <CalendarDays size={16} />
          <span className="sr-only">Pilih tanggal absensi</span>
          <input
            type="date"
            value={attendanceDate}
            max={today}
            onChange={(event) => onAttendanceDateChange(event.target.value)}
            aria-label="Pilih tanggal absensi"
          />
        </label>} />
      <DataLoadError message={loadError} loading={loading} onRetry={onRetry} />
      <div className="history-filters" aria-label="Filter monitoring absensi">
        <div className="search">
          <Search size={18} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari nama anak magang..."
            aria-label="Cari anak magang"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          aria-label="Filter status absensi"
        >
          <option value="all">Semua status</option>
          <option value="absent">Belum Absen</option>
          <option value="late">Terlambat</option>
          <option value="attended">Sudah Absen</option>
        </select>
      </div>
      {!loadError && <AttendanceTable rows={visibleRows} loading={loading} emptyState={q || statusFilter !== "all" ? {
        icon: Search, title: "Peserta tidak ditemukan", description: "Coba gunakan nama atau status lain untuk melihat data peserta.",
        actionLabel: "Hapus filter", onAction: () => { setQ(""); setStatusFilter("all"); },
      } : undefined} />}
      <TablePagination
        page={activePage}
        totalItems={filtered.length}
        pageSize={pageSize}
        onChange={setCurrentPage}
      />
    </div>
  );
}
function Interns({ rows, loading, loadError, onRetry, refresh, flash }) {
  const [open, setOpen] = useState(false),
    [saving, setSaving] = useState(false),
    [deletingInProgress, setDeletingInProgress] = useState(false),
    [editing, setEditing] = useState(null),
    [deleting, setDeleting] = useState(null),
    [query, setQuery] = useState(""),
    [durationFilter, setDurationFilter] = useState("Semua"),
    [currentPage, setCurrentPage] = useState(1),
    [viewingHistory, setViewingHistory] = useState(null),
    [viewingPhoto, setViewingPhoto] = useState(null),
    [importOpen, setImportOpen] = useState(false);
  const internshipStage = (row) => {
    if (!row.internship_start && !row.internship_end) return "Tidak Diketahui";
    if (row.internship_start && row.internship_start > today) return "Belum Mulai";
    if (row.internship_end && row.internship_end < today) return "Selesai";
    return "Aktif";
  };
  const filteredRows = rows.filter((row) => {
    const searchable = [row.name, row.email, row.university, row.major]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase("id-ID");
    const matchesQuery = searchable.includes(query.toLocaleLowerCase("id-ID"));
    const matchesDuration =
      durationFilter === "Semua" || internshipStage(row) === durationFilter;
    return matchesQuery && matchesDuration;
  });
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const activePage = Math.min(currentPage, totalPages);
  const visibleRows = filteredRows.slice((activePage - 1) * pageSize, activePage * pageSize);
  useEffect(() => setCurrentPage(1), [query, durationFilter]);
  const close = () => {
    setOpen(false);
    setEditing(null);
  };
  const submit = async (e) => {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    if (!supabase) {
      const accounts = getDemoAccounts();
      if (editing) {
        const i = accounts.findIndex((x) => x.email === editing.email);
        if (i >= 0)
          accounts[i] = {
            ...accounts[i],
            name: form.name,
            university: form.university,
            major: form.major,
            internship_start: form.internship_start,
            internship_end: form.internship_end,
          };
        localStorage.setItem(demoAccountsKey, JSON.stringify(accounts));
        flash("Data anak magang diperbarui.");
        close();
        return;
      }
      if (
        accounts.some(
          (x) => x.email.toLowerCase() === form.email.trim().toLowerCase(),
        )
      ) {
        flash("Email ini sudah terdaftar. Gunakan email lain.", "error");
        return;
      }
      accounts.push({
        ...form,
        email: form.email.trim().toLowerCase(),
        role: "intern",
      });
      localStorage.setItem(demoAccountsKey, JSON.stringify(accounts));
      flash(hasInternshipEnded({ ...form, role: "intern" }, jakartaToday())
        ? "Akun ditambahkan dalam status nonaktif karena masa magang telah selesai."
        : "Akun berhasil ditambahkan dan langsung dapat login.");
      close();
      return;
    }
    setSaving(true);
    if (editing) {
      const { error } = await supabase
        .from("profiles")
        .update({
          name: form.name,
          university: form.university || null,
          major: form.major || null,
          internship_start: form.internship_start || null,
          internship_end: form.internship_end || null,
        })
        .eq("id", editing.id);
      setSaving(false);
      if (error) {
        flash(error.message, "error");
        return;
      }
      flash("Data anak magang diperbarui.");
      close();
      refresh();
      return;
    }
    const { error } = await supabase.functions.invoke("create-intern", {
      body: form,
    });
    setSaving(false);
    if (error) {
      let message = error.message || "Akun tidak dapat dibuat";
      try {
        const body = await error.context?.json();
        message = body.error || message;
      } catch {}
      flash(message, "error");
      return;
    }
    flash(
      hasInternshipEnded({ ...form, role: "intern" }, jakartaToday())
        ? "Akun ditambahkan dalam status nonaktif karena masa magang telah selesai."
        : "Akun anak magang berhasil ditambahkan dan siap digunakan untuk login.",
    );
    close();
    refresh();
  };
  const remove = async (intern) => {
    if (deletingInProgress) return;
    setDeletingInProgress(true);
    if (!supabase) {
      localStorage.setItem(
        demoAccountsKey,
        JSON.stringify(
          getDemoAccounts().filter((x) => x.email !== intern.email),
        ),
      );
      flash("Akun anak magang dihapus.");
      setDeleting(null);
      setDeletingInProgress(false);
      return;
    }
    const { error } = await supabase.functions.invoke("delete-intern", {
      body: { id: intern.id },
    });
    if (error) {
      let message = error.message || "Akun tidak dapat dihapus";
      try {
        const body = await error.context?.json();
        message = body.error || message;
      } catch {}
      flash(message, "error");
      setDeletingInProgress(false);
      return;
    }
    flash("Akun anak magang dihapus.");
    setDeleting(null);
    setDeletingInProgress(false);
    refresh();
  };
  const edit = (intern) => {
    setEditing(intern);
    setOpen(true);
  };
  const toggleActive = async (intern) => {
    if (!intern.is_active && hasInternshipEnded({ ...intern, role: "intern" }, jakartaToday())) {
      flash("Masa magang telah selesai. Perbarui tanggal selesai sebelum mengaktifkan akun kembali.", "error");
      return;
    }
    if (!supabase) {
      const accounts = getDemoAccounts();
      const i = accounts.findIndex((x) => x.email === intern.email);
      if (i >= 0) accounts[i] = { ...accounts[i], is_active: !intern.is_active };
      localStorage.setItem(demoAccountsKey, JSON.stringify(accounts));
      flash(
        intern.is_active
          ? "Akun anak magang dinonaktifkan."
          : "Akun anak magang diaktifkan kembali.",
      );
      refresh();
      return;
    }
    const { error } = await supabase
      .from("profiles")
      .update({ is_active: !intern.is_active })
      .eq("id", intern.id);
    if (error) {
      flash(error.message, "error");
      return;
    }
    flash(
      intern.is_active
        ? "Akun anak magang dinonaktifkan. Riwayat absensinya tetap tersimpan."
        : "Akun anak magang diaktifkan kembali.",
    );
    refresh();
  };
  return (
    <div className="panel table-panel">
      <div className="panel-heading">
        <div>
          <h2>Data Anak Magang</h2>
          <p>
            {loading
              ? "Memuat data..."
              : `Menampilkan ${filteredRows.length} dari ${rows.length} anak magang.`}
          </p>
        </div>
        <div className="panel-heading-actions">
          <button className="outline" onClick={() => setImportOpen(true)}>
            <FileSpreadsheet size={16} /> Import CSV/Excel
          </button>
          <button
            className="primary"
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            + Tambah Anak Magang
          </button>
        </div>
      </div>
      <DataLoadError message={loadError} loading={loading} onRetry={onRetry} />
      <div className="history-filters">
        <div className="search" aria-label="Cari anak magang">
          <Search size={18} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari nama, universitas, atau jurusan..."
            aria-label="Cari nama, universitas, atau jurusan"
          />
        </div>
        <select
          value={durationFilter}
          onChange={(event) => setDurationFilter(event.target.value)}
          aria-label="Filter masa magang"
        >
          <option value="Semua">Semua masa magang</option>
          <option value="Aktif">Sedang aktif</option>
          <option value="Belum Mulai">Belum mulai</option>
          <option value="Selesai">Sudah selesai</option>
        </select>
      </div>
      {!loadError && <AttendanceTable
        loading={loading}
        rows={visibleRows}
        onHistory={setViewingHistory}
        onEdit={edit}
        onDelete={setDeleting}
        onToggleActive={toggleActive}
        onPhotoClick={setViewingPhoto}
        showAttendance={false}
        emptyState={query || durationFilter !== "Semua" ? {
          icon: Search, title: "Peserta tidak ditemukan", description: "Coba ubah nama, universitas, atau filter masa magang.",
          actionLabel: "Hapus filter", onAction: () => { setQuery(""); setDurationFilter("Semua"); },
        } : { actionLabel: "Tambah anak magang", onAction: () => { setEditing(null); setOpen(true); } }}
      />}
      <TablePagination
        page={activePage}
        totalItems={filteredRows.length}
        pageSize={pageSize}
        onChange={setCurrentPage}
      />
      {open && (
        <div className="modal-backdrop">
          <form className="modal" key={editing?.id || "new"} onSubmit={submit}>
            <button type="button" className="modal-close" onClick={close}>
              <X size={20} />
            </button>
            <h2>{editing ? "Edit Anak Magang" : "Tambah Anak Magang"}</h2>
            <p>
              {editing
                ? "Perbarui data anak magang."
                : "Akun dan data magang langsung dibuat oleh pembimbing."}
            </p>
            <label>
              Nama lengkap
              <input name="name" defaultValue={editing?.name} required />
            </label>
            <label>
              Email
              <input
                type="email"
                name="email"
                defaultValue={editing?.email}
                readOnly={!!editing}
                required
              />
            </label>
            {!editing && (
              <label>
                Kata sandi awal
                <PasswordInput name="password" minLength="6" required />
              </label>
            )}
            <label>
              Universitas
              <input
                name="university"
                defaultValue={editing?.university}
                placeholder="Contoh: Universitas Indonesia"
              />
            </label>
            <label>
              Jurusan
              <input
                name="major"
                defaultValue={editing?.major}
                placeholder="Contoh: Ilmu Komputer"
              />
            </label>
            <div className="date-inputs">
              <label>
                Mulai
                <input
                  type="date"
                  name="internship_start"
                  defaultValue={editing?.internship_start}
                />
              </label>
              <label>
                Selesai
                <input
                  type="date"
                  name="internship_end"
                  defaultValue={editing?.internship_end}
                />
              </label>
            </div>
            <button disabled={saving} className="primary full">
              {saving
                ? "Menyimpan..."
                : editing
                  ? "Simpan perubahan"
                  : "Buat akun anak magang"}
            </button>
          </form>
        </div>
      )}
      {deleting && (
        <ConfirmDialog
          icon={<Users size={23} />}
          title="Hapus anak magang?"
          message={`Akun ${deleting.name} dan data terkait akan dihapus permanen.`}
          danger
          onCancel={() => setDeleting(null)}
          onConfirm={() => remove(deleting)}
          confirmLabel={deletingInProgress ? "Menghapus..." : "Ya, hapus"}
          confirmDisabled={deletingInProgress}
        />
      )}
      {viewingHistory && (
        <InternHistoryModal
          intern={viewingHistory}
          onClose={() => setViewingHistory(null)}
        />
      )}
      {viewingPhoto && (
        <PhotoViewerModal
          intern={viewingPhoto}
          onClose={() => setViewingPhoto(null)}
        />
      )}
      {importOpen && (
        <BulkImportModal
          onClose={() => setImportOpen(false)}
          refresh={refresh}
          flash={flash}
        />
      )}
    </div>
  );
}

function InternHistoryModal({ intern, onClose }) {
  const [rows, setRows] = useState([]),
    [historyError, setHistoryError] = useState(""),
    [loading, setLoading] = useState(true),
    [historyDate, setHistoryDate] = useState(""),
    [historyMonth, setHistoryMonth] = useState(""),
    [historyStatus, setHistoryStatus] = useState("Semua");
  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    supabase
      .from("attendance")
      .select("date,check_in,check_out,status")
      .eq("user_id", intern.id)
      .order("date", { ascending: false })
      .then(({ data, error }) => {
        if (error) setHistoryError("Riwayat belum dapat dimuat. Tutup lalu buka kembali untuk mencoba lagi.");
        setRows(data || []);
        setLoading(false);
      }).catch(() => {
        setHistoryError("Riwayat belum dapat dimuat. Periksa koneksi lalu coba lagi.");
        setLoading(false);
      });
  }, [intern.id]);
  const filtered = rows
    .filter((x) =>
      historyDate
        ? x.date === historyDate
        : !historyMonth || x.date.startsWith(historyMonth),
    )
    .filter((x) => historyStatus === "Semua" || x.status === historyStatus);
  return (
    <div className="modal-backdrop">
      <div className="modal history-modal">
        <button type="button" className="modal-close" onClick={onClose}>
          <X size={20} />
        </button>
        <h2>Riwayat Absensi</h2>
        <p>
          {intern.name} · {intern.university || "-"}
        </p>
        <div className="history-filters">
          <input
            type="date"
            value={historyDate}
            onChange={(event) => {
              setHistoryDate(event.target.value);
              if (event.target.value) setHistoryMonth("");
            }}
            aria-label="Filter tanggal absensi"
          />
          <input
            type="month"
            value={historyMonth}
            onChange={(event) => {
              setHistoryMonth(event.target.value);
              if (event.target.value) setHistoryDate("");
            }}
            aria-label="Filter bulan absensi"
          />
          <select
            value={historyStatus}
            onChange={(event) => setHistoryStatus(event.target.value)}
            aria-label="Filter status absensi"
          >
            <option>Semua</option>
            <option>Hadir</option>
            <option>Terlambat</option>
            <option>Izin</option>
            <option>Sakit</option>
            <option>Alpa</option>
          </select>
        </div>
        {loading ? (
          <Skeleton variant="table" label="Memuat riwayat absensi..." />
        ) : historyError ? <p className="error" role="alert">{historyError}</p> : filtered.length ? (
          <>
            <AttendanceCards
              rows={filtered.map((row) => ({
                ...intern,
                ...row,
                in: formatTime(row.check_in),
                out: formatTime(row.check_out),
              }))}
            />
            <table className="attendance-desktop-table">
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Jam Masuk</th>
                  <th>Jam Pulang</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((x, i) => (
                  <tr key={i}>
                    <td>
                      <b>{formatDate(x.date)}</b>
                    </td>
                    <td>{formatTime(x.check_in)}</td>
                    <td>{formatTime(x.check_out)}</td>
                    <td>
                      <StatusBadge status={x.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <p className="empty-state">
            {rows.length
              ? "Tidak ada riwayat sesuai filter."
              : "Belum ada riwayat absensi."}
          </p>
        )}
      </div>
    </div>
  );
}
function BulkImportModal({ onClose, refresh, flash }) {
  const [parsedRows, setParsedRows] = useState([]),
    [parseError, setParseError] = useState(""),
    [importing, setImporting] = useState(false),
    [results, setResults] = useState(null);
  const downloadTemplate = () => {
    const content =
      "Nama,Email,Universitas,Jurusan,Tanggal Mulai (YYYY-MM-DD),Tanggal Selesai (YYYY-MM-DD)\n" +
      "Contoh Nama,contoh@email.com,Universitas Indonesia,Ilmu Komputer,2026-01-01,2026-06-30\n";
    const url = URL.createObjectURL(
      new Blob([content], { type: "text/csv;charset=utf-8;" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "template-import-anak-magang.csv";
    link.click();
    URL.revokeObjectURL(url);
  };
  const pick = (row, keys) => {
    const foundKey = Object.keys(row).find((k) =>
      keys.includes(k.toLowerCase().trim()),
    );
    return foundKey ? String(row[foundKey] ?? "").trim() : "";
  };
  const handleFile = async (event) => {
    const picked = event.target.files?.[0];
    setParseError("");
    setResults(null);
    setParsedRows([]);
    if (!picked) return;
    try {
      const XLSX = await import("xlsx");
      const isCsv = picked.name.toLowerCase().endsWith(".csv");
      const workbook = isCsv
        ? XLSX.read(await picked.text(), { type: "string" })
        : XLSX.read(await picked.arrayBuffer(), { type: "array" });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json(sheet, { defval: "" });
      const mapped = raw
        .map((row) => ({
          name: pick(row, ["nama", "name"]),
          email: pick(row, ["email"]).toLowerCase(),
          university: pick(row, ["universitas", "university"]),
          major: pick(row, ["jurusan", "major"]),
          internship_start: pick(row, [
            "tanggal mulai (yyyy-mm-dd)",
            "tanggal mulai",
            "mulai",
            "internship_start",
          ]),
          internship_end: pick(row, [
            "tanggal selesai (yyyy-mm-dd)",
            "tanggal selesai",
            "selesai",
            "internship_end",
          ]),
        }))
        .filter((row) => row.name || row.email);
      if (!mapped.length) {
        setParseError(
          "Tidak ada baris data yang terbaca. Pastikan file memakai kolom sesuai template.",
        );
        return;
      }
      setParsedRows(mapped);
    } catch {
      setParseError(
        "File tidak dapat dibaca. Gunakan format .csv atau .xlsx sesuai template.",
      );
    }
  };
  const generatePassword = () => {
    const bytes = new Uint8Array(9);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(36).padStart(2, "0"))
      .join("")
      .slice(0, 10);
  };
  const runImport = async () => {
    if (!supabase) return flash("Import massal memerlukan Supabase.", "error");
    setImporting(true);
    const outcomes = [];
    for (const row of parsedRows) {
      if (!row.name || !row.email) {
        outcomes.push({ ...row, ok: false, message: "Nama atau email kosong" });
        continue;
      }
      const password = generatePassword();
      const { error } = await supabase.functions.invoke("create-intern", {
        body: { ...row, password },
      });
      if (error) {
        let message = error.message || "Gagal membuat akun";
        try {
          const body = await error.context?.json();
          message = body.error || message;
        } catch {}
        outcomes.push({ ...row, ok: false, message });
      } else {
        outcomes.push({ ...row, ok: true, password });
      }
    }
    setImporting(false);
    setResults(outcomes);
    const successCount = outcomes.filter((o) => o.ok).length;
    if (successCount) {
      flash(`${successCount} dari ${outcomes.length} akun berhasil dibuat.`);
      refresh();
    } else {
      flash("Tidak ada akun yang berhasil dibuat.", "error");
    }
  };
  return (
    <div className="modal-backdrop">
      <div className="modal import-modal">
        <button type="button" className="modal-close" onClick={onClose}>
          <X size={20} />
        </button>
        <h2>Import Anak Magang</h2>
        <p>Unggah file CSV atau Excel untuk menambah banyak akun sekaligus.</p>
        <button type="button" className="outline" onClick={downloadTemplate}>
          <Download size={16} /> Unduh template
        </button>
        <label>
          File CSV/Excel
          <input type="file" accept=".csv,.xlsx,.xls" onChange={handleFile} />
        </label>
        {parseError && <p className="error">{parseError}</p>}
        {!!parsedRows.length && !results && (
          <>
            <p className="settings-note">
              {parsedRows.length} baris siap diimpor. Kata sandi dibuat otomatis
              untuk tiap akun.
            </p>
            <button
              className="primary full"
              disabled={importing}
              onClick={runImport}
            >
              {importing ? "Mengimpor..." : `Impor ${parsedRows.length} akun`}
            </button>
          </>
        )}
        {results && (
          <>
            <div className="import-summary">
              <table>
                <thead>
                  <tr>
                    <th>Nama</th>
                    <th>Email</th>
                    <th>Kata sandi</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((r, i) => (
                    <tr key={i}>
                      <td>{r.name || "-"}</td>
                      <td>{r.email || "-"}</td>
                      <td>{r.ok ? r.password : "-"}</td>
                      <td className={r.ok ? "" : "import-row-error"}>
                        {r.ok ? "Berhasil" : r.message}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="settings-note">
              Salin kata sandi di atas sekarang — tidak disimpan dan tidak
              dapat dilihat lagi setelah jendela ini ditutup.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
function LeaveRequests({ user, flash, requestReplies }) {
  const [requests, setRequests] = useState([]);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(!!supabase);
  const formRef = useRef(null);
  const [type, setType] = useState("Izin");
  const [historyStatus, setHistoryStatus] = useState("Semua");
  const [historyType, setHistoryType] = useState("Semua");
  const [historyDate, setHistoryDate] = useState("");
  const [historyMonth, setHistoryMonth] = useState("");
  const [loadedReplyIds, setLoadedReplyIds] = useState([]);
  const [loadError, setLoadError] = useState("");
  const loadSequence = useRef(0);
  const load = useCallback(async () => {
    if (!supabase) return;
    const sequence = ++loadSequence.current;
    const replyIds = requestReplies.ids;
    try {
      const data = await fetchAllPages(() => supabase
        .from("leave_requests")
        .select("id,type,date_from,date_to,requested_check_in,requested_check_out,reason,status,rejection_reason,created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }).order("id"));
      if (sequence !== loadSequence.current) return;
      setRequests(data);
      setLoadError("");
      setLoadedReplyIds(replyIds);
    } catch {
      if (sequence !== loadSequence.current) return;
      setLoadError("Riwayat pengajuan belum dapat dimuat. Silakan coba lagi.");
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  }, [user.id, requestReplies.ids]);
  useEffect(() => {
    load();
    if (!supabase) return;
    const channel = supabase
      .channel(`leave-${user.id}`)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "leave_requests",
        filter: `user_id=eq.${user.id}`,
      }, load).subscribe();
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      loadSequence.current++;
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
    };
  }, [user.id, load]);
  useEffect(() => {
    if (!loadError && document.visibilityState === "visible" &&
      historyStatus === "Semua" && historyType === "Semua" && !historyDate && !historyMonth) {
      requestReplies.markRead(loadedReplyIds);
    }
  }, [loadedReplyIds, loadError, historyStatus, historyType, historyDate, historyMonth, requestReplies.markRead]);
  const submit = async (event) => {
    event.preventDefault();
    if (!supabase)
      return flash("Fitur pengajuan memerlukan Supabase.", "error");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const requestType = form.get("type");
    const dateFrom = form.get("date_from");
    const requestedCheckIn = form.get("requested_check_in");
    const requestedCheckOut = form.get("requested_check_out");
    if (requestType === "Lupa Absen" && requestedCheckOut <= requestedCheckIn) {
      return flash("Jam pulang harus setelah jam masuk.", "error");
    }
    setSaving(true);
    const { error } = await supabase.from("leave_requests").insert({
      user_id: user.id,
      type: requestType,
      date_from: dateFrom,
      date_to: requestType === "Lupa Absen" ? dateFrom : form.get("date_to"),
      requested_check_in: requestType === "Lupa Absen" ? requestedCheckIn : null,
      requested_check_out: requestType === "Lupa Absen" ? requestedCheckOut : null,
      reason: form.get("reason"),
    });
    setSaving(false);
    if (error) return flash(error.message, "error");
    formElement.reset();
    setType("Izin");
    flash("Pengajuan berhasil dikirim.");
    load();
  };
  const historyRequests = requests.filter((item) => {
    const matchesStatus =
      historyStatus === "Semua" || item.status === historyStatus;
    const matchesType = historyType === "Semua" || item.type === historyType;
    const matchesPeriod = historyDate
      ? historyDate >= item.date_from && historyDate <= item.date_to
      : !historyMonth || item.date_from.startsWith(historyMonth);
    return matchesStatus && matchesType && matchesPeriod;
  });
  const hasHistoryFilters = Boolean(historyDate || historyMonth || historyStatus !== "Semua" || historyType !== "Semua");
  const resetHistoryFilters = () => { setHistoryDate(""); setHistoryMonth(""); setHistoryStatus("Semua"); setHistoryType("Semua"); };
  return (
    <div className="workflow-grid request-page">
      <div className="panel request-page-heading"><PageHeading icon={FileText} title="Pengajuan Peserta" description="Ajukan izin, sakit, atau lupa absen dan lihat balasan pembimbing." /></div>
      <form className="panel settings" onSubmit={submit} ref={formRef}>
        <h2>Ajukan izin, sakit, atau lupa absen</h2>
        <p className="request-panel-intro">Sampaikan kebutuhan Anda. Balasan pembimbing akan tampil di riwayat pengajuan.</p>
        <label>
          Jenis
          <select
            name="type"
            value={type}
            onChange={(event) => setType(event.target.value)}
          >
            <option>Izin</option>
            <option>Sakit</option>
            <option>Lupa Absen</option>
          </select>
        </label>
        {type === "Lupa Absen" ? (
          <>
            <label>
              Tanggal
              <input type="date" name="date_from" required />
            </label>
            <div className="form-grid">
              <label>
                Jam masuk yang sebenarnya
                <input type="time" name="requested_check_in" required />
              </label>
              <label>
                Jam pulang yang sebenarnya
                <input type="time" name="requested_check_out" required />
              </label>
            </div>
            <small className="request-panel-intro">
              Jam yang Anda isi akan masuk ke catatan absensi setelah disetujui pembimbing.
            </small>
          </>
        ) : (
          <div className="form-grid">
            <label>
              Mulai
              <input type="date" name="date_from" required />
            </label>
            <label>
              Selesai
              <input type="date" name="date_to" required />
            </label>
          </div>
        )}
        <label>
          Alasan
          <textarea
            name="reason"
            rows="4"
            minLength="5"
            required
            placeholder={
              type === "Lupa Absen"
                ? "Contoh: Lupa scan QR saat datang jam 07:50, mohon dikoreksi."
                : undefined
            }
          />
        </label>
        <button className="primary" disabled={saving}>
          {saving ? "Mengirim..." : "Kirim pengajuan"}
        </button>
      </form>
      <div className="panel">
        <h2>Riwayat pengajuan</h2>
        {loadError && <div className="data-load-error" role="alert">
          <span>{loadError}</span><button className="outline" onClick={load}>Coba lagi</button>
        </div>}
        <div className="history-filters">
          <input
            type="date"
            value={historyDate}
            onChange={(event) => {
              setHistoryDate(event.target.value);
              if (event.target.value) setHistoryMonth("");
            }}
            aria-label="Filter tanggal pengajuan"
          />
          <input
            type="month"
            value={historyMonth}
            onChange={(event) => {
              setHistoryMonth(event.target.value);
              if (event.target.value) setHistoryDate("");
            }}
            aria-label="Filter bulan pengajuan"
          />
          <select aria-label="Filter jenis pengajuan" value={historyType} onChange={(event) => setHistoryType(event.target.value)}>
            <option>Semua</option><option>Izin</option><option>Sakit</option><option>Lupa Absen</option>
          </select>
          <select aria-label="Filter status pengajuan" value={historyStatus} onChange={(event) => setHistoryStatus(event.target.value)}>
            <option>Semua</option><option>Menunggu</option><option>Disetujui</option><option>Ditolak</option>
          </select>
        </div>
        {loading ? <Skeleton variant="table" label="Memuat riwayat pengajuan..." /> : !loadError && (historyRequests.length ? (
          <div className="request-list">{historyRequests.map((item) => (
            <RequestCard key={item.id} request={item} name={user.name || "Pengajuan Anda"}>
              <LeaveRequestReminder request={item} />
            </RequestCard>
          ))}</div>
        ) : (
          <EmptyState icon={hasHistoryFilters ? Search : FileText}
            title={hasHistoryFilters ? "Pengajuan tidak ditemukan" : "Belum ada pengajuan"}
            description={hasHistoryFilters ? "Coba ubah atau hapus filter untuk melihat pengajuan lainnya." : "Pengajuan izin, sakit, dan lupa absen beserta balasannya akan muncul di sini."}
            actionLabel={hasHistoryFilters ? "Hapus filter" : "Buat pengajuan"}
            onAction={hasHistoryFilters ? resetHistoryFilters : () => { formRef.current?.scrollIntoView({ block: "center" }); formRef.current?.querySelector("select")?.focus({ preventScroll: true }); }} />
        ))}
      </div>
    </div>
  );
}

function AdminWorkflows({ rows, refresh, flash, pendingRequests }) {
  const [correctionMode, setCorrectionMode] = useState("edit");
  const [correctionDateMode, setCorrectionDateMode] = useState("single");
  const [correcting, setCorrecting] = useState(false);
  const [pendingAttendanceDeletion, setPendingAttendanceDeletion] = useState(null);
  const correctionBusy = useRef(false);
  const attendanceDeleteForm = useRef(null);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(!!supabase);
  const [loadError, setLoadError] = useState("");
  const [reviewing, setReviewing] = useState(null);
  const loadSequence = useRef(0);
  const [rejecting, setRejecting] = useState(null);
  const [historyStatus, setHistoryStatus] = useState("Semua");
  const [historyType, setHistoryType] = useState("Semua");
  const [historyDate, setHistoryDate] = useState("");
  const [historyMonth, setHistoryMonth] = useState("");
  const load = async () => {
    if (!supabase) return;
    const sequence = ++loadSequence.current;
    try {
      const data = await fetchAllPages(() => supabase.from("leave_requests").select("*").order("created_at", { ascending: false }).order("id"));
      if (sequence !== loadSequence.current) return;
      setRequests(data);
      setLoadError("");
    } catch {
      if (sequence === loadSequence.current) setLoadError("Pengajuan belum dapat dimuat. Silakan coba lagi.");
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  };
  useEffect(() => {
    load();
    return () => { loadSequence.current++; };
  }, [pendingRequests.updatedAt]);
  const review = async (id, decision, rejectionNote = null) => {
    if (reviewing) return false;
    setReviewing(id);
    try {
      const { error } = await supabase.rpc("review_leave_request", {
        request_id: id, decision, rejection_note: rejectionNote,
      });
      if (error) throw error;
      flash(`Pengajuan ${decision.toLowerCase()}.`);
      load();
      pendingRequests.refresh();
      refresh();
      return true;
    } catch (error) {
      flash(error.message || "Pengajuan belum dapat diproses.", "error");
      return false;
    } finally {
      setReviewing(null);
    }
  };
  const remind = async () => {
    const { data, error } = await supabase.rpc("generate_absence_reminders");
    if (error) return flash(error.message, "error");
    flash(`${data} pengingat belum absen dikirim.`);
    load();
  };
  const correct = async (event) => {
    event.preventDefault();
    if (correctionBusy.current) return;
    if (!supabase) return flash("Koreksi absensi memerlukan koneksi Supabase.", "error");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const dateMode = form.get("date_mode");
    if (dateMode === "range" && form.get("end_date") < form.get("start_date")) {
      return flash("Tanggal akhir harus sama atau setelah tanggal awal.", "error");
    }
    correctionBusy.current = true;
    setCorrecting(true);
    try {
      const dates = dateMode === "range"
        ? { start_date: form.get("start_date"), end_date: form.get("end_date") }
        : { target_date: form.get("date") };
      const { data, error } = await supabase.rpc(
        dateMode === "range" ? "correct_attendance_range" : "correct_attendance",
        {
          target_user_id: form.get("user_id"),
          ...dates,
          new_check_in: form.get("check_in") || null,
          new_check_out: form.get("check_out") || null,
          new_status: form.get("status"),
          correction_reason: form.get("reason"),
        },
      );
      if (error) throw error;
      flash(dateMode === "range"
        ? `Koreksi berhasil disimpan untuk ${data} catatan absensi.`
        : "Koreksi absensi berhasil disimpan.");
      formElement.reset();
      setCorrectionDateMode("single");
      refresh(dateMode === "range" ? form.get("start_date") : form.get("date"));
    } catch (error) {
      flash(error.message || "Koreksi absensi belum dapat disimpan.", "error");
    } finally {
      correctionBusy.current = false;
      setCorrecting(false);
    }
  };
  const requestAttendanceDeletion = (event) => {
    event.preventDefault();
    if (correctionBusy.current) return;
    if (!supabase) return flash("Penghapusan absensi memerlukan koneksi Supabase.", "error");
    const form = new FormData(event.currentTarget);
    const userId = form.get("user_id");
    const date = form.get("date");
    const reason = form.get("reason");
    setPendingAttendanceDeletion({ userId, date, reason, name: nameOf(userId) });
  };
  const deleteAttendance = async () => {
    if (correctionBusy.current || !pendingAttendanceDeletion) return;
    const { userId, date, reason } = pendingAttendanceDeletion;
    correctionBusy.current = true;
    setCorrecting(true);
    try {
      const { error } = await supabase.rpc("delete_attendance", {
        target_user_id: userId,
        target_date: date,
        deletion_reason: reason,
      });
      if (error) throw error;
      flash("Catatan absensi berhasil dihapus.");
      attendanceDeleteForm.current?.reset();
      setPendingAttendanceDeletion(null);
      refresh(date);
    } catch (error) {
      setPendingAttendanceDeletion(null);
      flash(error.message || "Catatan absensi belum dapat dihapus.", "error");
    } finally {
      correctionBusy.current = false;
      setCorrecting(false);
    }
  };
  const nameOf = (id) =>
    rows.find((row) => row.id === id)?.name || "Anak magang";
  const historyRequests = requests.filter((item) => {
    const matchesStatus =
      historyStatus === "Semua" || item.status === historyStatus;
    const matchesType = historyType === "Semua" || item.type === historyType;
    const matchesPeriod = historyDate
      ? historyDate >= item.date_from && historyDate <= item.date_to
      : !historyMonth || item.date_from.startsWith(historyMonth);
    return matchesStatus && matchesType && matchesPeriod;
  });
  const waitingRequests = requests.filter((item) => item.status === "Menunggu");
  const hasHistoryFilters = Boolean(historyDate || historyMonth || historyStatus !== "Semua" || historyType !== "Semua");
  const resetHistoryFilters = () => { setHistoryDate(""); setHistoryMonth(""); setHistoryStatus("Semua"); setHistoryType("Semua"); };
  return (
    <div className="admin-workflows request-page">
      <div className="panel request-page-heading"><PageHeading icon={FileText} title="Kelola Pengajuan" description="Tinjau pengajuan peserta dan kelola koreksi absensi dalam satu tempat." /></div>
      <div className="panel">
        <div className="section-head">
          <div>
            <h2>Persetujuan pengajuan</h2>
            <p>Periksa izin, sakit, dan lupa absen anak magang.</p>
          </div>
          <button className="outline" onClick={remind}>
            <Bell size={16} /> Kirim pengingat
          </button>
        </div>
        {loadError && <DataLoadError message={loadError} loading={loading} onRetry={load} />}
        {loading ? <Skeleton variant="table" label="Memuat pengajuan menunggu..." /> : !loadError && (waitingRequests.length ? (
          <div className="request-list">{waitingRequests.map((item) => (
            <RequestCard key={item.id} request={item} name={nameOf(item.user_id)} actions={<>
              <button className="outline request-reject-button" disabled={Boolean(reviewing)} onClick={() => setRejecting(item)}><X size={16} /> Tolak</button>
              <button
                className="primary"
                disabled={Boolean(reviewing) || (item.type === "Lupa Absen" && (!item.requested_check_in || !item.requested_check_out))}
                onClick={() => review(item.id, "Disetujui")}
                title={item.type === "Lupa Absen" && (!item.requested_check_in || !item.requested_check_out) ? "Peserta perlu mengirim ulang Lupa Absen dengan jam masuk dan pulang." : undefined}
              >
                <Check size={16} /> {reviewing === item.id ? "Memproses..." : "Setujui"}
              </button>
            </>} />
          ))}</div>
        ) : (
          <EmptyState icon={CheckCircle2} title="Semua pengajuan sudah ditangani"
            description="Tidak ada pengajuan yang menunggu persetujuan. Pengajuan baru akan muncul di sini."
            actionLabel={requests.length ? "Lihat riwayat pengajuan" : undefined}
            onAction={() => { resetHistoryFilters(); document.getElementById("admin-request-history")?.focus(); }} />
        ))}
      </div>
      <section className="panel settings attendance-correction">
        <h2>Koreksi absensi</h2>
        <p>Perbaiki jam masuk, jam pulang, atau status absensi anak magang.</p>
        <label>
          Jenis koreksi
          <select value={correctionMode} disabled={correcting} onChange={(event) => setCorrectionMode(event.target.value)}>
            <option value="edit">Koreksi jam / status</option>
            <option value="delete">Hapus seluruh catatan absensi</option>
          </select>
        </label>
        {correctionMode === "delete" ? (
          <form ref={attendanceDeleteForm} onSubmit={requestAttendanceDeletion}>
            <label>
              Anak magang
              <select name="user_id" required>
                <option value="">Pilih akun</option>
                {rows.map((row) => (
                  <option key={row.id} value={row.id}>{row.name}</option>
                ))}
              </select>
            </label>
            <label>
              Tanggal absensi yang dihapus
              <input type="date" name="date" required />
            </label>
            <label>
              Alasan penghapusan
              <textarea name="reason" minLength="5" required />
            </label>
            <button className="primary danger-btn" disabled={correcting}>
              {correcting ? "Menghapus..." : "Hapus catatan absensi"}
            </button>
          </form>
        ) : <form onSubmit={correct}>
        <label>
          Anak magang
          <select name="user_id" required>
            <option value="">Pilih akun</option>
            {rows.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Mode tanggal koreksi
          <select
            name="date_mode"
            value={correctionDateMode}
            onChange={(event) => setCorrectionDateMode(event.target.value)}
            disabled={correcting}
          >
            <option value="single">Satu tanggal</option>
            <option value="range">Rentang tanggal</option>
          </select>
        </label>
        {correctionDateMode === "range" ? (
          <>
            <div className="form-grid">
              <label>
                Dari tanggal
                <input type="date" name="start_date" required />
              </label>
              <label>
                Sampai tanggal
                <input type="date" name="end_date" required />
              </label>
            </div>
            <small className="attendance-range-help">
              Setiap tanggal dalam rentang akan dikoreksi. Catatan yang sudah ada diperbarui, dan catatan untuk tanggal kosong akan dibuat.
            </small>
          </>
        ) : (
          <label>
            Tanggal
            <input type="date" name="date" required />
          </label>
        )}
        <div className="form-grid">
          <label>
            Jam masuk
            <input type="time" name="check_in" />
          </label>
          <label>
            Jam pulang
            <input type="time" name="check_out" />
          </label>
        </div>
        <label>
          Status
          <select name="status">
            <option>Hadir</option>
            <option>Terlambat</option>
            <option>Izin</option>
            <option>Sakit</option>
            <option>Alpa</option>
          </select>
        </label>
        <label>
          Alasan koreksi
          <textarea name="reason" minLength="5" required />
        </label>
        <button className="primary" disabled={correcting}>{correcting ? "Menyimpan..." : correctionDateMode === "range" ? "Simpan koreksi rentang" : "Simpan koreksi"}</button>
        </form>}
      </section>
      {pendingAttendanceDeletion && (
        <ConfirmDialog
          icon={<Trash2 size={23} />}
          title="Hapus catatan absensi?"
          message={`Catatan absensi ${pendingAttendanceDeletion.name} tanggal ${dateLabel(pendingAttendanceDeletion.date)} akan dihapus permanen. Alasan: ${pendingAttendanceDeletion.reason}`}
          confirmLabel={correcting ? "Menghapus..." : "Ya, hapus absensi"}
          danger
          confirmDisabled={correcting}
          onCancel={() => {
            if (!correctionBusy.current) setPendingAttendanceDeletion(null);
          }}
          onConfirm={deleteAttendance}
        />
      )}
      <div className="panel audit-panel" id="admin-request-history" tabIndex={-1}>
        <div className="section-head">
          <div>
            <h2>Riwayat pengajuan</h2>
            <p>Semua pengajuan izin, sakit, dan lupa absen yang telah dikirim.</p>
          </div>
        </div>
        <div className="history-filters">
          <input
            type="date"
            value={historyDate}
            onChange={(event) => {
              setHistoryDate(event.target.value);
              if (event.target.value) setHistoryMonth("");
            }}
            aria-label="Filter tanggal pengajuan"
          />
          <input
            type="month"
            value={historyMonth}
            onChange={(event) => {
              setHistoryMonth(event.target.value);
              if (event.target.value) setHistoryDate("");
            }}
            aria-label="Filter bulan pengajuan"
          />
          <select aria-label="Filter jenis pengajuan" value={historyType} onChange={(event) => setHistoryType(event.target.value)}>
            <option>Semua</option><option>Izin</option><option>Sakit</option><option>Lupa Absen</option>
          </select>
          <select aria-label="Filter status pengajuan" value={historyStatus} onChange={(event) => setHistoryStatus(event.target.value)}>
            <option>Semua</option><option>Menunggu</option><option>Disetujui</option><option>Ditolak</option>
          </select>
        </div>
        {loading ? <Skeleton variant="table" label="Memuat riwayat pengajuan..." /> : loadError ? <DataLoadError message={loadError} loading={loading} onRetry={load} /> : historyRequests.length ? (
          <div className="request-list request-history-list">{historyRequests.map((item) => (
            <RequestCard key={item.id} request={item} name={nameOf(item.user_id)} />
          ))}</div>
        ) : (
          <EmptyState icon={hasHistoryFilters ? Search : FileText}
            title={hasHistoryFilters ? "Pengajuan tidak ditemukan" : "Belum ada riwayat pengajuan"}
            description={hasHistoryFilters ? "Coba ubah atau hapus filter untuk melihat pengajuan lainnya." : "Pengajuan peserta dan keputusan pembimbing akan tersimpan di sini."}
            actionLabel={hasHistoryFilters ? "Hapus filter" : undefined} onAction={resetHistoryFilters} />
        )}
      </div>
      {rejecting && (
        <div className="modal-backdrop">
          <form className="modal" onSubmit={async (event) => {
            event.preventDefault();
            const note = new FormData(event.currentTarget).get("rejection_reason");
            if (await review(rejecting.id, "Ditolak", note)) setRejecting(null);
          }}>
            <button type="button" className="modal-close" onClick={() => setRejecting(null)}><X size={18} /></button>
            <h2>Tolak pengajuan</h2>
            <p>Tulis alasan penolakan agar dapat dilihat oleh {nameOf(rejecting.user_id)}.</p>
            <label>Alasan penolakan<textarea name="rejection_reason" minLength="5" rows="4" required autoFocus /></label>
            <button className="primary full" disabled={Boolean(reviewing)}>{reviewing ? "Mengirim..." : "Kirim penolakan"}</button>
          </form>
        </div>
      )}
    </div>
  );
}
function SettingsPage() {
  const [settings, setSettings] = useState({
      work_start_time: getWorkStartTime(),
      work_end_time: getWorkEndTime(),
      late_tolerance_minutes: 0,
      work_days: [1, 2, 3, 4, 5],
      qr_enabled: true,
    }),
    [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!supabase) return;
    supabase
      .from("system_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data }) => {
        if (data)
          setSettings({
            ...data,
            work_start_time: String(data.work_start_time).slice(0, 5),
            work_end_time: String(data.work_end_time).slice(0, 5),
          });
      });
  }, []);
  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      id: 1,
      ...settings,
      work_start_time: settings.work_start_time + ":00",
      work_end_time: settings.work_end_time + ":00",
    };
    const { error } = supabase
      ? await supabase
          .from("system_settings")
          .upsert(payload, { onConflict: "id" })
      : { error: null };
    setSaving(false);
    if (error) {
      showAppMessage(error.message, "error");
      return;
    }
    localStorage.setItem(workStartKey, settings.work_start_time);
    localStorage.setItem(workEndKey, settings.work_end_time);
    showAppMessage("Pengaturan absensi berhasil disimpan.");
  };
  const toggleDay = (day) =>
    setSettings((s) => ({
      ...s,
      work_days: s.work_days.includes(day)
        ? s.work_days.filter((x) => x !== day)
        : [...s.work_days, day].sort(),
    }));
  return (
    <>
      <form className="panel settings advanced-settings" onSubmit={save}>
        <PageHeading icon={Settings} title="Pengaturan Absensi" description="Atur jam kerja, toleransi keterlambatan, dan hari aktif absensi." />
        <p>Mengubah pengaturan tidak mengubah QR yang sudah dicetak.</p>
        <label>
          Jam masuk normal
          <input
            type="time"
            value={settings.work_start_time}
            onChange={(e) =>
              setSettings((s) => ({ ...s, work_start_time: e.target.value }))
            }
            required
          />
        </label>
        <label>
          Jam pulang normal
          <input
            type="time"
            value={settings.work_end_time}
            onChange={(e) =>
              setSettings((s) => ({ ...s, work_end_time: e.target.value }))
            }
            required
          />
        </label>
        <label>
          Toleransi keterlambatan (menit)
          <input
            type="number"
            min="0"
            max="120"
            value={settings.late_tolerance_minutes}
            onChange={(e) =>
              setSettings((s) => ({
                ...s,
                late_tolerance_minutes: Number(e.target.value),
              }))
            }
          />
        </label>
        <fieldset>
          <legend>Hari kerja</legend>
          {[
            ["Sen", 1],
            ["Sel", 2],
            ["Rab", 3],
            ["Kam", 4],
            ["Jum", 5],
            ["Sab", 6],
            ["Min", 7],
          ].map(([label, day]) => (
            <label className="day-check" key={day}>
              <input
                type="checkbox"
                checked={settings.work_days.includes(day)}
                onChange={() => toggleDay(day)}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <label className="switch-row">
          <span>QR absensi aktif</span>
          <input
            type="checkbox"
            checked={settings.qr_enabled}
            onChange={(e) =>
              setSettings((s) => ({ ...s, qr_enabled: e.target.checked }))
            }
          />
        </label>
        <button className="primary" disabled={saving}>
          {saving ? "Menyimpan..." : "Simpan pengaturan"}
        </button>
      </form>
      <AccountSettings />
    </>
  );
}
function AccountSettings() {
  const [profile, setProfile] = useState(null),
    [saving, setSaving] = useState(false),
    [photoName, setPhotoName] = useState("");
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      const { data } = await supabase
        .from("profiles")
        .select("name,email,photo_url")
        .eq("id", user.id)
        .single();
      const photoPath = getPhotoPath(data?.photo_url || "");
      setProfile({
        ...data,
        photo_path: photoPath,
        photo_url: await getSignedPhotoUrl(photoPath),
      });
    });
  }, []);
  const save = async (e) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget),
      file = form.get("photo");
    setSaving(true);
    let photoPath = profile.photo_path || getPhotoPath(profile.photo_url || ""),
      photoUrl = profile.photo_url || "";
    if (file instanceof File && file.size) {
      try {
        await validateProfilePhoto(file);
      } catch (error) {
        showAppMessage(error.message, "error");
        setSaving(false);
        return;
      }
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const path = `${user.id}/profile-${crypto.randomUUID()}`;
      const { error: uploadError } = await supabase.storage
        .from("profile-photos")
        .upload(path, file, { contentType: file.type });
      if (uploadError) {
        showAppMessage(uploadError.message, "error");
        setSaving(false);
        return;
      }
      photoPath = path;
      photoUrl = await getSignedPhotoUrl(path);
    }
    const body = {
      name: form.get("name"),
      email: form.get("email"),
      password: form.get("password"),
      photo_url: photoPath,
    };
    const { error } = await supabase.functions.invoke("update-own-profile", {
      body,
    });
    setSaving(false);
    if (error) {
      showAppMessage(error.message || "Profil tidak dapat diperbarui", "error");
      return;
    }
    setProfile((p) => ({
      ...p,
      name: body.name,
      email: body.email,
      photo_path: photoPath,
      photo_url: photoUrl,
    }));
    showAppMessage("Profil berhasil diperbarui.");
  };
  if (!profile) return null;
  return (
    <form className="panel settings account-settings" onSubmit={save}>
      <h2>Profil Admin</h2>
      <p>Ubah nama, email, kata sandi, dan foto profil.</p>
      <label>
        Nama lengkap
        <input name="name" defaultValue={profile.name} required />
      </label>
      <label>
        Email
        <input
          name="email"
          type="email"
          defaultValue={profile.email}
          required
        />
      </label>
      <label className="photo-picker">
        Foto profil
        <input
          name="photo"
          type="file"
          accept="image/*"
          onChange={(e) => setPhotoName(e.target.files?.[0]?.name || "")}
        />
        <span>{photoName || "Pilih atau tarik file gambar ke sini"}</span>
        <small>JPG, PNG, atau WebP — maksimal 5 MB.</small>
      </label>
      <label>
        Kata sandi baru <small>(kosongkan jika tidak diubah)</small>
        <PasswordInput name="password" minLength="6" />
      </label>
      <button className="primary" disabled={saving}>
        {saving ? "Menyimpan..." : "Simpan profil"}
      </button>
    </form>
  );
}

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error)
      return (
        <div
          style={{ padding: "32px", fontFamily: "system-ui", color: "#172b4d" }}
        >
          <h2>Aplikasi tidak dapat dimuat</h2>
          <p>{this.state.error.message}</p>
          <button onClick={() => location.reload()}>Muat ulang</button>
        </div>
      );
    return this.props.children;
  }
}

createRoot(document.getElementById("root")).render(
  <AppErrorBoundary>
    <PhotoUrlContext.Provider value={getSignedPhotoUrl}>
      <App />
    </PhotoUrlContext.Provider>
  </AppErrorBoundary>,
);
