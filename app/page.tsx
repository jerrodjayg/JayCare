"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

const CALENDLY_URL = "https://calendly.com/jerrodjaygbay4/jaycare-demo";

export default function Home() {
  // The default theme is declared once, as data-theme on <html> in app/layout.tsx.
  // Read it back here instead of hardcoding a second default that would silently
  // override it on hydration.
  const [theme, setTheme] = useState<"dark" | "light">(() =>
    typeof document !== "undefined" &&
    document.documentElement.dataset.theme === "dark"
      ? "dark"
      : "light",
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleTheme = () => setTheme((t) => (t === "dark" ? "light" : "dark"));

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.1, rootMargin: "0px 0px -40px 0px" },
    );
    document.querySelectorAll(".reveal").forEach((el) => io.observe(el));
    document
      .querySelectorAll(".hero .reveal")
      .forEach((el) => el.classList.add("in"));

    const onScroll = () => {
      const nav = document.getElementById("nav");
      if (nav) nav.classList.toggle("scrolled", window.scrollY > 8);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <>
      {/* ===== NAV ===== */}
      <header className="nav" id="nav">
        <div className="nav-inner">
          <a href="#" className="nav-logo" aria-label="JayCare home">
            <Image
              className="ll"
              src="/jaycare-logo-light.png"
              alt="JayCare"
              width={200}
              height={68}
              priority
            />
            <Image
              className="lw"
              src="/jaycare-logo-dark.png"
              alt="JayCare"
              width={201}
              height={68}
              priority
            />
          </a>
          <div className="nav-right">
            <nav className="nav-links" aria-label="Primary navigation">
              <a href="#features" className="nav-link">
                How it works
              </a>
              <a href="#features" className="nav-link">
                Features
              </a>
              <a href="#safety" className="nav-link">
                Safety
              </a>
              <a href="#pilot" className="nav-link">
                Pilot
              </a>
            </nav>
            <button
              className="theme-toggle"
              id="themeToggle"
              onClick={toggleTheme}
              aria-label={
                theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
              }
            >
              <svg
                className="moon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
              </svg>
              <svg
                className="sun"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="4.5"></circle>
                <path d="M12 1v3M12 20v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M1 12h3M20 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"></path>
              </svg>
            </button>
            <a
              href={CALENDLY_URL}
              className="btn btn-primary"
              target="_blank"
              rel="noopener noreferrer"
            >
              Book a Demo
            </a>
            <button
              className="nav-burger"
              id="navBurger"
              aria-label="Menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <line x1="3" y1="6" x2="21" y2="6"></line>
                <line x1="3" y1="12" x2="21" y2="12"></line>
                <line x1="3" y1="18" x2="21" y2="18"></line>
              </svg>
            </button>
          </div>
        </div>
        <div
          className={`mobile-menu ${menuOpen ? "open" : ""}`}
          id="mobileMenu"
          onClick={() => setMenuOpen(false)}
        >
          <a href="#features">How it works</a>
          <a href="#features">Features</a>
          <a href="#safety">Safety</a>
          <a href="#pilot">Pilot</a>
          <a
            href={CALENDLY_URL}
            className="btn btn-primary"
            target="_blank"
            rel="noopener noreferrer"
          >
            Book a Demo
          </a>
        </div>
      </header>

      {/* ===== HERO ===== */}
      <section className="hero">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <span className="hero-eyebrow reveal">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
              </svg>
              Early-access healthcare SaaS
            </span>
            <h1 className="disp reveal">
              Clear discharge summaries,{" "}
              <span className="hl">sent securely</span> to patients.
            </h1>
            <p className="hero-sub reveal">
              JayCare integrates directly with your EHR to generate
              provider-reviewed, patient-friendly summaries. Patients receive a
              secure link where they can better understand their care,
              medications, test results, and ask practical follow-up questions.
            </p>
            <div className="hero-actions reveal">
              <a
                href={CALENDLY_URL}
                className="btn btn-primary btn-lg"
                target="_blank"
                rel="noopener noreferrer"
              >
                Book a Demo
              </a>
            </div>
            <div className="hero-note reveal">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
              </svg>
              Staff review every summary before it reaches a patient
            </div>
          </div>
          {/* product mockup (kept animation) */} {/* yoo */}
          <div
            className="stage motion reveal"
            role="img"
            aria-label="JayCare product preview"
          >
            <svg
              className="connector"
              viewBox="0 0 600 560"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                className="secure-1"
                d="M 300 250 C 420 250, 470 200, 500 150"
                fill="none"
                strokeWidth="2"
                strokeDasharray="5 9"
                pathLength="100"
              ></path>
              <path
                className="secure-2"
                d="M 470 300 C 480 360, 470 420, 430 470"
                fill="none"
                strokeWidth="2"
                strokeDasharray="5 9"
                pathLength="100"
              ></path>
            </svg>
            <div className="card-ui dashboard">
              <div className="dash-bar">
                <span className="dot" style={{ background: "#ff5f57" }}></span>
                <span className="dot" style={{ background: "#febc2e" }}></span>
                <span className="dot" style={{ background: "#28c840" }}></span>
                <span className="url">app.jaycare.health/summaries</span>
              </div>
              <div className="dash-body">
                <div className="dash-row">
                  <h4>Discharge summary</h4>
                  <span className="pill pill-review">Awaiting review</span>
                </div>
                <div className="panel">
                  <div className="lbl">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    >
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                      <polyline points="14 2 14 8 20 8"></polyline>
                    </svg>
                    Visit notes (pasted)
                  </div>
                  <div className="line" style={{ width: "100%" }}></div>
                  <div className="line" style={{ width: "92%" }}></div>
                  <div className="line" style={{ width: "74%" }}></div>
                </div>
                <div className="panel gen">
                  <div className="lbl" style={{ color: "var(--accent)" }}>
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M12 3l1.9 5.8L20 10.7l-5.1 3.4L16 20l-4-3.4L8 20l1.1-5.9L4 10.7l6.1-1.9z"></path>
                    </svg>
                    Patient-friendly summary<span className="gen-status"></span>
                  </div>
                  <div className="gen-lines">
                    <div className="line b" style={{ width: "100%" }}></div>
                    <div className="line b" style={{ width: "88%" }}></div>
                    <div className="line b" style={{ width: "60%" }}></div>
                  </div>
                </div>
                <div className="dash-foot">
                  <span className="mini-btn primary">Approve &amp; send</span>
                  <span className="mini-btn ghost">Edit</span>
                </div>
              </div>
            </div>
            <div className="phone">
              <div className="phone-notch"></div>
              <div className="phone-screen">
                <div className="phone-head">
                  <span className="avatar">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
                    </svg>
                  </span>
                  <div>
                    <div className="t">Your visit summary</div>
                    <div className="s">Riverside Family Clinic</div>
                  </div>
                </div>
                <div className="phone-sums">
                  <div className="sum-block">
                    <div className="h">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M9 11l3 3L22 4"></path>
                        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
                      </svg>
                      What happened
                    </div>
                    <div className="l" style={{ width: "100%" }}></div>
                    <div className="l" style={{ width: "80%" }}></div>
                  </div>
                  <div className="sum-block key">
                    <div className="h">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <circle cx="10.5" cy="7" r="4.5"></circle>
                        <path d="m13.7 10.2 6 6-2 2-2-2"></path>
                      </svg>
                      Medications
                    </div>
                    <div className="l" style={{ width: "90%" }}></div>
                    <div className="l" style={{ width: "70%" }}></div>
                  </div>
                  <div className="sum-block">
                    <div className="h">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <rect x="3" y="4" width="18" height="18" rx="2"></rect>
                        <line x1="16" y1="2" x2="16" y2="6"></line>
                        <line x1="8" y1="2" x2="8" y2="6"></line>
                        <line x1="3" y1="10" x2="21" y2="10"></line>
                      </svg>
                      Follow-up steps
                    </div>
                    <div className="l" style={{ width: "85%" }}></div>
                    <div className="l" style={{ width: "55%" }}></div>
                  </div>
                </div>
              </div>
            </div>
            <div className="card-ui chat">
              <div className="chat-head">
                <span className="ico">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
                  </svg>
                </span>
                <div>
                  <div className="t">Follow-up assistant</div>
                  <div className="s">Secure link</div>
                </div>
              </div>
              <div className="chat-body">
                <div className="bubble q">
                  When should I take the new medication?
                </div>
                <div className="bubble typing">
                  <span></span>
                  <span></span>
                  <span></span>
                </div>
                <div className="bubble a">
                  Your notes say to take it once daily with food. Your follow-up
                  visit is in 2 weeks.
                </div>
              </div>
              <div className="chat-input">
                <span className="ph">Ask about your care plan…</span>
                <span className="send">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <line x1="22" y1="2" x2="11" y2="13"></line>
                    <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
                  </svg>
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===== BUILT FOR ===== */}
      <section className="chipstrip">
        <div className="wrap">
          <p className="forwho-inline reveal">
            <span className="chiplabel">Built for</span> Clinics · Care teams ·
            Telehealth providers · Discharge workflows · Patient experience
            teams
          </p>
        </div>
      </section>

      {/* ===== FEATURE ROWS ===== */}
      <section className="section features" id="features">
        <div className="wrap">
          <div className="frow reveal frow-ehr">
            <div className="ftext">
              <span className="fnum">1</span>
              <h3 className="h-xl">AI-powered summary &amp; review</h3>
              <p>
                JayCare pulls the visit straight from your existing EHR, drafts
                a clear, patient-friendly summary, then your team reviews and
                approves it before it reaches the patient.
              </p>
              <div className="ehr-note">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <ellipse cx="12" cy="5" rx="8" ry="3"></ellipse>
                  <path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"></path>
                  <path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"></path>
                </svg>
                <span>
                  <b>Pulls from your EHR</b> · Epic, Cerner &amp; more
                </span>
              </div>
            </div>
            <div className="fvis mk fvis-fill">
              <div className="mkbrow">
                <div className="mkbbar">
                  <span
                    className="mkbdot"
                    style={{ background: "#ff5f57" }}
                  ></span>
                  <span
                    className="mkbdot"
                    style={{ background: "#febc2e" }}
                  ></span>
                  <span
                    className="mkbdot"
                    style={{ background: "#28c840" }}
                  ></span>
                  <span
                    style={{
                      marginLeft: "10px",
                      fontSize: "10px",
                      color: "var(--mute)",
                      background: "var(--canvas)",
                      border: "1px solid var(--hairline-soft)",
                      borderRadius: "9999px",
                      padding: "3px 12px",
                    }}
                  >
                    app.jaycare.health/summaries/new
                  </span>
                </div>
                <Image
                  src="/jaycare-ehr-screen.png"
                  alt="JayCare create summary, pulled from your EHR"
                  className="ehr-shot-desktop"
                  width={1300}
                  height={928}
                  style={{ width: "100%", height: "auto" }}
                />
                <Image
                  src="/jaycare-ehr-screen-mobile_1.png"
                  alt="JayCare create summary, pulled from your EHR"
                  className="ehr-shot-mobile"
                  width={860}
                  height={1024}
                  style={{ width: "100%", height: "auto" }}
                />
              </div>
            </div>
          </div>
          <div className="frow flip reveal">
            <div className="ftext">
              <span className="fnum">2</span>
              <h3 className="h-xl">Secure patient messaging</h3>
              <p>
                Send patients a secure text link to review their visit summary
                without downloading an app.
              </p>
            </div>
            <div className="fvis mk">
              <div className="mkphone">
                <div
                  className="mkscr eqphone"
                  style={{ background: "#000000", color: "#E7EDF4" }}
                >
                  <div className="mkisland"></div>
                  <div className="mkstat" style={{ color: "#E7EDF4" }}>
                    <span>9:41</span>
                    <span className="mkicons">
                      <svg
                        width="11"
                        height="7"
                        viewBox="0 0 16 10"
                        fill="currentColor"
                      >
                        <rect
                          x="0"
                          y="6.5"
                          width="2.6"
                          height="3.5"
                          rx=".8"
                        ></rect>
                        <rect
                          x="4"
                          y="4.5"
                          width="2.6"
                          height="5.5"
                          rx=".8"
                        ></rect>
                        <rect
                          x="8"
                          y="2.3"
                          width="2.6"
                          height="7.7"
                          rx=".8"
                        ></rect>
                        <rect
                          x="12"
                          y="0"
                          width="2.6"
                          height="10"
                          rx=".8"
                        ></rect>
                      </svg>
                      <svg
                        width="10"
                        height="8"
                        viewBox="0 0 16 12"
                        fill="currentColor"
                      >
                        <path d="M8 2.4c2.5 0 4.8 1 6.5 2.6l-1.4 1.5C11.8 5.2 10 4.5 8 4.5s-3.8 .7-5.1 2L1.5 5C3.2 3.4 5.5 2.4 8 2.4z"></path>
                        <path d="M8 6c1.3 0 2.5 .5 3.4 1.4L8 10.8 4.6 7.4C5.5 6.5 6.7 6 8 6z"></path>
                      </svg>
                      <svg
                        width="17"
                        height="8"
                        viewBox="0 0 24 11"
                        fill="none"
                      >
                        <rect
                          x="1"
                          y="1"
                          width="19.5"
                          height="9"
                          rx="2.4"
                          stroke="currentColor"
                          strokeWidth="1"
                          opacity=".45"
                        ></rect>
                        <rect
                          x="2.4"
                          y="2.4"
                          width="14"
                          height="6.2"
                          rx="1.2"
                          fill="currentColor"
                        ></rect>
                        <rect
                          x="21.6"
                          y="3.6"
                          width="1.6"
                          height="3.8"
                          rx="1"
                          fill="currentColor"
                          opacity=".45"
                        ></rect>
                      </svg>
                    </span>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "0 15px",
                      marginTop: "-2px",
                    }}
                  >
                    <span
                      style={{
                        color: "#3B82F6",
                        fontSize: "19px",
                        lineHeight: "1",
                      }}
                    >
                      ‹
                    </span>
                    <span style={{ color: "#3B82F6", fontSize: "15px" }}>
                      ⓘ
                    </span>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: "4px",
                      padding: "0 0 6px",
                      marginTop: "-8px",
                      borderBottom: "1px solid #1C1C1E",
                    }}
                  >
                    <Image
                      src="/jaycare-avatar-mark.png"
                      alt="JayCare"
                      width={192}
                      height={192}
                      style={{
                        width: "40px",
                        height: "40px",
                        borderRadius: "50%",
                        display: "block",
                        flexShrink: "0",
                      }}
                    />
                    <div
                      style={{
                        fontSize: "11px",
                        fontWeight: "600",
                        display: "flex",
                        alignItems: "center",
                        gap: "3px",
                      }}
                    >
                      JayCare{" "}
                      <span style={{ color: "#7B8A9A", fontSize: "9px" }}>
                        ›
                      </span>
                    </div>
                  </div>
                  <div
                    className="msg-content"
                    style={{ padding: "12px 13px 6px" }}
                  >
                    <div
                      style={{
                        textAlign: "center",
                        fontSize: "8px",
                        color: "#7B8A9A",
                        marginBottom: "10px",
                      }}
                    >
                      TODAY 2:14 PM
                    </div>
                    <div
                      style={{
                        background: "#262629",
                        borderRadius: "18px",
                        borderBottomLeftRadius: "5px",
                        padding: "11px 13px",
                        fontSize: "10px",
                        lineHeight: "1.5",
                        maxWidth: "88%",
                        marginBottom: "10px",
                      }}
                    >
                      Hello, your health summary from today’s visit with{" "}
                      <b style={{ color: "#7FB4F5" }}>JayCare</b> is now
                      available.
                    </div>
                    <div
                      style={{
                        background: "#12202E",
                        border: "1px solid #1F3244",
                        borderRadius: "15px",
                        overflow: "hidden",
                        maxWidth: "92%",
                        marginBottom: "6px",
                      }}
                    >
                      <div
                        style={{
                          height: "70px",
                          background: "linear-gradient(120deg,#0E3A4A,#0B2233)",
                          display: "flex",
                          alignItems: "flex-end",
                          gap: "8px",
                          padding: "10px 12px",
                        }}
                      >
                        <div
                          style={{
                            width: "26px",
                            height: "26px",
                            borderRadius: "7px",
                            background: "rgba(255,255,255,.14)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: "12px",
                          }}
                        >
                          📄
                        </div>
                        <div
                          style={{
                            fontSize: "11px",
                            fontWeight: "700",
                            color: "#fff",
                          }}
                        >
                          JayCare Summary
                        </div>
                      </div>
                      <div style={{ padding: "11px 12px" }}>
                        <div
                          style={{
                            fontSize: "10.5px",
                            fontWeight: "700",
                            marginBottom: "3px",
                          }}
                        >
                          Visit Report Available
                        </div>
                        <div
                          style={{
                            fontSize: "9px",
                            color: "#9DB0C2",
                            lineHeight: "1.5",
                            marginBottom: "10px",
                          }}
                        >
                          Review your latest care updates, medications, and
                          follow-up tasks.
                        </div>
                        <div
                          style={{
                            background: "#0B1F33",
                            border: "1px solid #24384C",
                            borderRadius: "11px",
                            padding: "9px",
                            textAlign: "center",
                            fontSize: "10px",
                            fontWeight: "700",
                            color: "#fff",
                          }}
                        >
                          View Summary
                        </div>
                      </div>
                    </div>
                    <div
                      style={{
                        fontSize: "8px",
                        color: "#7B8A9A",
                        marginBottom: "10px",
                      }}
                    >
                      2:15 PM
                    </div>
                    <div
                      style={{
                        background: "#262629",
                        borderRadius: "18px",
                        borderBottomLeftRadius: "5px",
                        padding: "10px 13px",
                        fontSize: "9px",
                        fontStyle: "italic",
                        color: "#9DB0C2",
                        lineHeight: "1.5",
                        maxWidth: "90%",
                      }}
                    >
                      This link expires in 24 hours for your privacy. Please do
                      not share this message.
                    </div>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      padding: "8px 12px 14px",
                      borderTop: "1px solid #1C1C1E",
                    }}
                  >
                    <div
                      style={{
                        flex: "1",
                        border: "1px solid #3A3A3C",
                        borderRadius: "16px",
                        padding: "7px 13px",
                        fontSize: "10px",
                        color: "#8A8A8E",
                      }}
                    >
                      iMessage
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="frow reveal">
            <div className="ftext">
              <span className="fnum">3</span>
              <h3 className="h-xl">Follow-up assistant</h3>
              <p>
                Let patients ask practical questions about medications, next
                steps, care instructions, or conditions mentioned in their
                notes.
              </p>
            </div>
            <div className="fvis mk">
              <div className="mkphone">
                <div
                  className="mkscr eqphone"
                  style={{ background: "#D6E6FA" }}
                >
                  <div className="mkisland"></div>
                  <div
                    className="mkstat"
                    style={{ color: "#0b1f33", background: "#fff" }}
                  >
                    <span>9:41</span>
                    <span className="mkicons">
                      <svg
                        width="11"
                        height="7"
                        viewBox="0 0 16 10"
                        fill="currentColor"
                      >
                        <rect
                          x="0"
                          y="6.5"
                          width="2.6"
                          height="3.5"
                          rx=".8"
                        ></rect>
                        <rect
                          x="4"
                          y="4.5"
                          width="2.6"
                          height="5.5"
                          rx=".8"
                        ></rect>
                        <rect
                          x="8"
                          y="2.3"
                          width="2.6"
                          height="7.7"
                          rx=".8"
                        ></rect>
                        <rect
                          x="12"
                          y="0"
                          width="2.6"
                          height="10"
                          rx=".8"
                        ></rect>
                      </svg>
                      <svg
                        width="10"
                        height="8"
                        viewBox="0 0 16 12"
                        fill="currentColor"
                      >
                        <path d="M8 2.4c2.5 0 4.8 1 6.5 2.6l-1.4 1.5C11.8 5.2 10 4.5 8 4.5s-3.8 .7-5.1 2L1.5 5C3.2 3.4 5.5 2.4 8 2.4z"></path>
                        <path d="M8 6c1.3 0 2.5 .5 3.4 1.4L8 10.8 4.6 7.4C5.5 6.5 6.7 6 8 6z"></path>
                      </svg>
                      <svg
                        width="17"
                        height="8"
                        viewBox="0 0 24 11"
                        fill="none"
                      >
                        <rect
                          x="1"
                          y="1"
                          width="19.5"
                          height="9"
                          rx="2.4"
                          stroke="currentColor"
                          strokeWidth="1"
                          opacity=".45"
                        ></rect>
                        <rect
                          x="2.4"
                          y="2.4"
                          width="14"
                          height="6.2"
                          rx="1.2"
                          fill="currentColor"
                        ></rect>
                        <rect
                          x="21.6"
                          y="3.6"
                          width="1.6"
                          height="3.8"
                          rx="1"
                          fill="currentColor"
                          opacity=".45"
                        ></rect>
                      </svg>
                    </span>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "9px",
                      padding: "8px 14px 11px",
                      background: "#fff",
                      borderBottom: "1px solid #E1EAF4",
                    }}
                  >
                    <Image
                      src="/jaycare-avatar-assistant.png"
                      alt="JayCare Assistant"
                      width={128}
                      height={128}
                      style={{
                        width: "28px",
                        height: "28px",
                        borderRadius: "50%",
                        display: "block",
                        flexShrink: "0",
                        border: "1px solid #E1EAF4",
                      }}
                    />
                    <div style={{ flex: "1" }}>
                      <div
                        style={{
                          fontSize: "11px",
                          fontWeight: "700",
                          color: "#0b1f33",
                        }}
                      >
                        JayCare Assistant
                      </div>
                      <div
                        style={{
                          fontSize: "8px",
                          letterSpacing: ".06em",
                          color: "#64748B",
                        }}
                      >
                        AVAILABLE 24/7
                      </div>
                    </div>
                  </div>
                  <div
                    className="msg-content"
                    style={{ padding: "12px 13px 5px", background: "#D6E6FA" }}
                  >
                    <div
                      style={{
                        background: "#fff",
                        borderRadius: "15px",
                        borderTopLeftRadius: "5px",
                        padding: "11px 13px",
                        fontSize: "9.5px",
                        lineHeight: "1.55",
                        color: "#3C4F63",
                        marginBottom: "12px",
                      }}
                    >
                      Hi! I’m your JayCare assistant—your go-to for follow-up
                      health questions. Whether you’re curious about a
                      medication, want to learn more about a condition, explore
                      wellness tips, or stay on top of appointments, I’m here to
                      help.
                    </div>
                    <div
                      style={{
                        background: "#0B1F33",
                        color: "#fff",
                        borderRadius: "15px",
                        borderBottomRightRadius: "5px",
                        padding: "10px 13px",
                        fontSize: "9.5px",
                        lineHeight: "1.5",
                        maxWidth: "82%",
                        marginLeft: "auto",
                        marginBottom: "4px",
                      }}
                    >
                      What are the side effects of the Ibuprofen I was
                      prescribed?
                    </div>
                    <div
                      style={{
                        fontSize: "7.5px",
                        color: "#8AA1B8",
                        textAlign: "right",
                        marginBottom: "12px",
                      }}
                    >
                      You · 10:02 AM
                    </div>
                    <div
                      style={{
                        background: "#fff",
                        borderRadius: "15px",
                        borderTopLeftRadius: "5px",
                        padding: "11px 13px",
                        fontSize: "9.5px",
                        lineHeight: "1.55",
                        color: "#3C4F63",
                      }}
                    >
                      Common side effects of ibuprofen include stomach upset,
                      nausea, heartburn, and dizziness. Taking it with food may
                      help reduce stomach discomfort.
                    </div>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      background: "#fff",
                      border: "1px solid #DCE7F2",
                      borderRadius: "15px",
                      padding: "8px 11px",
                      margin: "2px 10px 12px",
                    }}
                  >
                    <span
                      style={{ flex: "1", fontSize: "9px", color: "#94A6B8" }}
                    >
                      Ask about your health…
                    </span>
                    <span
                      style={{
                        width: "24px",
                        height: "24px",
                        borderRadius: "50%",
                        background: "#0B1F33",
                        color: "#fff",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "10px",
                      }}
                    >
                      ➤
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===== AUDIENCE ===== */}
      <section className="section aud" id="pilot">
        <div className="wrap">
          <div className="aud-grid">
            <div className="aud-card dark reveal">
              <span className="aud-tag">For clinics &amp; providers</span>
              <h3 className="h-md">
                Fewer repeat questions, clearer instructions
              </h3>
              <p>
                Reduce repetitive follow-up questions and help patients leave
                with clearer instructions.
              </p>
              <ul className="aud-list">
                <li>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                  Staff review before sending
                </li>
                <li>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                  Secure link delivery
                </li>
                <li>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                  Patient-friendly summaries
                </li>
                <li>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                  Practical follow-up support
                </li>
              </ul>
            </div>
            <div className="aud-card soft reveal">
              <span className="aud-tag">For patients &amp; families</span>
              <h3 className="h-md">Understand what happened and what’s next</h3>
              <p>
                Understand what happened during the visit and what to do next.
              </p>
              <ul className="aud-list">
                <li>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                  Clear medication instructions
                </li>
                <li>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                  Follow-up steps
                </li>
                <li>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                  Warning signs from the care team
                </li>
                <li>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                  Practical questions answered securely
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ===== SAFETY ===== */}
      <section className="section safety" id="safety">
        <div className="wrap">
          <div className="safety-card reveal">
            <div className="safety-shield">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                <path d="m9 12 2 2 4-4"></path>
              </svg>
            </div>
            <h2 className="h-lg">Built for clarity, not diagnosis.</h2>
            <p>
              JayCare is not a replacement for doctors and does not provide
              emergency care or new diagnoses. It helps patients understand the
              instructions already provided by their care team.
            </p>
            <div className="safety-badges">
              <span className="safety-badge">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="11" width="18" height="11" rx="2"></rect>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                </svg>
                Secure link delivery
              </span>
              <span className="safety-badge">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M9 11l3 3L22 4"></path>
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
                </svg>
                Staff approval required
              </span>
              <span className="safety-badge">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <polyline points="14 2 14 8 20 8"></polyline>
                </svg>
                Grounded in your notes
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ===== FINAL CTA STRIP ===== */}
      <section className="ctastrip" id="cta">
        <div className="wrap reveal">
          <h2>Ready to improve the post-visit experience?</h2>
          <p>
            We’re looking to speak with doctors, nurses, care coordinators,
            clinic managers, and healthcare operators who deal with discharge
            instructions or patient follow-up.
          </p>
          <div className="cta-actions">
            <a
              href={CALENDLY_URL}
              className="btn btn-on-dark btn-lg"
              target="_blank"
              rel="noopener noreferrer"
            >
              Book a Demo
            </a>
          </div>
        </div>
      </section>

      {/* ===== FOOTER ===== */}
      <footer className="footer">
        <div className="wrap">
          <div className="foot-grid">
            <div className="foot-brand">
              <Image
                className="ll"
                src="/jaycare-logo-light.png"
                alt="JayCare"
                width={200}
                height={68}
              />
              <Image
                className="lw"
                src="/jaycare-logo-dark.png"
                alt="JayCare"
                width={201}
                height={68}
              />
              <p>
                Clear discharge summaries, sent securely to patients — so people
                understand their care plan and what to do next.
              </p>
            </div>
            <div className="foot-col">
              <h5>Product</h5>
              <a href="#features">Features</a>
              <a href="#features">How it works</a>
              <a href="#safety">Safety</a>
            </div>
            <div className="foot-col">
              <h5>Company</h5>
              <a href="#pilot">Pilot program</a>
              <a href="#cta">Request a demo</a>
            </div>
            <div className="foot-col">
              <h5>About</h5>
              <a href="/privacy">Privacy</a>
              <a href="#">Terms</a>
              <a href="#">Contact</a>
            </div>
          </div>
          <div className="foot-bottom">
            <p>© 2026 JayCare</p>
            <p>
              An early-stage healthcare project. Supports understanding of
              documented care instructions; not diagnoses or emergency care.
            </p>
          </div>
        </div>
      </footer>
    </>
  );
}
