import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import Navbar from '../components/Navbar';

export default function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      <div className="flex flex-1 min-w-0">
        {/* Sidebar navigation */}
        <Sidebar mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} />

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0 lg:pl-60">
          <Navbar setMobileOpen={setMobileOpen} />

          <main className="flex-1 w-full p-3 sm:p-4 lg:p-5">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
