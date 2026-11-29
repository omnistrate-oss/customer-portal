import GlobalDataProvider from "src/providers/GlobalDataProvider";
import { getConsoleLayout } from "src/server/utils/getConsoleLayout";

import Footer from "./components/Layout/Footer";
import Navbar from "./components/Layout/Navbar";
import Sidebar from "./components/Layout/Sidebar";
import PaymentConfigWarningBanner from "./components/PaymentConfigWarningBanner/PaymentConfigWarningBanner";
import ConsoleShell from "./console/components/shell/ConsoleShell";

const DashboardLayout = ({ children }) => {
  if (getConsoleLayout() === "nebius") {
    return (
      <GlobalDataProvider>
        <ConsoleShell>{children}</ConsoleShell>
      </GlobalDataProvider>
    );
  }

  return (
    <GlobalDataProvider>
      <div className="h-screen w-screen flex flex-col overflow-hidden">
        <Navbar />
        <div className="flex-1 relative overflow-hidden">
          <Sidebar />
          <div className="ml-[19rem] flex flex-col h-full">
            <PaymentConfigWarningBanner />
            <div className="flex-1 overflow-auto bg-gray-25">{children}</div>
            <Footer />
          </div>
        </div>
      </div>
    </GlobalDataProvider>
  );
};

export default DashboardLayout;
