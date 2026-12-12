import {projectModuleAvailability, resolveEntitlements, type EntitlementContext} from '../modular-core/entitlements.ts';

export async function compileEntitlementPublication(context: EntitlementContext, source: () => Promise<unknown>) {
  const policy = await resolveEntitlements(context, {load: source});
  return {
    status: policy.status,
    revision: policy.revision,
    modules: policy.status === 'unavailable' ? {} : projectModuleAvailability(policy),
    issues: policy.issues,
  };
}
