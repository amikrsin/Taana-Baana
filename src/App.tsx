import {
  ClipboardList,
  LayoutDashboard,
  Package,
  Shirt,
  Users,
} from 'lucide-react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { BuyerShell } from './components/BuyerShell';
import { PortalShell, type PortalNavItem } from './components/PortalShell';
import { SectionPlaceholderPage } from './components/SectionPlaceholderPage';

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
    <BrowserRouter>
      <Routes>
        <Route element={<BuyerShell />}>
          <Route
            path="/"
            element={
              <SectionPlaceholderPage
                title="Catalogue"
                subtitle="Approved garment styles for wholesale quotation. Request a quote directly from any product once accounts and sample products are added."
                emptyTitle="No approved products yet"
                emptyDescription="This project skeleton uses a Cloudflare Worker with D1 and R2 bindings. Product data, search, and filters are added in later tasks after the database is connected."
              />
            }
          />
          <Route
            path="/rfqs"
            element={
              <SectionPlaceholderPage
                title="My RFQs"
                subtitle="Track your quote requests from submission to final quote."
                emptyTitle="No quote requests"
                emptyDescription="Sign-in and RFQ submission will be wired to the Worker and D1 in upcoming tasks."
              />
            }
          />
          <Route
            path="/orders"
            element={
              <SectionPlaceholderPage
                title="My Orders"
                subtitle="Follow accepted quotes from confirmation through dispatch."
                emptyTitle="No orders yet"
                emptyDescription="Orders appear here after a quote is accepted."
              />
            }
          />
          <Route
            path="/login"
            element={
              <SectionPlaceholderPage
                title="Sign in"
                subtitle="Accounts are created by admin invitation only."
                emptyTitle="Authentication pending (Task T2)"
                emptyDescription="Username and password login with PBKDF2 hashing and HttpOnly session cookies is scheduled for T2."
                action={
                  <Link
                    to="/"
                    className="inline-flex rounded-md border border-line bg-canvas px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-primary/40"
                  >
                    Return to catalogue
                  </Link>
                }
              />
            }
          />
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

        <Route path="/vendor" element={<PortalShell portalTitle="Vendor Portal" navItems={VENDOR_NAV} />}>
          <Route
            index
            element={
              <SectionPlaceholderPage
                title="My Products"
                subtitle="Manage garment styles submitted for admin approval."
                emptyTitle="Vendor workspace ready"
                emptyDescription="Authentication (T2) and vendor product management (T4) will connect this screen to D1 and R2."
              />
            }
          />
          <Route
            path="rfqs"
            element={
              <SectionPlaceholderPage
                title="RFQ Inbox"
                subtitle="Respond to assigned sourcing requests with unit rate and lead days."
                emptyTitle="No assigned RFQs"
                emptyDescription="Assigned RFQs will appear here without buyer identity once T6 is implemented."
              />
            }
          />
          <Route
            path="orders"
            element={
              <SectionPlaceholderPage
                title="Vendor Orders"
                subtitle="Update production milestones one step at a time."
                emptyTitle="No active orders"
                emptyDescription="Accepted orders assigned to you will appear here in T7."
              />
            }
          />
        </Route>

        <Route path="/admin" element={<PortalShell portalTitle="Admin Portal" navItems={ADMIN_NAV} />}>
          <Route
            index
            element={
              <SectionPlaceholderPage
                title="Admin Overview"
                subtitle="Manage users, product approvals, RFQ routing, and orders."
                emptyTitle="Admin workspace ready"
                emptyDescription="Role protection (T2) and live D1 counts will be wired here after T1 deployment."
              />
            }
          />
          <Route
            path="users"
            element={
              <SectionPlaceholderPage
                title="Users"
                subtitle="Create and manage buyer, vendor, and admin accounts."
                emptyTitle="No users loaded"
                emptyDescription="User management connects to D1 in T2 and T3."
              />
            }
          />
          <Route
            path="products"
            element={
              <SectionPlaceholderPage
                title="Products"
                subtitle="Review vendor submissions, upload images to R2, and approve styles for buyers."
                emptyTitle="No products loaded"
                emptyDescription="Product management and approval connect to D1 and R2 in T3 and T4."
              />
            }
          />
          <Route
            path="rfqs"
            element={
              <SectionPlaceholderPage
                title="RFQs"
                subtitle="Assign vendors, review rates, apply margin, and send buyer quotes."
                emptyTitle="No RFQs loaded"
                emptyDescription="RFQ routing is scheduled for T6."
              />
            }
          />
          <Route
            path="orders"
            element={
              <SectionPlaceholderPage
                title="Orders"
                subtitle="Track accepted quotes from confirmed through dispatched."
                emptyTitle="No orders loaded"
                emptyDescription="Order tracking is scheduled for T7."
              />
            }
          />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
