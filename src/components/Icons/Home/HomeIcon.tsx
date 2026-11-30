import { FC } from "react";

import { SVGIconProps } from "src/types/common/generalTypes";

const HomeIcon: FC<SVGIconProps> = ({ color = "currentColor", ...props }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden {...props}>
    <path
      d="M2.25 6.75 8 2.25l5.75 4.5v6.25c0 .41-.34.75-.75.75H9.75v-4h-3.5v4H3c-.41 0-.75-.34-.75-.75V6.75Z"
      stroke={color}
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
  </svg>
);

export default HomeIcon;
