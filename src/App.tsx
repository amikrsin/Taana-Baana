import {
  ClipboardList,
  LayoutDashboard,
  Package,
  Shirt,
  Users,
} from 'lucide-react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { BuyerShell } from './components/BuyerShell';
import { PortalShell, type PortalNavItem } from './components/PortalShell';
import { RequireRole } from './components/RequireRole';
import { SectionPlaceholderPage } from './components/SectionPlaceholderPage';
import { AdminOrdersPage } from './pages/admin/AdminOrdersPage';
import { AdminProductsPage } from './pages/admin/AdminProductsPage';
import { AdminRfqsPage } from './pages/admin/AdminRfqsPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { BuyerOrdersPage } from './pages/BuyerOrdersPage';
import { BuyerRfqsPage } from './pages/BuyerRfqsPage';
import { CataloguePage } from './pages/CataloguePage';
import { LoginPage } from './pages/LoginPage';
import { VendorOrdersPage } from './pages/vendor/VendorOrdersPage';
import { VendorProductsPage } from './pages/vendor/VendorProductsPage';
import { VendorRfqsPage } from './pages/vendor/VendorRfqsPage';

const VENDOR_NAV: PortalNavItem[] = [
  { to: '/vendor', label: 'Products', icon: Shirt, end: true },
  { to: '/vendor/rfqs', label: 'RFQ Inbox', icon: ClipboardList },
  { to: '/vendor/orders', label: 'Orders', icon: Package },
];

const ADMIN_NAV: PortalNavItem[] = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/products', label: 'Products', icon: Shirt },
  { to: '/admin/rfqs', label: 'RFQs', icon: ClipboardList },
  { to: '/admin/orders', label: 'Orders', icon: Package },
];

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<BuyerShell />}>
            <Route path="/" element={<CataloguePage />} />
            <Route
              path="/rfqs"
              element={
                <RequireRole allowedRoles={['buyer']}>
                  <BuyerRfqsPage />
                </RequireRole>
              }
            />
            <Route
              path="/orders"
              element={
                <RequireRole allowedRoles={['buyer']}>
                  <BuyerOrdersPage />
                </RequireRole>
              }
            />
            <Route path="/login" element={<LoginPage />} />
          <Route
            path="*"
            element={
              <SectionPlaceholderPage
                title="Page not found"
                subtitle="The requested page does not exist."
                emptyTitle="Nothing here"
                emptyDescription="Check the URL or return to the catalogue."
                action={
                  <Link
                    to="/"
                    className="inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
                  >
                    Go to catalogue
                  </Link>
                }
              />
            }
          />
        </Route>

        <Route
          path="/vendor"
          element={
            <RequireRole allowedRoles={['vendor']}>
              <PortalShell portalTitle="Vendor Portal" navItems={VENDOR_NAV} />
            </RequireRole>
          }
        >
          <Route index element={<VendorProductsPage />} />
          <Route path="products" element={<VendorProductsPage />} />
          <Route path="rfqs" element={<VendorRfqsPage />} />
          <Route path="orders" element={<VendorOrdersPage />} />
        </Route>

        <Route
          path="/admin"
          element={
            <RequireRole allowedRoles={['admin']}>
              <PortalShell portalTitle="Admin Portal" navItems={ADMIN_NAV} />
            </RequireRole>
          }
        >
          <Route
            index
            element={
              <SectionPlaceholderPage
                title="Admin Overview"
                subtitle="Manage users, product approvals, RFQ routing, and orders."
                emptyTitle="Admin workspace ready"
                emptyDescription="Live D1 counts and management forms will be wired here in T3+."
              />
            }
          />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="products" element={<AdminProductsPage />} />
          <Route path="rfqs" element={<AdminRfqsPage />} />
          <Route path="orders" element={<AdminOrdersPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
    </AuthProvider>
  );
}
