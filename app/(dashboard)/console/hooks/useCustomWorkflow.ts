import { useState } from "react";

import { $api } from "src/api/query";
import useSnackbar from "src/hooks/useSnackbar";
import { ResourceInstance } from "src/types/resourceInstance";

import { getWorkflowOperation, useWorkflowRuns } from "../components/extensions/workflowRuns";

import { useInstanceContext } from "./useConsoleService";

/** A started run, or null when the run could not be started */
export type StartedWorkflowRun = { executionId?: string } | null;

/**
 * Runs one of an instance's custom workflows, found by verb, and tracks its runs through the
 * portal's workflow-runs route. Runs of all console verbs share one query per instance.
 */
const useCustomWorkflow = (instance: ResourceInstance, verb: string | undefined) => {
  const snackbar = useSnackbar();
  const { offering, subscription, resourceKey } = useInstanceContext(instance);
  const operation = getWorkflowOperation(instance, verb);
  const [awaitingExecutionId, setAwaitingExecutionId] = useState<string>();
  const runsQuery = useWorkflowRuns(instance.id, !!operation, awaitingExecutionId);
  const runs = (runsQuery.data || []).filter((run) => !!verb && run.verb === verb.toUpperCase());
  const isAwaiting =
    !!awaitingExecutionId && !(runsQuery.data || []).some((run) => run.executionId === awaitingExecutionId);

  const mutation = $api.useMutation(
    "post",
    "/2022-09-01-00/resource-instance/{serviceProviderId}/{serviceKey}/{serviceAPIVersion}/{serviceEnvironmentKey}/{serviceModelKey}/{productTierKey}/{resourceKey}/{id}/custom-workflow/{workflowId}/execute",
    {
      onSuccess: (response) => {
        setAwaitingExecutionId(response?.workflowExecutionId);
        runsQuery.refetch();
      },
    }
  );

  const execute = (requestParams: Record<string, string>): Promise<StartedWorkflowRun> => {
    if (!operation?.id || !offering || !subscription || !resourceKey || !instance.id) {
      snackbar.showError("This action is not available right now. Please try again later.");
      return Promise.resolve(null);
    }
    return mutation
      .mutateAsync({
        params: {
          path: {
            serviceProviderId: offering.serviceProviderId,
            serviceKey: offering.serviceURLKey,
            serviceAPIVersion: offering.serviceAPIVersion,
            serviceEnvironmentKey: offering.serviceEnvironmentURLKey,
            serviceModelKey: offering.serviceModelURLKey,
            productTierKey: offering.productTierURLKey,
            resourceKey,
            id: instance.id,
            workflowId: operation.id,
          },
          query: { subscriptionId: subscription.id },
        },
        body: { requestParams },
      })
      .then((response) => ({ executionId: response?.workflowExecutionId }))
      .catch(() => null);
  };

  return { operation, runs, isAwaiting, isPending: mutation.isPending, execute, runsQuery, subscription };
};

export default useCustomWorkflow;
