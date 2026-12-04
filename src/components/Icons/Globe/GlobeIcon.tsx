import { FC } from "react";

import { SVGIconProps } from "src/types/common/generalTypes";

const GlobeIcon: FC<SVGIconProps> = ({ color = "currentColor", ...props }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden {...props}>
    <circle cx="8" cy="8" r="5.75" stroke={color} strokeWidth="1.3" />
    <path
      d="M2.25 8h11.5M8 2.25c1.5 1.6 2.25 3.5 2.25 5.75S9.5 12.15 8 13.75M8 2.25C6.5 3.85 5.75 5.75 5.75 8s.75 4.15 2.25 5.75"
      stroke={color}
      strokeWidth="1.3"
      strokeLinecap="round"
    />
  </svg>
);

export default GlobeIcon;
