import { useQueries } from "@tanstack/react-query";

import { $api } from "src/api/query";

import {
  type DeploymentReadinessByAccountConfigId,
  getDeploymentReadinessByAccountConfigId,
} from "../utils/cloudAccountEligibility";

const useAccountConfigDeploymentReadiness = (accountConfigIds: string[]): DeploymentReadinessByAccountConfigId =>
  useQueries({
    queries: accountConfigIds.map((id) =>
      $api.queryOptions(
        "get",
        "/2022-09-01-00/accountconfig/{id}",
        {
          params: { path: { id } },
          headers: { "x-ignore-global-error": true },
        },
        {
          refetchOnWindowFocus: false,
          retry: false,
        }
      )
    ),
    combine: (results): DeploymentReadinessByAccountConfigId =>
      getDeploymentReadinessByAccountConfigId(accountConfigIds, results),
  });

export default useAccountConfigDeploymentReadiness;
