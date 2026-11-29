import { FC } from "react";

import { SVGIconProps } from "src/types/common/generalTypes";

const DatabaseIcon: FC<SVGIconProps> = ({ color = "currentColor", ...props }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden {...props}>
    <ellipse cx="8" cy="3.5" rx="5.25" ry="2" stroke={color} strokeWidth="1.4" />
    <path
      d="M2.75 3.5v4.5c0 1.1 2.35 2 5.25 2s5.25-.9 5.25-2V3.5M2.75 8v4.5c0 1.1 2.35 2 5.25 2s5.25-.9 5.25-2V8"
      stroke={color}
      strokeWidth="1.4"
    />
  </svg>
);

export default DatabaseIcon;
