import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import ProtectedRoute from "./auth/ProtectedRoute";
import Home from "./pages/Home";
import Login from "./pages/Login";
import Register from "./pages/Register";
import { ForgotPassword, ResetPassword, VerifyEmail } from "./pages/EmailPages";
import CandidateProfile from "./pages/CandidateProfileNew";
import RecruiterProfile from "./pages/RecruiterProfile";
import RecruiterJobs from "./pages/RecruiterJobs";
import JobApplicants from "./pages/JobApplicants";
import CandidateJobs from "./pages/CandidateJobs";
import JobDetail from "./pages/JobDetail";
import CvReportPage from "./m3/CvReportPage";
import M5MatchingPage from "./m5/M5MatchingPage";
import M5ScoreDetailPage from "./m5/M5ScoreDetailPage";
import M5TalentPoolPage from "./m5/M5TalentPoolPage";
import M5NotificationsPage from "./m5/M5NotificationsPage";
import M5PreferencesPage from "./m5/M5PreferencesPage";

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/notifications" element={<M5NotificationsPage />} />
            <Route path="/settings" element={<M5PreferencesPage />} />
            <Route path="/jobs/:id" element={<JobDetail />} />
          </Route>
          <Route element={<ProtectedRoute role="CANDIDATE" />}>
            <Route path="/candidate" element={<CandidateProfile />} />
            <Route path="/candidate/jobs" element={<CandidateJobs />} />
            <Route path="/candidate/cv-report" element={<CvReportPage />} />
          </Route>
          <Route element={<ProtectedRoute role="RECRUITER" />}>
            <Route path="/recruiter" element={<RecruiterProfile />} />
            <Route path="/recruiter/jobs" element={<RecruiterJobs />} />
            <Route path="/recruiter/jobs/:jobId/applicants" element={<JobApplicants />} />
            <Route path="/recruiter/matching" element={<M5MatchingPage />} />
            <Route path="/recruiter/matching/:applicationId" element={<M5ScoreDetailPage />} />
            <Route path="/recruiter/talent-pool" element={<M5TalentPoolPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
