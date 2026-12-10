import { FC, ReactNode, useState } from "react";
import { Box } from "@mui/material";

import { Tab, Tabs } from "src/components/Tab/Tab";
import { Text } from "src/components/Typography/Typography";
import {
  getAwsCloudFormationCreateStackCommand,
  getAwsCloudFormationDeleteStackCommand,
  getAwsCloudFormationUpdateStackCommand,
} from "src/utils/accountConfig/awsCloudFormation";

import CommandBlock from "./CommandBlock";

type InstructionsVariant = "onboarding" | "reconfiguration" | "offboarding";

export type AwsCloudFormationInstructionsProps = {
  /** Console URL; updates prefer a verified existing-stack link. */
  cloudFormationUrl?: string | null;
  /** Onboarding parameters and fallback stack target when the update URL is absent. */
  cloudFormationCreateUrl?: string | null;
  variant: InstructionsVariant;
  awsAccountId?: string;
  /** Console-based instructions, rendered unchanged under the Console tab. */
  children: ReactNode;
  /** Optional replacement for the default CLI introduction. */
  cliDescription?: ReactNode;
  /** Content shared by both tabs, rendered after the selected tab's instructions. */
  footer?: ReactNode;
  /** Extra content rendered at the end of the CLI tab only. */
  cliFooter?: ReactNode;
  /** Vertical spacing between the tabs and their content. */
  contentSpacing?: string | number;
};

const BodyText: FC<{ children: ReactNode }> = ({ children }) => (
  <Text size="small" weight="regular" color="#344054">
    {children}
  </Text>
);

/**
 * Presents AWS CloudFormation account setup as a Console tab and a CLI tab. When no command can be
 * derived, the tabs are dropped and the console instructions render alone rather than offering a
 * command that would fail.
 */
const AwsCloudFormationInstructions: FC<AwsCloudFormationInstructionsProps> = ({
  cloudFormationUrl,
  cloudFormationCreateUrl,
  variant,
  awsAccountId,
  children,
  cliDescription,
  footer,
  cliFooter,
  contentSpacing = "16px",
}) => {
  const [selectedTab, setSelectedTab] = useState<"console" | "cli">("console");

  const command =
    variant === "offboarding"
      ? getAwsCloudFormationDeleteStackCommand(cloudFormationUrl)
      : variant === "reconfiguration"
        ? getAwsCloudFormationUpdateStackCommand(cloudFormationUrl, cloudFormationCreateUrl)
        : getAwsCloudFormationCreateStackCommand(cloudFormationUrl);

  if (!command) {
    if (!footer) return <>{children}</>;

    return (
      <Box width="100%" minWidth={0}>
        {children}
        <Box marginTop="12px">{footer}</Box>
      </Box>
    );
  }

  const accountSuffix = awsAccountId ? ` to AWS account ${awsAccountId}` : "";

  return (
    <Box width="100%" minWidth={0}>
      <Tabs
        value={selectedTab}
        onChange={(_, value) => setSelectedTab(value)}
        aria-label="AWS CloudFormation setup method"
      >
        <Tab label="AWS Console" value="console" data-testid="aws-cloudformation-console-tab" />
        <Tab label="AWS CLI" value="cli" data-testid="aws-cloudformation-cli-tab" />
      </Tabs>

      <Box marginTop={contentSpacing} minWidth={0}>
        {selectedTab === "console" ? (
          children
        ) : (
          <Box display="flex" flexDirection="column" gap="12px" minWidth={0}>
            {cliDescription ?? (
              <BodyText>
                {variant === "onboarding"
                  ? `Run this command in a terminal signed in to ${awsAccountId ? `AWS account ${awsAccountId}` : "your AWS account"}. It creates the same CloudFormation stack as the AWS Console steps.`
                  : variant === "reconfiguration"
                    ? `Run this from a terminal authenticated${accountSuffix} to update the existing CloudFormation stack.`
                    : `Run this from a terminal authenticated${accountSuffix} to delete the onboarding stack and revoke remaining access.`}
              </BodyText>
            )}

            <CommandBlock
              title={
                variant === "onboarding"
                  ? "Create stack"
                  : variant === "reconfiguration"
                    ? "Update stack"
                    : "Delete stack"
              }
              command={command}
              dataTestId="aws-cloudformation-cli-command"
              fixedHeight={variant !== "offboarding"}
            />

            {variant === "onboarding" && !footer && (
              <BodyText>
                If an existing AWSLoadBalancerControllerIAMPolicy policy causes an error, change
                CreateLoadBalancerPolicy to &quot;false&quot; and run the command again.
              </BodyText>
            )}

            {cliFooter}
          </Box>
        )}
      </Box>

      {footer && <Box marginTop="12px">{footer}</Box>}
    </Box>
  );
};

export default AwsCloudFormationInstructions;
