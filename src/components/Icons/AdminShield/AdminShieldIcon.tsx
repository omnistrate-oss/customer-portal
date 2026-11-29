import { FC } from "react";

import { SVGIconProps } from "src/types/common/generalTypes";

const AdminShieldIcon: FC<SVGIconProps> = ({ color = "currentColor", ...props }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden {...props}>
    <path
      d="M8 1.75 2.75 3.75v4c0 3.1 2.2 5.4 5.25 6.5 3.05-1.1 5.25-3.4 5.25-6.5v-4L8 1.75Z"
      stroke={color}
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
    <path d="m5.75 8 1.5 1.5 3-3" stroke={color} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export default AdminShieldIcon;
