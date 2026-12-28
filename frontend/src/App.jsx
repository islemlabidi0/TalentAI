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
          <Route element={<ProtectedRoute role="CANDIDATE" />}>
            <Route path="/candidate" element={<CandidateProfile />} />
          </Route>
          <Route element={<ProtectedRoute role="RECRUITER" />}>
            <Route path="/recruiter" element={<RecruiterProfile />} />
            <Route path="/recruiter/jobs" element={<RecruiterJobs />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
