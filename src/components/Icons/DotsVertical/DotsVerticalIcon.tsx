import { FC } from "react";

import { SVGIconProps } from "src/types/common/generalTypes";

const DotsVerticalIcon: FC<SVGIconProps> = ({ color = "currentColor", ...props }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden {...props}>
    <circle cx="8" cy="3.5" r="1.25" fill={color} />
    <circle cx="8" cy="8" r="1.25" fill={color} />
    <circle cx="8" cy="12.5" r="1.25" fill={color} />
  </svg>
);

export default DotsVerticalIcon;
