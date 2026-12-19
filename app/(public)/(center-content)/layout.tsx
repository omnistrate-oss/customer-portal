"use client";

import { Stack } from "@mui/material";

import Nmc2AuthLayout from "../components/Nmc2AuthLayout";

const CenterContentLayout = ({ children }) => {
  return (
    <Nmc2AuthLayout cardWidth={480}>
      <Stack gap="32px">{children}</Stack>
    </Nmc2AuthLayout>
  );
};

export default CenterContentLayout;
