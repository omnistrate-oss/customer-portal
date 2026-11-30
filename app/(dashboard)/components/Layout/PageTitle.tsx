import { FC } from "react";
import clsx from "clsx";

import { DisplayText, Text } from "src/components/Typography/Typography";
import { useConsoleLayout } from "src/context/ConsoleLayoutContext";
import { consoleColors } from "src/themeConfig";

type PageTitleProps = {
  children: React.ReactNode;
  icon: React.ElementType;
} & React.HTMLAttributes<HTMLDivElement>;

const PageTitle: FC<PageTitleProps> = ({ children, icon: Icon, className, ...otherProps }) => {
  const { enabled: isConsoleLayout } = useConsoleLayout();

  // The console layout uses plain headings without icons, as the Nebius console does
  if (isConsoleLayout) {
    return (
      <div className={clsx("flex items-center gap-2", className)} {...otherProps}>
        <Text component="h1" size="heading" weight="semibold" color={consoleColors.textPrimary} sx={{ py: "5px" }}>
          {children}
        </Text>
      </div>
    );
  }

  return (
    <div className={clsx("flex items-center gap-2", className)} {...otherProps}>
      <Icon />
      {/* @ts-ignore */}
      <DisplayText size="xsmall" weight="semibold" color="#181D27">
        {children}
      </DisplayText>
    </div>
  );
};

export default PageTitle;
