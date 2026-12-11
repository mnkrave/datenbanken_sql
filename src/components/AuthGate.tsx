import { useEffect } from 'react';
import { SignInButton } from '@clerk/react';
import {
  BookmarkCheck,
  CalendarCheck2,
  Database,
  FileText,
  Lock,
  LogIn,
  Moon,
  Sun,
  Users,
} from 'lucide-react';

interface AuthGateProps {
  loading?: boolean;
}

function getSystemScheme(): 'dark' | 'light' {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyMetaScheme(stored: string | null) {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) {
    meta.content = stored === 'dark' || stored === 'light' ? stored : 'light dark';
  }
}

export function AuthGate({ loading = false }: AuthGateProps) {
  useEffect(() => {
    document.title = 'Anmelden | DBS I · SQL-Trainer';
  }, []);

  const handleToggleTheme = () => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem('color-scheme');
    } catch {
      stored = null;
    }
    const system = getSystemScheme();
    const currentlyRendered: 'dark' | 'light' =
      stored === 'dark' || stored === 'light' ? stored : system;
    const target: 'dark' | 'light' = currentlyRendered === 'dark' ? 'light' : 'dark';

    if (target === system) {
      try {
        localStorage.removeItem('color-scheme');
      } catch {
        // Ignore storage errors
      }
      applyMetaScheme(null);
    } else {
      try {
        localStorage.setItem('color-scheme', target);
      } catch {
        // Ignore storage errors
      }
      applyMetaScheme(target);
    }
  };

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="header-inner">
          <div className="brand-btn" style={{ cursor: 'default' }}>
            <span className="brand-icon" aria-hidden="true">
              <Database size={20} />
            </span>
            <span>
              <span className="brand-title">DBS I · SQL-Trainer</span>
              <span className="brand-sub">8 Klausur-Schemas · PostgreSQL Live</span>
            </span>
          </div>

          <div className="header-actions">
            <button
              type="button"
              className="btn icon-btn theme-toggle"
              onClick={handleToggleTheme}
            >
              <span className="option-to-dark">
                <Moon size={16} aria-hidden="true" />
                <span className="visually-hidden">Zu dunklem Design wechseln</span>
              </span>
              <span className="option-to-light">
                <Sun size={16} aria-hidden="true" />
                <span className="visually-hidden">Zu hellem Design wechseln</span>
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="main-content auth-gate-main">
        <section className="panel auth-gate-card" aria-labelledby="main-content">
          <div className="auth-gate-badge">
            <Lock size={15} aria-hidden="true" />
            Geschützter Trainingsbereich
          </div>

          <h1 id="main-content" tabIndex={-1} className="auth-gate-title">
            {loading ? 'Anmeldung wird geprüft …' : 'Bitte melde dich an, um SQL zu üben'}
          </h1>

          {loading ? (
            <p className="auth-gate-desc">
              Dein Konto und dein gespeicherter Fortschritt werden geladen.
            </p>
          ) : (
            <>
              <p className="auth-gate-desc">
                Der DBS I · SQL-Trainer ist nur für angemeldete Nutzer zugänglich. Nach dem Login
                werden dein Fortschritt, deine tägliche Streak, deine Ampel-Listen und deine
                Lerngruppe automatisch in der Cloud gespeichert.
              </p>

              <ul className="auth-gate-features" role="list">
                <li>
                  <CalendarCheck2 size={17} aria-hidden="true" />
                  <span>
                    <strong>Tages-Training:</strong> Jeden Tag 8 eigens erstellte Klausuraufgaben
                    (1 pro Schema)
                  </span>
                </li>
                <li>
                  <FileText size={17} aria-hidden="true" />
                  <span>
                    <strong>Übungsblätter:</strong> Alle 45 offiziellen SQL-Teilaufgaben inkl.
                    DDL/DML-Prüfung
                  </span>
                </li>
                <li>
                  <BookmarkCheck size={17} aria-hidden="true" />
                  <span>
                    <strong>Ampel &amp; Übungslisten:</strong> Aufgaben mit Rot, Gelb oder Grün
                    markieren &amp; eigene Listen starten
                  </span>
                </li>
                <li>
                  <Users size={17} aria-hidden="true" />
                  <span>
                    <strong>Lerngruppe:</strong> Fortschritt &amp; Streak gemeinsam mit Freunden
                    verfolgen
                  </span>
                </li>
              </ul>

              <div className="auth-gate-actions">
                <SignInButton mode="modal">
                  <button type="button" className="btn btn-primary auth-gate-btn">
                    <LogIn size={17} aria-hidden="true" />
                    Anmelden / Mit Google fortfahren
                  </button>
                </SignInButton>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
