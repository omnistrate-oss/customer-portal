"use client";

import { FC } from "react";

import { ConsoleExtraTabProps } from "../../registry/types";

import EndpointLinkTab from "./EndpointLinkTab";

/** The RustFS web console of an Object Storage instance */
export const ObjectStorageConsoleTab: FC<ConsoleExtraTabProps> = ({ instance }) => (
  <EndpointLinkTab
    instance={instance}
    endpointKey="console"
    path="/rustfs/console/"
    title="Object storage console"
    description="The RustFS console lets you browse buckets, upload and download objects, and manage access keys in the browser."
    buttonLabel="Open console"
    signIn="The root user and the root password that you set when you created the object store"
    testId="console-object-storage-console"
  />
);

/** The Lookout UI of a Batch Scheduling instance */
export const ArmadaLookoutTab: FC<ConsoleExtraTabProps> = ({ instance }) => (
  <EndpointLinkTab
    instance={instance}
    endpointKey="lookout"
    title="Lookout"
    description="Lookout shows the queues, job sets and jobs of this cluster with their state, logs and history."
    buttonLabel="Open Lookout"
    signIn="The user admin and the admin password that you set when you created the cluster"
    testId="console-armada-lookout"
  />
);
