import { FC } from "react";

import { SVGIconProps } from "src/types/common/generalTypes";

/** Event stream: three lanes of messages, used for Kafka in the console navigation */
const StreamIcon: FC<SVGIconProps> = ({ color = "currentColor", ...props }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden {...props}>
    <path d="M1.75 3.5h7.5M1.75 8h4.5M1.75 12.5h6" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
    <circle cx="12" cy="3.5" r="1.75" stroke={color} strokeWidth="1.4" />
    <circle cx="9" cy="8" r="1.75" stroke={color} strokeWidth="1.4" />
    <circle cx="11" cy="12.5" r="1.75" stroke={color} strokeWidth="1.4" />
  </svg>
);

export default StreamIcon;
