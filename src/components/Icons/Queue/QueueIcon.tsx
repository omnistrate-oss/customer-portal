import { FC } from "react";

import { SVGIconProps } from "src/types/common/generalTypes";

/** Queue: three stacked rows of decreasing length, used for Batch Scheduling in the console navigation */
const QueueIcon: FC<SVGIconProps> = ({ color = "currentColor", ...props }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden {...props}>
    <rect x="2" y="2.5" width="12" height="3" stroke={color} strokeWidth="1.4" />
    <rect x="2" y="7.5" width="9" height="3" stroke={color} strokeWidth="1.4" />
    <path d="M2 13.25h6" stroke={color} strokeWidth="1.4" />
  </svg>
);

export default QueueIcon;
