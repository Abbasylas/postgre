/** Example baseline schemas. They are plain DDL: the engine parses them like any imported schema. */
export interface ExampleSchema {
    id: string;
    name: string;
    description: string;
    pgVersion: number;
    sql: string;
}
export declare const EXAMPLE_SCHEMAS: ExampleSchema[];
export declare const getExampleSchema: (id: string) => ExampleSchema | undefined;
