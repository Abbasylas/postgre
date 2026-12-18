import type { AppVersion, RolloutStage } from "../compat/simulate";
/**
 * Example migrations. `summary` describes the *scenario*; what the engine concludes about each one
 * is computed when you analyse it, never stored here.
 */
export interface ExampleMigration {
    id: string;
    name: string;
    summary: string;
    schemaId: string;
    sql: string;
    appVersions?: AppVersion[];
    rollout?: RolloutStage[];
}
export declare const EXAMPLE_MIGRATIONS: ExampleMigration[];
export declare const getExampleMigration: (id: string) => ExampleMigration | undefined;
