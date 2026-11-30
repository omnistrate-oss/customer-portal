"use client";

import { FC } from "react";
import { cn } from "lib/utils";

import { useConsoleLayout } from "src/context/ConsoleLayoutContext";

const PageContainer: FC<React.HTMLAttributes<HTMLDivElement>> = ({ children, className, ...otherProps }) => {
  const { enabled: isConsoleLayout } = useConsoleLayout();

  return (
    <div className={cn(isConsoleLayout ? "px-6 pt-5 pb-12" : "px-8 py-6 pb-12", className)} {...otherProps}>
      {children}
    </div>
  );
};

export default PageContainer;
