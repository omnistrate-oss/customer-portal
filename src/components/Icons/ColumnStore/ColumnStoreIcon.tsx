import { FC } from "react";

import { SVGIconProps } from "src/types/common/generalTypes";

/** Column store: vertical bars of different heights, used for ClickHouse in the console navigation */
const ColumnStoreIcon: FC<SVGIconProps> = ({ color = "currentColor", ...props }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden {...props}>
    <path
      d="M2.5 2.5v11M5.5 2.5v11M8.5 2.5v11M11.5 2.5v11M13.75 6.5v3"
      stroke={color}
      strokeWidth="1.4"
      strokeLinecap="round"
    />
  </svg>
);

export default ColumnStoreIcon;
