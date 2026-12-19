import { FC } from "react";

import { SVGIconProps } from "src/types/common/generalTypes";

/** Cluster: a rack of three servers, used for Slurm Clusters in the console navigation */
const ClusterIcon: FC<SVGIconProps> = ({ color = "currentColor", ...props }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden {...props}>
    <rect x="2.25" y="1.75" width="11.5" height="3.5" stroke={color} strokeWidth="1.4" />
    <rect x="2.25" y="6.25" width="11.5" height="3.5" stroke={color} strokeWidth="1.4" />
    <rect x="2.25" y="10.75" width="11.5" height="3.5" stroke={color} strokeWidth="1.4" />
    <path d="M4.5 3.5h1M4.5 8h1M4.5 12.5h1" stroke={color} strokeWidth="1.4" />
  </svg>
);

export default ClusterIcon;
