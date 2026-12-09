import { useState } from "react";
import { IconButton } from "@mui/material";

import { copyToClipboard } from "src/utils/copyToClipboard";
import CopyIcon from "components/Icons/CopyIcon/DataGridCopyIcon";

import Tooltip from "../Tooltip/Tooltip";

const CopyButton = ({
  text = "",
  defaultTooltipText = "Click to copy",
  tooltipProps = {},
  iconProps = {},
  iconButtonProps = {},
  iconStyle = {},
}) => {
  const [tooltipText, setTooltipText] = useState(defaultTooltipText);

  function handleClick() {
    copyToClipboard(text)
      .then(() => setTooltipText("Copied"))
      .catch(() => setTooltipText("Unable to copy to clipboard"))
      .finally(() => setTimeout(() => setTooltipText(defaultTooltipText), 1500)); // Reset the tooltip text after copying
  }

  return (
    <Tooltip title={tooltipText} {...tooltipProps}>
      <IconButton onClick={handleClick} sx={{ ...iconButtonProps }}>
        <CopyIcon color="#7F56D9" sx={{ width: "16px", height: "18px", ...iconStyle }} {...iconProps} />
      </IconButton>
    </Tooltip>
  );
};

export default CopyButton;
