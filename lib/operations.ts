/** Public facade. Domain modules keep reads, commands, transport and intake separate. */
export { operationsRead } from "./operations-read";
export { operationsMutation } from "./operations-mutation";
export { receiveLifeIntake, operationsJob } from "./operations-intake";
export { syncFinance, dispatchCommands } from "./operations-finance";
export { allowedCapabilities, operationalSettings } from "./operations-access";
