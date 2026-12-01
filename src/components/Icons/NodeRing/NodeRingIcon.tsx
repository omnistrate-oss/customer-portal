import { FC } from "react";

import { SVGIconProps } from "src/types/common/generalTypes";

/** Node ring: a circle with three nodes on it, used for Cassandra in the console navigation */
const NodeRingIcon: FC<SVGIconProps> = ({ color = "currentColor", ...props }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden {...props}>
    <circle cx="8" cy="8" r="5.25" stroke={color} strokeWidth="1.4" />
    <circle cx="8" cy="2.75" r="1.75" fill={color} />
    <circle cx="3.45" cy="10.6" r="1.75" fill={color} />
    <circle cx="12.55" cy="10.6" r="1.75" fill={color} />
  </svg>
);

export default NodeRingIcon;
