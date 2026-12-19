import { FC } from "react";

import { SVGIconProps } from "src/types/common/generalTypes";

/** Bucket: an open pail, used for Object Storage in the console navigation */
const BucketIcon: FC<SVGIconProps> = ({ color = "currentColor", ...props }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden {...props}>
    <ellipse cx="8" cy="4" rx="5.75" ry="1.75" stroke={color} strokeWidth="1.4" />
    <path d="M2.25 4l1.4 8.6c.1.75 2.05 1.4 4.35 1.4s4.25-.65 4.35-1.4L13.75 4" stroke={color} strokeWidth="1.4" />
  </svg>
);

export default BucketIcon;
