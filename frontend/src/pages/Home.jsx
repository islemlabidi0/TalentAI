import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import "./Home.css";
import LatestJobs from "../components/LatestJobs";

export default function Home() {
  const { user } = useAuth();

  // If logged in, show dashboard link
  if (user) {
    const dashboardLink = user.role === "RECRUITER" ? "/recruiter" : "/candidate";
    return (
      <div className="home-layout">
        <div className="home-hero">
          <h1 className="home-title">🎯 TalentAI</h1>
          <p className="home-subtitle">AI-Powered Recruitment Platform</p>
          <div className="home-actions">
            <Link to={dashboardLink} className="btn-primary btn-large">
              Go to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="home-layout">
      {/* Hero Section */}
      <section className="home-hero">
        <div className="hero-content">
          <div className="hero-badge">
            <span>🚀 Powered by AI</span>
          </div>
          
          <h1 className="home-title">
            Find Your Perfect Match with <span className="gradient-text">TalentAI</span>
          </h1>
          
          <p className="home-subtitle">
            Connect talented candidates with amazing opportunities using AI-powered matching,
            automated screening, and intelligent insights.
          </p>

          <div className="home-actions">
            <Link to="/register" className="btn-primary btn-large">
              Get Started Free
            </Link>
            <Link to="/login" className="btn-secondary btn-large">
              Sign In
            </Link>
          </div>

          <div className="hero-stats">
            <div className="stat-item">
              <strong>AI-Powered</strong>
              <span>Smart Matching</span>
            </div>
            <div className="stat-item">
              <strong>Instant</strong>
              <span>CV Analysis</span>
            </div>
            <div className="stat-item">
              <strong>Fair & Unbiased</strong>
              <span>Recruitment</span>
            </div>
          </div>
        </div>
      </section>
      <LatestJobs />

      {/* Features Section */}
      <section className="home-features">
        <h2 className="section-title">Why Choose TalentAI?</h2>
        
        <div className="features-grid">
          <div className="feature-card">
            <div className="feature-icon">🎯</div>
            <h3>Smart Matching</h3>
            <p>
              AI analyzes skills, experience, and job requirements to find the perfect fit
              for both candidates and recruiters.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">📊</div>
            <h3>ATS Scoring</h3>
            <p>
              Get instant feedback on your CV with our Applicant Tracking System.
              Improve your chances before applying.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">⚡</div>
            <h3>Fast Processing</h3>
            <p>
              Automated CV parsing and analysis saves hours of manual work.
              Get results in seconds, not days.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">🔒</div>
            <h3>Secure & Private</h3>
            <p>
              Your data is protected with enterprise-grade security.
              We never share your information without permission.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">🎓</div>
            <h3>Smart Insights</h3>
            <p>
              Detailed explanations for every match score help you understand
              why a candidate fits or doesn't fit.
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">🌍</div>
            <h3>Made in Tunisia</h3>
            <p>
              Built for the Tunisian job market with support for both
              French and Arabic CVs. 🇹🇳
            </p>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="home-how">
        <h2 className="section-title">How It Works</h2>
        
        <div className="how-grid">
          <div className="how-card">
            <div className="how-number">1</div>
            <h3>Create Your Profile</h3>
            <p>Sign up as a candidate or recruiter in seconds</p>
          </div>

          <div className="how-arrow">→</div>

          <div className="how-card">
            <div className="how-number">2</div>
            <h3>Upload or Post</h3>
            <p>Candidates upload CVs, recruiters post jobs</p>
          </div>

          <div className="how-arrow">→</div>

          <div className="how-card">
            <div className="how-number">3</div>
            <h3>AI Magic</h3>
            <p>Our AI analyzes and matches the best fits</p>
          </div>

          <div className="how-arrow">→</div>

          <div className="how-card">
            <div className="how-number">4</div>
            <h3>Connect</h3>
            <p>Get matched and start your journey</p>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="home-cta">
        <div className="cta-content">
          <h2>Ready to Transform Your Recruitment?</h2>
          <p>Join TalentAI today and experience the future of hiring</p>
          <div className="cta-actions">
            <Link to="/register" className="btn-primary btn-large">
              Start Now - It's Free
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="home-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <h3>🎯 TalentAI</h3>
            <p>AI-Powered Recruitment Platform</p>
          </div>
          
          <div className="footer-links">
            <Link to="/register">Sign Up</Link>
            <Link to="/login">Sign In</Link>
          </div>
        </div>
        
        <div className="footer-bottom">
          <p>© {new Date().getFullYear()} TalentAI. Built with ❤️ in Tunisia</p>
        </div>
      </footer>
    </div>
  );
}
