"use client";

import { usePathname } from "next/navigation";

import useEnvironmentType from "src/hooks/useEnvironmentType";

import Nmc2AuthLayout from "../components/Nmc2AuthLayout";

import NonProdPortalBanner from "./signin/components/NonProdPortalBanner";

const MainImageLayout = ({ children }: { children: React.ReactNode }) => {
  const pathname = usePathname();
  const isSignInPage = pathname === "/signin";

  const environmentType = useEnvironmentType();
  const isNonProdEnvironment = environmentType !== "PROD";
  const showNonProdBanner = isNonProdEnvironment && isSignInPage;

  return (
    <Nmc2AuthLayout
      topBanner={showNonProdBanner ? <NonProdPortalBanner /> : undefined}
      topBannerHeight={showNonProdBanner ? 77 : 0}
    >
      {children}
    </Nmc2AuthLayout>
  );
};

export default MainImageLayout;
