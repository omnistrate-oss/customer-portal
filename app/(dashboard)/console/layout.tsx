import { notFound } from "next/navigation";

import { isConsoleLayout } from "src/server/utils/getConsoleLayout";

// The console routes exist only when the deployment selects the console layout.
const ConsoleLayout = ({ children }: { children: React.ReactNode }) => {
  if (!isConsoleLayout()) {
    notFound();
  }
  return children;
};

export default ConsoleLayout;
