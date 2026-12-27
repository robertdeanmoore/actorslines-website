import { Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import { RequireAdmin, RequireAuth } from "./auth/guards";
import LandingPage from "./pages/LandingPage";
import PrivacyPage from "./pages/PrivacyPage";
import TermsPage from "./pages/TermsPage";
import LoginPage from "./pages/auth/LoginPage";
import RegisterPage from "./pages/auth/RegisterPage";
import AcceptInvitePage from "./pages/auth/AcceptInvitePage";
import ResetPasswordPage from "./pages/auth/ResetPasswordPage";
import UpdatePasswordPage from "./pages/auth/UpdatePasswordPage";
import MobileCaptchaPage from "./pages/auth/MobileCaptchaPage";
import ProfilePage from "./pages/account/ProfilePage";
import KbListPage from "./pages/kb/KbListPage";
import KbArticlePage from "./pages/kb/KbArticlePage";
import NewRequestPage from "./pages/requests/NewRequestPage";
import MyRequestsPage from "./pages/requests/MyRequestsPage";
import RequestDetailPage from "./pages/requests/RequestDetailPage";
import BoardPage from "./pages/board/BoardPage";
import BoardPostPage from "./pages/board/BoardPostPage";
import AdminQueuePage from "./pages/admin/AdminQueuePage";
import AdminRequestRoute from "./pages/admin/AdminRequestRoute";
import AdminInvitesPage from "./pages/admin/AdminInvitesPage";
import AdminLicencesPage from "./pages/admin/AdminLicencesPage";
import AdminUserLicencesPage from "./pages/admin/AdminUserLicencesPage";
import AdminCodesPage from "./pages/admin/AdminCodesPage";
import TelemetryPage from "./pages/admin/TelemetryPage";
import AdminBetaListPage from "./pages/admin/AdminBetaListPage";
import AdminBetaDetailPage from "./pages/admin/AdminBetaDetailPage";
import BetaPage from "./pages/BetaPage";
import NotifyLinkPage from "./pages/NotifyLinkPage";
import LearnScriptsPage from "./pages/learn-lines/LearnScriptsPage";
import LearnPracticePage from "./pages/learn-lines/LearnPracticePage";
import UiGalleryRoute from "./pages/dev/UiGalleryRoute";
import TutorialsPage from "./pages/TutorialsPage";
import PricingPage from "./pages/PricingPage";
import AdminPricingPage from "./pages/admin/AdminPricingPage";
import FeaturesPage from "./pages/FeaturesPage";
import ClassicsPage from "./pages/ClassicsPage";
import FaqPage from "./pages/FaqPage";
import SupportPage from "./pages/SupportPage";
import DeleteAccountPage from "./pages/DeleteAccountPage";
import NotFound from "./components/ui/NotFound";

export default function App() {
  return (
    <Routes>
      <Route path="/mobile-captcha" element={<MobileCaptchaPage />} />
      <Route element={<Layout />}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/delete-account" element={<DeleteAccountPage />} />
        <Route path="/terms" element={<TermsPage />} />
        {/* Preview/dev only: component gallery for WIP 257 slice 2. Redirects home on production hosts. */}
        <Route path="/_ui-gallery" element={<UiGalleryRoute />} />
        <Route path="/tutorials" element={<TutorialsPage />} />
        <Route path="/features" element={<FeaturesPage />} />
        <Route path="/classics" element={<ClassicsPage />} />
        <Route path="/faq" element={<FaqPage />} />
        <Route path="/support" element={<SupportPage />} />
        <Route path="/beta" element={<BetaPage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/notify/:action/:token" element={<NotifyLinkPage />} />
        <Route path="/invite/:token" element={<AcceptInvitePage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/update-password" element={<UpdatePasswordPage />} />
        {/* Public: the in-app Help deep-links here by slug (Actors Lines #49) — most app users
            have no website account at all, so this must not require sign-in. */}
        <Route path="/kb" element={<KbListPage />} />
        <Route path="/kb/:slug" element={<KbArticlePage />} />

        <Route element={<RequireAuth />}>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/requests" element={<MyRequestsPage />} />
          <Route path="/requests/new" element={<NewRequestPage />} />
          <Route path="/requests/:id" element={<RequestDetailPage />} />
          <Route path="/board" element={<BoardPage />} />
          <Route path="/board/:id" element={<BoardPostPage />} />
          <Route path="/learn-lines" element={<LearnScriptsPage />} />
          <Route path="/learn-lines/:scriptId" element={<LearnPracticePage />} />

          <Route element={<RequireAdmin />}>
            <Route path="/admin" element={<AdminQueuePage />} />
            <Route path="/admin/requests/:id" element={<AdminRequestRoute />} />
            <Route path="/admin/invites" element={<AdminInvitesPage />} />
            <Route path="/admin/licences" element={<AdminLicencesPage />} />
            <Route path="/admin/licences/:userId" element={<AdminUserLicencesPage />} />
            <Route path="/admin/codes" element={<AdminCodesPage />} />
            <Route path="/admin/telemetry" element={<TelemetryPage />} />
            <Route path="/admin/pricing" element={<AdminPricingPage />} />
            <Route path="/admin/beta" element={<AdminBetaListPage />} />
            <Route path="/admin/beta/:id" element={<AdminBetaDetailPage />} />
          </Route>
        </Route>
        {/* Catch-all. Worker answers unknown paths with HTTP 404 + this shell; keep worker KNOWN_ROUTES in step with the routes above. */}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
