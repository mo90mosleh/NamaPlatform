import {ENTITLEMENT_SCHEMA_VERSION, type EntitlementConfig} from '../../modular-core/entitlements.ts';

export const fullFeatureProfile = {
  schemaVersion: ENTITLEMENT_SCHEMA_VERSION,
  deploymentId: 'fixture-full',
  organizationId: 'fixture-full-org',
  revision: '1',
  entitledModules: ['org_chart', 'kpi', 'process', 'okr'],
  enabledModules: ['org_chart', 'kpi', 'process', 'okr'],
  enabledCapabilities: [
    'documents', 'process.apqc', 'process.raci', 'process.doa', 'process.training', 'okr.my_goals',
    'kpi.power_bi', 'assistant.namayar', 'admin.namasaz', 'admin.namasaz.org_chart', 'admin.namasaz.kpi',
    'admin.namasaz.process', 'admin.namasaz.okr', 'core.tours', 'core.feedback',
  ],
  enabledIntegrations: ['integration.power_bi', 'integration.namayar_remote'],
} as const satisfies EntitlementConfig;

export const e4uProfile = {
  schemaVersion: ENTITLEMENT_SCHEMA_VERSION,
  deploymentId: 'fixture-e4u',
  organizationId: 'fixture-e4u-org',
  revision: '1',
  entitledModules: ['org_chart', 'kpi'],
  enabledModules: ['org_chart', 'kpi'],
  enabledCapabilities: [
    'assistant.namayar', 'admin.namasaz', 'admin.namasaz.org_chart', 'admin.namasaz.kpi',
    'kpi.power_bi', 'core.tours', 'core.feedback',
  ],
  enabledIntegrations: ['integration.power_bi'],
} as const satisfies EntitlementConfig;
