import { notFound } from "next/navigation";

import { getConsoleLayout } from "src/server/utils/getConsoleLayout";

// The console routes exist only when the deployment selects the console layout.
const ConsoleLayout = ({ children }: { children: React.ReactNode }) => {
  if (getConsoleLayout() !== "nebius") {
    notFound();
  }
  return children;
};

export default ConsoleLayout;
