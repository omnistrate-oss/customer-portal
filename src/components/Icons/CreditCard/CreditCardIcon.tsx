import { FC } from "react";

import { SVGIconProps } from "src/types/common/generalTypes";

const CreditCardIcon: FC<SVGIconProps> = ({ color = "currentColor", ...props }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden {...props}>
    <rect x="1.75" y="3.25" width="12.5" height="9.5" rx="1.5" stroke={color} strokeWidth="1.3" />
    <path d="M1.75 6.25h12.5M4.5 10h2.5" stroke={color} strokeWidth="1.3" strokeLinecap="round" />
  </svg>
);

export default CreditCardIcon;
