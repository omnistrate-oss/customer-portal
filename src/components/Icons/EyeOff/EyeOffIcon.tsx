import { FC } from "react";

import { SVGIconProps } from "src/types/common/generalTypes";

const EyeOffIcon: FC<SVGIconProps> = ({ color = "currentColor", ...props }) => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden {...props}>
    <path
      d="M8.95 4.07A8.4 8.4 0 0 1 10 4c5 0 8.33 6 8.33 6a14.2 14.2 0 0 1-1.67 2.37M11.77 11.77A2.5 2.5 0 1 1 8.23 8.23M5.6 5.6A13.7 13.7 0 0 0 1.67 10S5 16 10 16a8.5 8.5 0 0 0 4.4-1.27M1.67 1.67l16.66 16.66"
      stroke={color}
      strokeWidth="1.66667"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export default EyeOffIcon;
