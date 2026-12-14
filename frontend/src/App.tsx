import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { DashboardLayout } from './layouts/DashboardLayout';
import { AttackSimulatorPage } from './pages/AttackSimulatorPage';
import { CustodyTransfersPage } from './pages/CustodyTransfersPage';
import { LoginPage } from './pages/LoginPage';
import { OrganisationsPage } from './pages/OrganisationsPage';
import { OverviewPage } from './pages/OverviewPage';
import { ProductRegistryPage } from './pages/ProductRegistryPage';
import { QRVerificationPage } from './pages/QRVerificationPage';
import { SecurityCentrePage } from './pages/SecurityCentrePage';
import { SettingsPage } from './pages/SettingsPage';
import { SupplyChainHistoryPage } from './pages/SupplyChainHistoryPage';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-navy-900 text-cyan-400 text-sm">
        Initializing PROOFCHAIN...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<OverviewPage />} />
            <Route path="products" element={<ProductRegistryPage />} />
            <Route path="verify" element={<QRVerificationPage />} />
            <Route path="transfers" element={<CustodyTransfersPage />} />
            <Route path="history" element={<SupplyChainHistoryPage />} />
            <Route path="security" element={<SecurityCentrePage />} />
            <Route path="simulator" element={<AttackSimulatorPage />} />
            <Route path="organisations" element={<OrganisationsPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
