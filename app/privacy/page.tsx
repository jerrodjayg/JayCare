"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import styles from "./privacy.module.css";

const CALENDLY_URL = "https://calendly.com/jerrodjaygbay4/jaycare-demo";

export default function Privacy() {
  // Same theme handling as the landing page: the default lives once as
  // data-theme on <html> in app/layout.tsx, read back here rather than
  // hardcoded a second time.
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

  // Only the nav's scrolled state is wired up here. The landing page's reveal
  // observer is deliberately left out: policy text must be readable even if the
  // observer never fires, so nothing on this page starts at opacity 0.
  useEffect(() => {
    const onScroll = () => {
      const nav = document.getElementById("nav");
      if (nav) nav.classList.toggle("scrolled", window.scrollY > 8);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      {/* ===== NAV ===== */}
      <header className="nav" id="nav">
        <div className="nav-inner">
          <a href="/" className="nav-logo" aria-label="JayCare home">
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
              <a href="/#features" className="nav-link">
                How it works
              </a>
              <a href="/#features" className="nav-link">
                Features
              </a>
              <a href="/#safety" className="nav-link">
                Safety
              </a>
              <a href="/#pilot" className="nav-link">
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
          <a href="/#features">How it works</a>
          <a href="/#features">Features</a>
          <a href="/#safety">Safety</a>
          <a href="/#pilot">Pilot</a>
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
        <div className={`wrap ${styles.heroGrid}`}>
          <div className={styles.heroCopy}>
            <span className={styles.eyebrow}>Privacy Policy</span>
            <h1 className="disp">
              Your Privacy <span className="hl">Matters</span>
            </h1>
            <p className="hero-sub">
              JayCare provides software that helps healthcare organizations turn
              clinical information into clear, patient-friendly visit summaries
              and support communication between healthcare teams and their
              patients. This Privacy Policy explains how we collect, use,
              disclose, and protect information when you visit our website or
              use JayCare&apos;s services.
            </p>
          </div>
          <svg
            className={styles.mark}
            viewBox="0 0 320 320"
            role="img"
            aria-label="Shield with padlock"
          >
            <circle cx="160" cy="160" r="160" fill="var(--accent-soft)" />
            <path
              d="M160 56 78 88v72c0 50 34 94 82 106 48-12 82-56 82-106V88l-82-32Z"
              fill="var(--primary)"
            />
            <rect x="122" y="150" width="76" height="66" rx="10" fill="#ffffff" />
            <path
              d="M138 150v-16a22 22 0 0 1 44 0v16"
              stroke="#ffffff"
              strokeWidth="15"
              fill="none"
            />
            <path
              d="M160 168a10 10 0 0 1 5 18.6V198h-10v-11.4A10 10 0 0 1 160 168Z"
              fill="var(--primary)"
            />
          </svg>
        </div>
      </section>

      {/* ===== POLICY ===== */}
      <section className={styles.doc}>
        <div className="wrap">
          <p className={styles.updated}>
            Last updated: <span>September 3, 2026</span>
          </p>

          <section className={styles.sec}>
            <div className={styles.num}>1.</div>
            <h2 className="h-md">Information We Collect</h2>
            <div className={styles.secBody}>
              <p>
                Depending on how you interact with JayCare, we may collect the
                following information:
              </p>
              <div className={styles.defs}>
                <p>
                  <b>Account and organization information:</b> Your name, work
                  email address, organization, role, login credentials, and
                  account settings.
                </p>
                <p>
                  <b>Patient and healthcare information:</b> Information provided
                  by healthcare organizations, authorized users, patients, or
                  connected healthcare systems. This may include Protected Health
                  Information (&quot;PHI&quot;), such as visit details, diagnoses,
                  medications, instructions, and other information needed to
                  provide JayCare&apos;s services.
                </p>
                <p>
                  <b>Service content:</b> Visit summaries, messages, questions,
                  feedback, and other content created, submitted, or received
                  through JayCare.
                </p>
                <p>
                  <b>Website and technical information:</b> IP address, browser
                  type, device information, pages viewed, referring pages, login
                  activity, timestamps, error reports, and security logs.
                </p>
                <p>
                  <b>Communications:</b> Information you provide when you request
                  a demo, join a pilot program, ask for support, submit a privacy
                  request, or otherwise contact us.
                </p>
              </div>
            </div>
          </section>

          <section className={styles.sec}>
            <div className={styles.num}>2.</div>
            <h2 className="h-md">How We Use Information</h2>
            <div className={styles.secBody}>
              <p>We may use information to:</p>
              <ul className={styles.bullets}>
                <li>Provide, operate, maintain, and improve JayCare.</li>
                <li>
                  Generate and display patient-friendly visit summaries and
                  related content.
                </li>
                <li>
                  Support authorized communication between healthcare
                  organizations and patients.
                </li>
                <li>
                  Create and manage accounts, authenticate users, and control
                  access.
                </li>
                <li>
                  Respond to questions, support requests, demo requests, and
                  pilot-program inquiries.
                </li>
                <li>
                  Monitor performance, troubleshoot problems, prevent misuse, and
                  protect the security and reliability of our services.
                </li>
                <li>
                  Comply with contracts, legal obligations, and applicable
                  regulatory requirements.
                </li>
                <li>
                  Enforce our agreements and protect the rights, safety, and
                  integrity of JayCare, our customers, users, and others.
                </li>
              </ul>
            </div>
          </section>

          <section className={styles.sec}>
            <div className={styles.num}>3.</div>
            <h2 className="h-md">Protected Health Information</h2>
            <div className={styles.secBody}>
              <p>
                When JayCare creates, receives, maintains, or transmits PHI on
                behalf of a healthcare organization, JayCare may act as that
                organization&apos;s business associate under the Health Insurance
                Portability and Accountability Act (&quot;HIPAA&quot;). In those
                circumstances, our handling of PHI is also governed by our
                agreement and Business Associate Agreement with that healthcare
                organization.
              </p>
              <p>
                We use and disclose PHI only as permitted by those agreements, as
                needed to provide the services, or as required by law. The
                healthcare organization responsible for a patient&apos;s medical
                record generally handles patient requests to access, correct, or
                otherwise exercise rights concerning that record. JayCare assists
                the organization as required by applicable law and our agreements.
              </p>
              <p>
                This Privacy Policy is not a healthcare provider&apos;s HIPAA
                Notice of Privacy Practices. Patients should review their
                healthcare provider&apos;s notice for information about the
                provider&apos;s privacy practices and patient rights.
              </p>
            </div>
          </section>

          <section className={styles.sec}>
            <div className={styles.num}>4.</div>
            <h2 className="h-md">Artificial Intelligence</h2>
            <div className={styles.secBody}>
              <p>
                Some JayCare features use artificial intelligence to help create
                patient-friendly summaries and related content. Information may be
                processed by AI service providers when necessary to provide these
                features.
              </p>
              <p>
                JayCare does not use AI-generated content as a replacement for
                professional medical judgment. Healthcare organizations and their
                authorized professionals are responsible for reviewing
                AI-generated content before relying on it or sharing it with a
                patient.
              </p>
            </div>
          </section>

          <section className={styles.sec}>
            <div className={styles.num}>5.</div>
            <h2 className="h-md">How We Disclose Information</h2>
            <div className={styles.secBody}>
              <p>We may disclose information in the following circumstances:</p>
              <div className={styles.defs}>
                <p>
                  <b>Healthcare organizations:</b> We may disclose information to
                  the healthcare organization responsible for providing care or
                  making JayCare available to a patient.
                </p>
                <p>
                  <b>Service providers:</b> We may disclose information to vendors
                  that help us provide infrastructure, hosting, data storage,
                  artificial intelligence, messaging, security, analytics, and
                  support services. These providers may access information only as
                  needed to perform services for us and are subject to applicable
                  contractual obligations.
                </p>
                <p>
                  <b>Legal and safety purposes:</b> We may disclose information
                  when we believe disclosure is required by law or reasonably
                  necessary to respond to lawful requests, enforce our agreements,
                  protect rights or safety, investigate fraud or misuse, or
                  maintain the security of our services.
                </p>
                <p>
                  <b>Business transactions:</b> If JayCare is involved in a
                  merger, financing, acquisition, reorganization, bankruptcy, or
                  sale of assets, information may be disclosed as part of that
                  transaction, subject to applicable law and contractual
                  restrictions.
                </p>
                <p>
                  <b>With authorization:</b> We may disclose information when you,
                  a healthcare organization, or another authorized party directs
                  us to do so.
                </p>
              </div>
              <p>
                When a service provider creates, receives, maintains, or transmits
                PHI on our behalf, we require appropriate contractual protections,
                including a Business Associate Agreement when required.
              </p>
              <p className={styles.standout}>
                JayCare does not sell PHI or personal information.
              </p>
            </div>
          </section>

          <section className={styles.sec}>
            <div className={styles.num}>6.</div>
            <h2 className="h-md">Cookies and Similar Technologies</h2>
            <div className={styles.secBody}>
              <p>
                JayCare may use cookies and similar technologies that are
                necessary for authentication, security, preferences, and service
                operation. We may also use limited analytics to understand website
                performance and improve our services. You can manage certain
                cookies through your browser settings, although disabling
                necessary cookies may prevent some features from working properly.
              </p>
            </div>
          </section>

          <section className={styles.sec}>
            <div className={styles.num}>7.</div>
            <h2 className="h-md">Data Security</h2>
            <div className={styles.secBody}>
              <p>
                We use administrative, technical, and organizational safeguards
                designed to protect information against unauthorized access, loss,
                misuse, alteration, or disclosure. No system or method of
                transmission is completely secure, so we cannot guarantee absolute
                security. If you believe information has been accessed or
                disclosed without authorization, please contact us promptly using
                the information below.
              </p>
            </div>
          </section>

          <section className={styles.sec}>
            <div className={styles.num}>8.</div>
            <h2 className="h-md">Data Retention</h2>
            <div className={styles.secBody}>
              <p>
                We retain information for as long as reasonably necessary to
                provide JayCare, fulfill our contractual obligations, comply with
                applicable law, resolve disputes, enforce our agreements, and
                maintain security. Retention of patient information may also be
                controlled by the healthcare organization responsible for the
                patient&apos;s medical record and the terms of our agreement with
                that organization. When information is no longer needed, we take
                reasonable steps to delete, de-identify, or securely dispose of
                it, subject to legal and contractual requirements.
              </p>
            </div>
          </section>

          <section className={styles.sec}>
            <div className={styles.num}>9.</div>
            <h2 className="h-md">Your Privacy Choices and Rights</h2>
            <div className={styles.secBody}>
              <p>
                Depending on where you live and how you use JayCare, you may have
                rights concerning your personal information, such as requesting
                access, correction, or deletion. These rights may be limited by
                applicable law and by JayCare&apos;s obligations to healthcare
                organizations.
              </p>
              <p>
                If you are a patient seeking access to, correction of, or another
                action involving your medical record, please contact your
                healthcare provider directly. For other privacy requests, contact
                JayCare using the information below. We may need to verify your
                identity before completing a request.
              </p>
              <p>
                You may opt out of non-essential promotional emails by using the
                unsubscribe instructions included in those messages. You may still
                receive service-related communications when necessary to operate
                JayCare or manage your account.
              </p>
            </div>
          </section>

          <section className={styles.sec}>
            <div className={styles.num}>10.</div>
            <h2 className="h-md">Children&apos;s Privacy</h2>
            <div className={styles.secBody}>
              <p>
                JayCare&apos;s public website is not directed to children under
                13, and we do not knowingly collect personal information directly
                from children under 13 through the public website. Healthcare
                information concerning a minor may be processed through JayCare
                when submitted or authorized by a healthcare organization and
                handled in accordance with applicable law and our agreements.
              </p>
            </div>
          </section>

          <section className={styles.sec}>
            <div className={styles.num}>11.</div>
            <h2 className="h-md">Third-Party Services and Links</h2>
            <div className={styles.secBody}>
              <p>
                JayCare may integrate with third-party services or link to
                websites that we do not control. Their privacy practices are
                governed by their own policies. We encourage you to review those
                policies before providing information directly to a third party.
              </p>
            </div>
          </section>

          <section className={styles.sec}>
            <div className={styles.num}>12.</div>
            <h2 className="h-md">Changes to This Privacy Policy</h2>
            <div className={styles.secBody}>
              <p>
                We may update this Privacy Policy as JayCare develops or as legal,
                regulatory, or operational requirements change. When we make
                changes, we will update the &quot;Last updated&quot; date above. If
                a change is material, we may provide additional notice as required
                by law or our agreements.
              </p>
            </div>
          </section>

          <section className={styles.sec}>
            <div className={styles.num}>13.</div>
            <h2 className="h-md">Contact Us</h2>
            <div className={styles.secBody}>
              <p>
                If you have questions about this Privacy Policy, your personal
                information, or JayCare&apos;s privacy practices, please email{" "}
                <a href="mailto:jam@jaycare.ai">jam@jaycare.ai</a>.
              </p>
              <p>
                Please do not send medical records, patient information, or other
                PHI through ordinary email or the public contact page.
              </p>
            </div>
          </section>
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
              <a href="/#features">Features</a>
              <a href="/#features">How it works</a>
              <a href="/#safety">Safety</a>
            </div>
            <div className="foot-col">
              <h5>Company</h5>
              <a href="/#pilot">Pilot program</a>
              <a href="/#cta">Request a demo</a>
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
