"use client";

import { Stack } from "@mui/material";

import NebiusAuthLayout from "../components/NebiusAuthLayout";

const CenterContentLayout = ({ children }) => {
  return (
    <NebiusAuthLayout cardWidth={480}>
      <Stack gap="32px">{children}</Stack>
    </NebiusAuthLayout>
  );
};

export default CenterContentLayout;
