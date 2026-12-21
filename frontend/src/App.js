import { BrowserRouter, Navigate, Routes, Route } from "react-router-dom";
import Login from "./pages/Login";
import Welcome from "./pages/Welcome";
import { PrismNotFound } from "./components/prism/Prism";
import AdminDashboard from "./pages/AdminDashboard";
import TeacherDashboard from "./pages/TeacherDashboard";
import StudentDashboard from "./pages/StudentDashboard";
import StudyPlanner from "./pages/StudyPlanner";
import StaffLogin from "./pages/StaffLogin";
import StaffDashboard from "./pages/StaffDashboard";
import { staffTokenKey, useAccountSession, useSessionExpiry, useStaffToken } from "./utils/session";

function AccountRoute({ role, Page }) {
  const { token, user } = useAccountSession();
  useSessionExpiry(token);
  if (!token || user.role !== role) return <Navigate replace to={`/login/${role}`} />;
  return <Page key={user.id || user._id || user.id_no} />;
}

function StaffRoute() {
  const token = useStaffToken();
  useSessionExpiry(token, staffTokenKey);
  return token ? <StaffDashboard key={token} /> : <Navigate replace to="/staff/login" />;
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Welcome />} />
        <Route path="/login/:role" element={<Login />} />
        <Route path="/admin/dashboard" element={<AccountRoute role="admin" Page={AdminDashboard} />} />
        <Route path="/teacher/dashboard" element={<AccountRoute role="teacher" Page={TeacherDashboard} />} />
        <Route path="/student/dashboard" element={<AccountRoute role="student" Page={StudentDashboard} />} />
        <Route path="/student/study-planner" element={<AccountRoute role="student" Page={StudyPlanner} />} />
        <Route path="/staff/login" element={<StaffLogin />} />
        <Route path="/staff/helpdesk" element={<StaffRoute />} />
        <Route path="*" element={<PrismNotFound />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
