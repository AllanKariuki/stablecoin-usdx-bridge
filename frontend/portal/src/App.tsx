import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { featureEnabled, type FeatureKey } from '@damp/web-shared';
import { AuthCallback, RequireAuth, RequirePermission, RequireRole, useAuth } from '@damp/web-shared/auth';
import { NotFoundPage } from '@damp/web-shared/pages';
import { FullPageLoader } from '@damp/web-shared/ui';
import PortalLayout from './components/PortalLayout';
import Landing from './pages/Landing';
import HomePage from './pages/HomePage';
import WalletsPage from './pages/WalletsPage';
import WalletDetailPage from './pages/WalletDetailPage';
import ConvertPage from './pages/ConvertPage';
import TradePage from './pages/TradePage';
import AssetDetailPage from './pages/AssetDetailPage';
import MoveMoneyPage from './pages/MoveMoneyPage';
import UsdxPage from './pages/UsdxPage';
import TransactionsPage from './pages/TransactionsPage';
import PaymentsPage from './pages/PaymentsPage';
import PlanningPage from './pages/PlanningPage';
import LoansPage from './pages/LoansPage';
import BillsPage from './pages/BillsPage';
import ReceivePage from './pages/ReceivePage';
import RequestsPage from './pages/RequestsPage';
import PosPage from './pages/PosPage';
import ScanPage from './pages/ScanPage';
import SendMoneyPage from './pages/SendMoneyPage';
import DepositPage from './pages/DepositPage';
import HelpPage from './pages/HelpPage';
import WithdrawPage from './pages/WithdrawPage';
import PayInvoicePage from './pages/PayInvoicePage';
import ReservesPage from './pages/ReservesPage';
import VerificationPage from './pages/VerificationPage';
import NotificationsPage from './pages/NotificationsPage';
import ApprovalsPage from './pages/ApprovalsPage';
import SettingsPage from './pages/SettingsPage';

/** Staff who sign in here are pointed at the Ops Console instead. */
const OPS_CONSOLE = { label: 'Open the Ops Console', href: 'http://localhost:5174' };

/** A switched-off module is simply not there. */
function Feature({ name, children }: { name: FeatureKey; children: ReactNode }) {
  return featureEnabled(name) ? children : <NotFoundPage />;
}

function PublicHome() {
  const { status } = useAuth();
  if (status === 'loading') return <FullPageLoader label="Checking your session" />;
  return status === 'authenticated' ? <Navigate to="/home" replace /> : <Landing />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<PublicHome />} />
      <Route path="/auth/callback" element={<AuthCallback />} />
      {/* services/payments links invoice payers here; it must open without an account. */}
      <Route path="/pay/:payToken" element={<PayInvoicePage />} />
      {/* "See the dollars": public by design, served by services/rms directly. */}
      <Route path="/reserves" element={<ReservesPage />} />

      <Route
        element={
          <RequireAuth>
            <RequireRole roles={['customer', 'company']} elsewhere={OPS_CONSOLE}>
              <PortalLayout />
            </RequireRole>
          </RequireAuth>
        }
      >
        <Route path="/home" element={<HomePage />} />
        <Route path="/wallets" element={<RequirePermission anyOf={['wallets:read:own']}><WalletsPage /></RequirePermission>} />
        <Route path="/wallets/:walletId" element={<RequirePermission anyOf={['wallets:read:own']}><WalletDetailPage /></RequirePermission>} />
        <Route path="/convert" element={<RequirePermission anyOf={['fx:convert']}><ConvertPage /></RequirePermission>} />
        <Route path="/trade" element={<Feature name="trading"><RequirePermission anyOf={['fx:convert']}><TradePage /></RequirePermission></Feature>} />
        <Route path="/trade/:asset" element={<Feature name="trading"><RequirePermission anyOf={['fx:convert']}><AssetDetailPage /></RequirePermission></Feature>} />
        <Route path="/move" element={<Navigate to="/move/deposit" replace />} />
        <Route path="/move/deposit" element={<RequirePermission anyOf={['wallets:write:own']}><DepositPage /></RequirePermission>} />
        <Route path="/move/withdraw" element={<RequirePermission anyOf={['wallets:write:own']}><WithdrawPage /></RequirePermission>} />
        <Route path="/move/:kind" element={<RequirePermission anyOf={['wallets:write:own']}><MoveMoneyPage /></RequirePermission>} />
        <Route path="/usdx" element={<Feature name="usdx"><RequirePermission anyOf={['issuance:create', 'redemption:create']}><UsdxPage /></RequirePermission></Feature>} />
        <Route path="/transactions" element={<RequirePermission anyOf={['transactions:read:own']}><TransactionsPage /></RequirePermission>} />
        <Route path="/payments/*" element={<RequirePermission anyOf={['payments:read:own']}><PaymentsPage /></RequirePermission>} />
        <Route path="/planning/*" element={<Feature name="planning"><RequirePermission anyOf={['payments:read:own']}><PlanningPage /></RequirePermission></Feature>} />
        <Route path="/loans/*" element={<Feature name="loans"><RequirePermission anyOf={['payments:read:own']}><LoansPage /></RequirePermission></Feature>} />
        <Route path="/send" element={<RequirePermission anyOf={['payments:write:own']}><SendMoneyPage /></RequirePermission>} />
        <Route path="/bills" element={<Feature name="bills"><RequirePermission anyOf={['payments:read:own']}><BillsPage /></RequirePermission></Feature>} />
        <Route path="/scan" element={<Feature name="pos"><RequirePermission anyOf={['payments:write:own']}><ScanPage /></RequirePermission></Feature>} />
        <Route path="/pos" element={<Feature name="pos"><RequirePermission anyOf={['merchants:apply']}><PosPage /></RequirePermission></Feature>} />
        <Route path="/requests" element={<RequirePermission anyOf={['payments:read:own']}><RequestsPage /></RequirePermission>} />
        <Route path="/receive" element={<RequirePermission anyOf={['payments:read:own']}><ReceivePage /></RequirePermission>} />
        <Route path="/verification" element={<RequirePermission anyOf={['kyc:submit']}><VerificationPage /></RequirePermission>} />
        <Route path="/notifications" element={<RequirePermission anyOf={['notifications:read:own']}><NotificationsPage /></RequirePermission>} />
        <Route path="/approvals" element={<RequirePermission anyOf={['approvals:propose', 'approvals:decide']}><ApprovalsPage /></RequirePermission>} />
        <Route path="/settings/*" element={<SettingsPage />} />
        <Route path="/help/*" element={<HelpPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
